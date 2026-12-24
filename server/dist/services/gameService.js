import { isFullMoon } from './halloween.js';
import { santaState, hasDoubleVote } from './newYear.js';
export { isWinner } from './winner.js';
import { buildRoleDeck, buildAutoRoleDeck, buildDonModeRoleDeck, validateRoleDistribution, getTeam, isSuspiciousToSheriff, getRole } from './roleService.js';
import { getAlivePlayers, resetGameState, markEjected } from './roomService.js';
import { canRetarget, lockedTonight, isNightDone, hasNightMove, blockedTonight, toldTonight } from './nightState.js';
export { canRetarget, lockedTonight };
import { classicTies, classicTie, classicTiePending, doubleElimView } from './classicTie.js';
export { classicTie, classicTiePending, doubleElimView };
import { tryTriggerEvent, setRoomEvent, clearRoomEvent } from './dynamicEventService.js';
// ── Start Game ────────────────────────────────────────────────────────
export function startGame(room) {
    const allPlayers = [...room.players.values()];
    // Don mode with a წამყვანი: the moderator does not receive a role and is
    // excluded from the 10-player deck (spectates with skip privileges).
    const modId = room.settings.donMode && room.settings.donModerator
        ? room.donModeratorId : null;
    const moderator = modId ? room.players.get(modId) ?? null : null;
    const activePlayers = allPlayers.filter(p => !p.isSpectator && p.id !== modId);
    const count = activePlayers.length;
    if (count < room.settings.minPlayers) {
        throw new Error(`Need at least ${room.settings.minPlayers} players to start.`);
    }
    // Don Mode player count validation — spec: exactly 10 players (excl. moderator).
    if (room.settings.donMode) {
        if (count !== 10) {
            throw new Error('დონის კარტი მოითხოვს ზუსტად 10 მოთამაშეს' + (moderator ? ' (წამყვანის გარდა)' : ''));
        }
    }
    resetGameState(room);
    for (const p of allPlayers) {
        if (p.isSpectator || p.id === modId) {
            p.isAlive = false;
            p.role = null;
            p.team = null;
        }
    }
    let deck;
    if (room.settings.donMode) {
        deck = buildDonModeRoleDeck(count);
    }
    else {
        const r = room.settings.roles;
        const mafiaTotal = (r.mafia ?? 0) + (r.don ?? 0);
        const yakuzaTotal = (r.yakuza ?? 0) + (r.shogun ?? 0);
        if (mafiaTotal === 0 && yakuzaTotal === 0) {
            deck = buildAutoRoleDeck(count);
        }
        else {
            validateRoleDistribution(count, room.settings);
            deck = buildRoleDeck(room.settings, count);
        }
    }
    activePlayers.sort((a, b) => a.seat - b.seat);
    activePlayers.forEach((player, i) => {
        const role = deck[i];
        player.role = role;
        player.team = getTeam(role);
        player.isAlive = true;
        player.hasActedThisPhase = false;
        player.voteTarget = null;
        player.foulCount = 0;
    });
    room.day = 1;
    room.chat = [];
    room.dealtRoles = {};
    for (const p of activePlayers)
        room.dealtRoles[p.role] = (room.dealtRoles[p.role] ?? 0) + 1;
    room.donModeState = room.settings.donMode
        ? {
            planningNightCompleted: false,
            donCheckTargetId: null,
            donCheckResult: null,
            donCheckDone: false,
            sheriffCheckTargetId: null,
            sheriffCheckResult: null,
            sheriffCheckDone: false,
            mafiaKillVotes: {},
            tieCandidates: [],
            defenseQueue: [],
            currentDefenseIdx: 0,
            doubleEliminationVotes: {},
            executeQueue: [],
        }
        : null;
}
const MORNING_DURATION = 30;
// ── Set Phase ─────────────────────────────────────────────────────────
/** The Don-mode Sheriff's step has one length, whatever happens inside it. */
export const SHERIFF_STEP_SECONDS = 20;
export function setPhase(room, phase) {
    // No common debate: the day opens straight with the speech circle.
    if (phase === 'day' && room.settings.skipDebate && !room.settings.donMode)
        phase = 'speech';
    room.phase = phase;
    // Clear old event unless it's a silentDay persisting through speech
    const keepSilentDay = phase === 'speech' && room.activeEvent?.key === 'silent_day';
    if (!keepSilentDay)
        clearRoomEvent(room);
    for (const p of room.players.values()) {
        p.hasActedThisPhase = false;
        if (phase === 'voting')
            p.voteTarget = null;
    }
    switch (phase) {
        case 'night': {
            room.nightActions = new Map();
            room.killedLastNight = [];
            room.savedLastNight = false;
            room.newlyConvertedCultists = [];
            room.mafiaKillTarget = null;
            const nightEvent = tryTriggerEvent(room, 'night');
            if (nightEvent)
                setRoomEvent(room, nightEvent);
            room.timer = room.settings.nightDuration;
            room.maxTimer = room.settings.nightDuration;
            break;
        }
        case 'morning':
            room.timer = MORNING_DURATION;
            room.maxTimer = MORNING_DURATION;
            break;
        case 'day': {
            room.nominations = new Map();
            room.tribunalCandidates = [];
            const dayEvent = tryTriggerEvent(room, 'day');
            if (dayEvent)
                setRoomEvent(room, dayEvent);
            room.timer = room.settings.dayDuration;
            room.maxTimer = room.settings.dayDuration;
            room.daySkipVotes = [];
            break;
        }
        case 'speech': {
            room.nominations = new Map();
            room.tribunalCandidates = [];
            const alivePlayers = [...room.players.values()]
                .filter(p => p.isAlive && !p.isSpectator)
                .sort((a, b) => a.seat - b.seat);
            let startIdx = 0;
            if ((room.settings.rotatingSpeech || room.settings.skipDebate) && room.day > 1) {
                // Find the first alive player whose seat is strictly after speechStartSeat (wrap around)
                const afterIdx = alivePlayers.findIndex(p => p.seat > room.speechStartSeat);
                startIdx = afterIdx >= 0 ? afterIdx : 0;
            }
            else {
                // Day 1 (or non-rotating): random start
                startIdx = Math.floor(Math.random() * alivePlayers.length);
            }
            // Rotate the array so the chosen player is first, preserving seat order after them
            const rotated = [
                ...alivePlayers.slice(startIdx),
                ...alivePlayers.slice(0, startIdx),
            ];
            room.speechOrder = rotated.map(p => p.id);
            room.speechStartSeat = rotated[0]?.seat ?? 0;
            room.currentSpeakerIdx = 0;
            // Don mode spec: each individual speech is exactly 1 minute.
            const speechDur = room.settings.donMode ? 60 : room.settings.speechDuration;
            room.timer = speechDur;
            room.maxTimer = speechDur;
            break;
        }
        case 'trial_defense': {
            // Timer per candidate is set when trialDefenseState is initialized
            const spc = classicTies.get(room)?.defense ? 30 : (room.settings.trialDefense?.secondsPerCandidate ?? 30);
            room.timer = spc;
            room.maxTimer = spc;
            break;
        }
        case 'voting': {
            room.tribunalCandidates = [...new Set(room.nominations.values())];
            room.votes = new Map();
            const voteEvent = tryTriggerEvent(room, 'voting');
            if (voteEvent)
                setRoomEvent(room, voteEvent);
            room.timer = room.settings.voteDuration;
            room.maxTimer = room.settings.voteDuration;
            break;
        }
        case 'final_words': {
            const fwEvent = tryTriggerEvent(room, 'final_words');
            if (fwEvent)
                setRoomEvent(room, fwEvent);
            // Everyone sent away (night kill, tribunal, foul) gets a full minute; the speaker may end it early.
            const duration = room.activeEvent?.key === 'extended_final_words' ? 90 : 60;
            room.timer = duration;
            room.maxTimer = duration;
            break;
        }
        case 'role_reveal':
            room.timer = 3;
            room.maxTimer = 3;
            break;
        case 'game_over':
            room.timer = 0;
            room.maxTimer = 0;
            room._gameOverAt = Date.now();
            break;
        // ── Don Mode phases ──────────────────────────────────────────────
        case 'planning_night': {
            const dur = room.settings.planningNightDuration ?? 60;
            room.timer = dur;
            room.maxTimer = dur;
            if (room.donModeState)
                room.donModeState.planningNightCompleted = false;
            break;
        }
        case 'don_check': {
            if (room.donModeState) {
                room.donModeState.donCheckTargetId = null;
                room.donModeState.donCheckResult = null;
                room.donModeState.donCheckDone = false;
            }
            room.timer = 30;
            room.maxTimer = 30;
            break;
        }
        case 'mafia_kill': {
            if (room.donModeState)
                room.donModeState.mafiaKillVotes = {};
            room.killedLastNight = [];
            room.savedLastNight = false;
            room.mafiaKillTarget = null;
            room.timer = room.settings.nightDuration;
            room.maxTimer = room.settings.nightDuration;
            break;
        }
        case 'sheriff_check': {
            if (room.donModeState) {
                room.donModeState.sheriffCheckTargetId = null;
                room.donModeState.sheriffCheckResult = null;
                room.donModeState.sheriffCheckDone = false;
            }
            room.timer = SHERIFF_STEP_SECONDS;
            room.maxTimer = SHERIFF_STEP_SECONDS;
            break;
        }
        case 'tie_defense': {
            if (room.donModeState)
                room.donModeState.currentDefenseIdx = 0;
            // Competitive (Sports) spec: each tied player gets 45s to defend.
            room.timer = 45;
            room.maxTimer = 45;
            break;
        }
        case 'revote': {
            room.votes = new Map();
            for (const p of room.players.values())
                p.voteTarget = null;
            room.timer = room.settings.voteDuration;
            room.maxTimer = room.settings.voteDuration;
            break;
        }
        case 'double_elim_vote': {
            if (room.donModeState)
                room.donModeState.doubleEliminationVotes = {};
            else {
                const ct = classicTies.get(room);
                if (ct)
                    ct.votes = {};
            }
            for (const p of room.players.values())
                p.hasActedThisPhase = false;
            room.timer = 30;
            room.maxTimer = 30;
            break;
        }
    }
}
// ── Advance Phase ─────────────────────────────────────────────────────
export function advancePhase(room) {
    const from = room.phase;
    const to = advanceOnce(room);
    const nightBegan = to === 'night'
        || ((to === 'don_check' || to === 'mafia_kill') && !['don_check', 'mafia_kill', 'sheriff_check'].includes(from));
    if (nightBegan && quietLimitReached(room)) {
        room.winner = 'draw';
        room.winnerIds = null;
        room.drawReason = 'quiet';
        setPhase(room, 'game_over');
        return 'game_over';
    }
    return to;
}
/** A draw is called after this many full night-and-day cycles in a row with nobody lost. */
export const QUIET_CYCLES_DRAW = 3;
/** Called as each night begins: was anybody lost since the last one (by night, vote, foul or removal)? */
function quietLimitReached(room) {
    const dead = [...room.players.values()].filter(p => !p.isSpectator && p.role && !p.isAlive).length;
    const quiet = room.quietMark && room.quietMark.dead === dead ? room.quietMark.quiet + 1 : 0;
    room.quietMark = { dead, quiet };
    return quiet >= QUIET_CYCLES_DRAW;
}
/**
 * A moderator removes a player from the running game: they are out, nothing of
 * theirs stays pending and the winner is judged again. `advance`: the phase was
 * waiting for them, the caller must end it.
 */
export function ejectPlayer(room, playerId) {
    const p = room.players.get(playerId);
    if (!p)
        return 'stay';
    markEjected(room, p);
    if (p.isAlive)
        p.deathType = 'foul';
    p.isAlive = false;
    p.isConnected = false;
    p.isReady = false;
    p.socketId = '';
    p.voteTarget = null;
    room.votes.delete(playerId);
    for (const [voterId, targetId] of room.votes) {
        if (targetId !== playerId)
            continue;
        room.votes.delete(voterId);
        const voter = room.players.get(voterId);
        if (voter)
            voter.voteTarget = null;
    }
    room.nominations.delete(playerId);
    for (const [by, nominee] of room.nominations)
        if (nominee === playerId)
            room.nominations.delete(by);
    room.tribunalCandidates = room.tribunalCandidates.filter(id => id !== playerId);
    room.nightActions.delete(playerId);
    room.dousedPlayers.delete(playerId);
    room.daySkipVotes = (room.daySkipVotes ?? []).filter(id => id !== playerId);
    if (room.donModeState)
        delete room.donModeState.mafiaKillVotes[playerId];
    const tie = classicTies.get(room);
    if (tie)
        tie.queue = tie.queue.filter(id => id !== playerId);
    if (room.donModeState?.executeQueue)
        room.donModeState.executeQueue = room.donModeState.executeQueue.filter(id => id !== playerId);
    // A death still waiting for its last words has, for the judging, already happened.
    const pendingId = room.deathSpeakerId && room.deathSpeakerId !== playerId ? room.deathSpeakerId : null;
    const pending = pendingId ? room.players.get(pendingId) : undefined;
    if (!(pending?.role === 'jester' && room.finalWordsReason === 'vote_elimination')) {
        const wasAlive = pending?.isAlive ?? false;
        if (pending)
            pending.isAlive = false;
        const over = checkWin(room);
        if (pending && !over)
            pending.isAlive = wasAlive;
        if (over) {
            if (pending)
                pending.deathType = room.finalWordsReason === 'night_kill' ? 'night' : 'vote';
            room.deathSpeakerId = null;
            room.finalWordsReason = null;
            return 'game_over';
        }
    }
    const trial = room.trialDefenseState;
    const waitingOnThem = (room.phase === 'final_words' && room.deathSpeakerId === playerId)
        || (room.phase === 'speech' && room.speechOrder[room.currentSpeakerIdx] === playerId)
        || (room.phase === 'trial_defense' && trial?.candidateIds[trial.currentCandidateIdx] === playerId)
        || (room.phase === 'tie_defense' && room.donModeState?.defenseQueue[room.donModeState.currentDefenseIdx] === playerId)
        || (room.phase === 'don_check' && p.role === 'don');
    return waitingOnThem ? 'advance' : 'stay';
}
function advanceOnce(room) {
    if (room.winner) {
        setPhase(room, 'game_over');
        return 'game_over';
    }
    switch (room.phase) {
        case 'role_reveal':
            if (checkWin(room)) {
                setPhase(room, 'game_over');
                return 'game_over';
            }
            if (room.settings.donMode) {
                setPhase(room, 'planning_night');
                return 'planning_night';
            }
            if (!room.settings.startWithNight) {
                setPhase(room, 'day');
                return 'day';
            }
            setPhase(room, 'night');
            return 'night';
        case 'morning':
            // morning phase is no longer entered by the engine; this branch is a safety fallback only
            console.warn('[GameEngine] WARNING: morning phase was triggered (should not happen after engine fix)');
            room.day++;
            setPhase(room, 'day');
            return 'day';
        case 'night': {
            console.log('[GameEngine] phase transition: night -> resolving night actions');
            resolveNight(room);
            // Check win immediately (before final_words) — if kills end the game, go straight to game_over.
            if (checkWin(room)) {
                console.log('[GameEngine] phase transition: night -> game_over (win condition met)');
                setPhase(room, 'game_over');
                return 'game_over';
            }
            // If anyone died AND game isn't over, give them 30s for final words.
            // Temporarily revive the first victim so they can speak; death is finalized in final_words.
            if (room.killedLastNight.length > 0) {
                const primary = room.killedLastNight[0];
                const dyingPlayer = room.players.get(primary.id);
                if (dyingPlayer) {
                    dyingPlayer.isAlive = true;
                    dyingPlayer.deathType = null;
                }
                room.deathSpeakerId = primary.id;
                room.finalWordsReason = 'night_kill';
                console.log('[GameEngine] phase transition: night -> final_words (night kill, speaker:', primary.id, ')');
                setPhase(room, 'final_words');
                return 'final_words';
            }
            if (checkWin(room)) {
                setPhase(room, 'game_over');
                return 'game_over';
            }
            room.day++;
            setPhase(room, 'day');
            return 'day';
        }
        case 'day':
            setPhase(room, 'speech');
            return 'speech';
        case 'speech': {
            let nextIdx = room.currentSpeakerIdx + 1;
            // Skip slots belonging to players who died mid-round (e.g. foul elimination)
            while (nextIdx < room.speechOrder.length) {
                const sp = room.players.get(room.speechOrder[nextIdx]);
                if (sp?.isAlive && !sp.isSpectator)
                    break;
                nextIdx++;
            }
            if (nextIdx < room.speechOrder.length) {
                room.currentSpeakerIdx = nextIdx;
                const spDur = room.settings.donMode ? 60 : room.settings.speechDuration;
                room.timer = spDur;
                room.maxTimer = spDur;
                return 'speech';
            }
            // All speakers done
            if (room.nominations.size > 0) {
                const candidates = [...new Set(room.nominations.values())].filter(id => {
                    const p = room.players.get(id);
                    return p?.isAlive && !p.isSpectator;
                });
                if (candidates.length > 0) {
                    if (room.settings.donMode) {
                        // Don Mode: go straight to voting (no trial defense)
                        setPhase(room, 'voting');
                        return 'voting';
                    }
                    if (room.settings.trialDefense?.enabled) {
                        room.trialDefenseState = { candidateIds: candidates, currentCandidateIdx: 0 };
                        setPhase(room, 'trial_defense');
                        return 'trial_defense';
                    }
                    setPhase(room, 'voting');
                    return 'voting';
                }
            }
            // No nominations — skip to night or don_check
            if (room.settings.donMode) {
                return enterDonNight(room);
            }
            setPhase(room, 'night');
            return 'night';
        }
        case 'trial_defense': {
            if (!room.trialDefenseState) {
                setPhase(room, 'voting');
                return 'voting';
            }
            const nextIdx = room.trialDefenseState.currentCandidateIdx + 1;
            // Skip over dead/spectator candidates
            const { candidateIds } = room.trialDefenseState;
            let validIdx = nextIdx;
            while (validIdx < candidateIds.length) {
                const p = room.players.get(candidateIds[validIdx]);
                if (p?.isAlive && !p.isSpectator)
                    break;
                validIdx++;
            }
            if (validIdx < candidateIds.length) {
                room.trialDefenseState.currentCandidateIdx = validIdx;
                const spc = classicTies.get(room)?.defense ? 30 : (room.settings.trialDefense?.secondsPerCandidate ?? 30);
                room.timer = spc;
                room.maxTimer = spc;
                return 'trial_defense';
            }
            // All candidates done — move to voting
            room.trialDefenseState = null;
            {
                const ct = classicTies.get(room);
                if (ct?.defense) {
                    ct.defense = false;
                    setPhase(room, 'double_elim_vote');
                    return 'double_elim_vote';
                }
            }
            setPhase(room, 'voting');
            return 'voting';
        }
        case 'voting': {
            // resolveVotes sets room.deathSpeakerId + room.finalWordsReason as a side effect.
            // announceVoteResult in socket.ts calls it first; this call is safe when called again.
            if (!room.deathSpeakerId)
                resolveVotes(room);
            // Classic tie rule "double_vote": ask the room about the tied players
            if (!room.deathSpeakerId && !room.settings.donMode && classicTies.get(room)) {
                // Each tied player first gets 30 seconds to defend themselves
                const ct = classicTies.get(room);
                ct.defense = true;
                room.trialDefenseState = { candidateIds: [...ct.ids], currentCandidateIdx: 0 };
                setPhase(room, 'trial_defense');
                return 'trial_defense';
            }
            // Don Mode: detect tie → go to tie_defense instead of no-elim
            if (room.settings.donMode && !room.deathSpeakerId && room.donModeState) {
                const candidates = room.tribunalCandidates.filter(id => {
                    const p = room.players.get(id);
                    return p?.isAlive && !p.isSpectator;
                });
                const tied = detectDonModeTie(room, candidates);
                if (tied.length >= 2) {
                    room.donModeState.tieCandidates = tied;
                    room.donModeState.defenseQueue = [...tied];
                    room.donModeState.currentDefenseIdx = 0;
                    setPhase(room, 'tie_defense');
                    return 'tie_defense';
                }
            }
            if (room.deathSpeakerId) {
                const testPlayer = room.players.get(room.deathSpeakerId);
                // A voted-out jester has won; the table is not judged without them.
                if (testPlayer?.role === 'jester') {
                    setPhase(room, 'final_words');
                    return 'final_words';
                }
                if (testPlayer)
                    testPlayer.isAlive = false;
                const gameEnds = checkWin(room);
                if (testPlayer)
                    testPlayer.isAlive = true;
                if (gameEnds) {
                    if (testPlayer) {
                        testPlayer.isAlive = false;
                        testPlayer.deathType = 'vote';
                    }
                    room.deathSpeakerId = null;
                    room.finalWordsReason = null;
                    setPhase(room, 'game_over');
                    return 'game_over';
                }
                setPhase(room, 'final_words');
                return 'final_words';
            }
            if (checkWin(room)) {
                setPhase(room, 'game_over');
                return 'game_over';
            }
            if (room.settings.donMode) {
                return enterDonNight(room);
            }
            setPhase(room, 'night');
            return 'night';
        }
        case 'final_words': {
            // Finalize the deferred death
            const dyingId = room.deathSpeakerId;
            const reason = room.finalWordsReason;
            room.deathSpeakerId = null;
            room.finalWordsReason = null;
            console.log('[GameEngine] phase transition: final_words finished, reason:', reason, 'player:', dyingId);
            if (dyingId) {
                const dying = room.players.get(dyingId);
                if (dying) {
                    dying.isAlive = false;
                    dying.deathType = reason === 'night_kill' ? 'night' : reason === 'foul_death' ? 'foul' : 'vote';
                }
            }
            // The jester wins by being voted out, however the vote got there.
            if (reason === 'vote_elimination' && dyingId && room.players.get(dyingId)?.role === 'jester') {
                room.winner = 'neutral';
                room.winnerIds = [dyingId];
                classicTies.delete(room);
                setPhase(room, 'game_over');
                return 'game_over';
            }
            // Everyone the room voted to punish goes first; only then is the table judged
            // (otherwise the first death could hand the game to the second one's side).
            if (reason === 'vote_elimination') {
                const q = classicTies.get(room);
                const queue = room.donModeState ? room.donModeState.executeQueue : (q?.queue ?? []);
                while (queue.length) {
                    const nextId = queue.shift();
                    if (!room.players.get(nextId)?.isAlive)
                        continue;
                    room.deathSpeakerId = nextId;
                    room.finalWordsReason = 'vote_elimination';
                    setPhase(room, 'final_words');
                    return 'final_words';
                }
                if (q && !room.donModeState)
                    classicTies.delete(room);
            }
            if (checkWin(room, reason === 'night_kill')) {
                console.log('[GameEngine] phase transition: final_words -> game_over (win condition met)');
                setPhase(room, 'game_over');
                return 'game_over';
            }
            if (reason === 'night_kill' || reason === 'foul_death') {
                room.day++;
                if (room.settings.donMode) {
                    setPhase(room, 'speech'); // Don Mode: individual speeches next day
                    return 'speech';
                }
                setPhase(room, 'day');
                return 'day';
            }
            // vote_elimination
            if (room.settings.donMode) {
                return enterDonNight(room); // Don Mode: night begins
            }
            setPhase(room, 'night');
            return 'night';
        }
        // ── Don Mode phases ──────────────────────────────────────────────
        case 'planning_night': {
            if (room.donModeState)
                room.donModeState.planningNightCompleted = true;
            // Start Day 1 individual speeches (speech phase, nominations allowed from day 1)
            setPhase(room, 'speech');
            return 'speech';
        }
        case 'don_check': {
            // Don check is done (or timed out) — move to mafia kill selection
            setPhase(room, 'mafia_kill');
            return 'mafia_kill';
        }
        case 'mafia_kill': {
            // Kill target is locked in, but the Sheriff still investigates before the
            // night is resolved/announced (spec night order: Don → kill → Sheriff → resolve).
            return enterSheriffCheck(room);
        }
        case 'sheriff_check': {
            // Sheriff has acted (or timed out) — now resolve the mafia kill.
            return resolveDonNight(room);
        }
        case 'tie_defense': {
            if (!room.donModeState) {
                setPhase(room, 'revote');
                return 'revote';
            }
            const nextIdx = room.donModeState.currentDefenseIdx + 1;
            let validIdx = nextIdx;
            while (validIdx < room.donModeState.defenseQueue.length) {
                const p = room.players.get(room.donModeState.defenseQueue[validIdx]);
                if (p?.isAlive && !p.isSpectator)
                    break;
                validIdx++;
            }
            if (validIdx < room.donModeState.defenseQueue.length) {
                room.donModeState.currentDefenseIdx = validIdx;
                room.timer = 45; // spec: 45s per tied candidate
                room.maxTimer = 45;
                return 'tie_defense';
            }
            // All done → revote
            room.tribunalCandidates = room.donModeState.tieCandidates.filter(id => {
                const p = room.players.get(id);
                return p?.isAlive && !p.isSpectator;
            });
            setPhase(room, 'revote');
            return 'revote';
        }
        case 'revote': {
            if (!room.donModeState) {
                return enterDonNight(room);
            }
            // Detect winner or tie
            const revoteResult = resolveDonModeRevote(room);
            if (revoteResult === 'winner' && room.deathSpeakerId) {
                const testPlayer = room.players.get(room.deathSpeakerId);
                if (testPlayer)
                    testPlayer.isAlive = false;
                const gameEnds = checkWin(room);
                if (testPlayer)
                    testPlayer.isAlive = true;
                if (gameEnds) {
                    if (testPlayer) {
                        testPlayer.isAlive = false;
                        testPlayer.deathType = 'vote';
                    }
                    room.deathSpeakerId = null;
                    room.finalWordsReason = null;
                    setPhase(room, 'game_over');
                    return 'game_over';
                }
                setPhase(room, 'final_words');
                return 'final_words';
            }
            if (revoteResult === 'tie') {
                // Second tie — double elimination vote
                setPhase(room, 'double_elim_vote');
                return 'double_elim_vote';
            }
            // No elimination
            room.donModeState.tieCandidates = [];
            return enterDonNight(room);
        }
        case 'double_elim_vote': {
            const ct = classicTies.get(room);
            if (!room.donModeState && ct) {
                classicTies.delete(room);
                const yes = Object.values(ct.votes).filter(v => v).length;
                const no = Object.values(ct.votes).filter(v => !v).length;
                const executed = ct.ids.filter(id => room.players.get(id)?.isAlive);
                if (yes > no && executed.length > 0) {
                    room.deathSpeakerId = executed[0];
                    room.finalWordsReason = 'vote_elimination';
                    classicTies.set(room, { ids: [], votes: {}, queue: executed.slice(1) });
                    setPhase(room, 'final_words');
                    return 'final_words';
                }
                if (checkWin(room)) {
                    setPhase(room, 'game_over');
                    return 'game_over';
                }
                setPhase(room, 'night');
                return 'night';
            }
            if (room.donModeState) {
                const votes = Object.values(room.donModeState.doubleEliminationVotes);
                const yesCount = votes.filter(v => v).length;
                const noCount = votes.filter(v => !v).length;
                const executed = room.donModeState.tieCandidates.filter(id => room.players.get(id)?.isAlive);
                room.donModeState.tieCandidates = [];
                // Execute Both wins (yes > no): each executed player gets a 1-min final
                // speech (spec), sequentially, then the game continues to the night.
                // Release Both (no >= yes): both remain in the game.
                if (yesCount > noCount && executed.length > 0) {
                    room.donModeState.executeQueue = executed.slice(1);
                    room.deathSpeakerId = executed[0];
                    room.finalWordsReason = 'vote_elimination';
                    setPhase(room, 'final_words');
                    return 'final_words';
                }
                if (checkWin(room)) {
                    setPhase(room, 'game_over');
                    return 'game_over';
                }
            }
            return enterDonNight(room);
        }
        default:
            return room.phase;
    }
}
/** How much a vote counts: the mayor's is double, and so is the one of whoever got Santa's gift (not both: the bigger one). */
export function voteWeight(room, voter) {
    return Math.max(voter?.role === 'mayor' ? 2 : 1, voter && hasDoubleVote(room, voter.id) ? 2 : 1);
}
// ── Don Mode Helpers ──────────────────────────────────────────────────
/** Detect a voting tie in Don Mode. Returns tied player IDs or [] if no tie. */
function detectDonModeTie(room, candidateIds) {
    const counts = new Map();
    for (const [voterId, targetId] of room.votes.entries()) {
        if (!targetId)
            continue;
        if (candidateIds.length > 0 && !candidateIds.includes(targetId))
            continue;
        const voter = room.players.get(voterId);
        const weight = voteWeight(room, voter);
        counts.set(targetId, (counts.get(targetId) ?? 0) + weight);
    }
    if (counts.size === 0)
        return [];
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const topCount = sorted[0][1];
    if (sorted.length >= 2 && sorted[1][1] === topCount) {
        return sorted.filter(([, c]) => c === topCount).map(([id]) => id);
    }
    return [];
}
/** Resolve a Don Mode revote (between tieCandidates only). Sets deathSpeakerId on winner. */
function resolveDonModeRevote(room) {
    if (!room.donModeState)
        return 'no_elim';
    const candidates = room.donModeState.tieCandidates.filter(id => {
        const p = room.players.get(id);
        return p?.isAlive && !p.isSpectator;
    });
    const tied = detectDonModeTie(room, candidates);
    if (tied.length >= 2) {
        room.donModeState.tieCandidates = tied;
        return 'tie';
    }
    // Find top vote-getter among candidates
    const counts = new Map();
    for (const [voterId, targetId] of room.votes.entries()) {
        if (!targetId || !candidates.includes(targetId))
            continue;
        const voter = room.players.get(voterId);
        counts.set(targetId, (counts.get(targetId) ?? 0) + voteWeight(room, voter));
    }
    if (counts.size === 0)
        return 'no_elim';
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const winnerId = sorted[0][0];
    const winner = room.players.get(winnerId);
    if (!winner || !winner.isAlive)
        return 'no_elim';
    room.deathSpeakerId = winnerId;
    room.finalWordsReason = 'vote_elimination';
    room.donModeState.tieCandidates = [];
    return 'winner';
}
/** Resolve Don Mode mafia kill — requires ALL alive mafia to choose the same target. */
function resolveDonModeKill(room) {
    if (!room.donModeState)
        return;
    const aliveMafia = [...room.players.values()].filter(p => p.isAlive && !p.isSpectator && p.team === 'mafia');
    const votes = room.donModeState.mafiaKillVotes;
    const allVoted = aliveMafia.length > 0 && aliveMafia.every(p => votes[p.id]);
    if (!allVoted) {
        room.killedLastNight = [];
        room.mafiaKillTarget = null;
        return;
    }
    const choices = aliveMafia.map(p => votes[p.id]);
    const allSame = choices.every(t => t === choices[0]);
    if (!allSame) {
        room.killedLastNight = [];
        room.mafiaKillTarget = null;
        return;
    }
    const targetId = choices[0];
    const target = room.players.get(targetId);
    if (!target || !target.isAlive) {
        room.killedLastNight = [];
        room.mafiaKillTarget = null;
        return;
    }
    room.mafiaKillTarget = targetId;
    target.isAlive = false;
    target.deathType = 'night';
    room.killedLastNight = [{ id: targetId, name: target.anonAlias ?? target.name, lastWill: target.lastWill ?? null }];
}
/** Begin a Don-mode night: the Don's sheriff-check comes first — but if the Don
 *  is dead, skip straight to the mafia kill selection. */
function enterDonNight(room) {
    const donAlive = [...room.players.values()].some(p => p.isAlive && !p.isSpectator && p.role === 'don');
    if (donAlive) {
        setPhase(room, 'don_check');
        return 'don_check';
    }
    setPhase(room, 'mafia_kill');
    return 'mafia_kill';
}
/** After the mafia kill selection comes the Sheriff's step. It runs, for its full
 *  time, whether or not there is a living Sheriff: its absence or its length
 *  would tell the table that the Sheriff is gone. */
function enterSheriffCheck(room) {
    setPhase(room, 'sheriff_check');
    return 'sheriff_check';
}
/** Resolve the Don-mode night: apply the (unanimous) mafia kill, check for a win,
 *  then move to the victim's 1-minute last word or straight into the next day. */
function resolveDonNight(room) {
    resolveDonModeKill(room);
    if (checkWin(room)) {
        setPhase(room, 'game_over');
        return 'game_over';
    }
    if (room.killedLastNight.length > 0) {
        const primary = room.killedLastNight[0];
        const dying = room.players.get(primary.id);
        if (dying) {
            dying.isAlive = true;
            dying.deathType = null;
        }
        room.deathSpeakerId = primary.id;
        room.finalWordsReason = 'night_kill';
        setPhase(room, 'final_words');
        return 'final_words';
    }
    room.day++;
    setPhase(room, 'speech');
    return 'speech';
}
// ── Night Resolution ──────────────────────────────────────────────────
export function resolveNight(room) {
    const allActions = [...room.nightActions.values()];
    // Escort roleblocks
    const escortBlocked = new Set(allActions.filter(a => a.role === 'escort').map(a => a.targetId));
    // Effective actions (escort's own action counts; blocked players' actions do not)
    const actions = allActions.filter(a => a.role === 'escort' || !escortBlocked.has(a.actorId));
    // Doctor saves
    const savedByDoctor = new Set(actions.filter(a => a.role === 'doctor').map(a => a.targetId));
    // 🎅 Santa's gift: the one who gets it cannot be killed tonight, and votes twice tomorrow. It is told at dawn.
    const santa = santaState(room);
    const gifts = actions.filter(a => a.role === 'santa').map(a => a.targetId)
        .filter(id => room.players.get(id)?.isAlive);
    const giftedIds = new Set(gifts);
    santa.gifted = [...gifts];
    santa.double = new Set(gifts);
    santa.last = gifts[0] ?? null;
    if (gifts.length && actions.some(a => a.role === 'santa' && a.actorId === a.targetId))
        santa.selfUsed = true;
    // «Not the same player two nights in a row» counts the final choice only.
    room.lastDoctorTarget = allActions.find(a => a.role === 'doctor')?.targetId ?? null;
    // Bodyguard protections: targetId → bodyguardId
    const bodyguardProtects = new Map(actions.filter(a => a.role === 'bodyguard').map(a => [a.targetId, a.actorId]));
    room.killedLastNight = [];
    room.savedLastNight = false;
    room.newlyConvertedCultists = [];
    // ── Veteran alerts ───────────────────────────────────────────────────
    const alertedVeterans = new Set(actions.filter(a => a.role === 'veteran' && a.actorId === a.targetId).map(a => a.actorId));
    // Anyone (in effective actions) who visited an alerted veteran dies
    const veteranKillTargets = new Set();
    for (const action of actions) {
        if (alertedVeterans.has(action.targetId) && action.actorId !== action.targetId) {
            veteranKillTargets.add(action.actorId);
        }
    }
    for (const killId of veteranKillTargets) {
        const victim = room.players.get(killId);
        if (victim && victim.isAlive && victim.role !== 'vampire' && !giftedIds.has(killId)) {
            victim.isAlive = false;
            victim.deathType = 'night';
            room.killedLastNight.push({ id: killId, name: victim.anonAlias ?? victim.name, lastWill: victim.lastWill ?? null });
        }
    }
    // ── Cult leader recruits ─────────────────────────────────────────────
    for (const action of actions) {
        if (action.role !== 'cult_leader')
            continue;
        const target = room.players.get(action.targetId);
        if (!target || !target.isAlive || target.team === 'cult')
            continue;
        // Convert target to cultist
        target.role = 'cultist';
        target.team = 'cult';
        room.newlyConvertedCultists.push(target.id);
    }
    // ── Arsonist actions ─────────────────────────────────────────────────
    for (const action of actions) {
        if (action.role !== 'arsonist')
            continue;
        if (action.actorId === action.targetId) {
            // Ignite: kill all currently doused players
            for (const dousedId of room.dousedPlayers) {
                const doused = room.players.get(dousedId);
                if (!doused || !doused.isAlive)
                    continue;
                if (doused.role === 'vampire')
                    continue; // nothing kills a vampire at night
                if (savedByDoctor.has(dousedId) || giftedIds.has(dousedId)) {
                    room.savedLastNight = true;
                    continue;
                }
                doused.isAlive = false;
                doused.deathType = 'night';
                room.killedLastNight.push({ id: dousedId, name: doused.anonAlias ?? doused.name, lastWill: doused.lastWill ?? null });
            }
            room.dousedPlayers.clear();
        }
        else {
            // Douse the target
            room.dousedPlayers.add(action.targetId);
        }
    }
    // ── Standard kill intents ────────────────────────────────────────────
    // Mafia collective kill — majority consensus required.
    // If Mafia members vote for different targets, Don breaks a tie; otherwise no kill.
    {
        const mafiaVotes = actions.filter(a => a.role === 'mafia' || a.role === 'don').map(a => a.targetId);
        if (mafiaVotes.length === 1) {
            room.mafiaKillTarget = mafiaVotes[0];
        }
        else if (mafiaVotes.length > 1) {
            const counts = new Map();
            for (const t of mafiaVotes)
                counts.set(t, (counts.get(t) ?? 0) + 1);
            const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
            const [topId, topCount] = sorted[0];
            if (sorted.length === 1 || sorted[1][1] < topCount) {
                room.mafiaKillTarget = topId;
            }
            else {
                // Tied vote: Don's choice breaks the tie
                const donVote = actions.find(a => a.role === 'don')?.targetId;
                room.mafiaKillTarget = donVote ?? null;
            }
        }
    }
    const mafiaKills = room.mafiaKillTarget ? [room.mafiaKillTarget] : [];
    const maniacKills = actions.filter(a => a.role === 'maniac').map(a => a.targetId);
    const vigilanteKills = actions.filter(a => a.role === 'vigilante').map(a => a.targetId);
    const yakuzaKills = actions.filter(a => a.role === 'yakuza').map(a => a.targetId);
    const vampireBites = actions.filter(a => a.role === 'vampire').map(a => a.targetId);
    // Skip veteran-alerted targets (veteran kills them already; or veteran is immune while on alert)
    const killIntents = [...mafiaKills, ...maniacKills, ...vigilanteKills, ...yakuzaKills, ...vampireBites].filter(id => !alertedVeterans.has(id));
    for (const targetId of killIntents) {
        const target = room.players.get(targetId);
        if (!target || !target.isAlive)
            continue;
        // Halloween: a vampire cannot die at night. Only the day's vote can end it.
        if (target.role === 'vampire')
            continue;
        if (savedByDoctor.has(targetId) || giftedIds.has(targetId)) {
            room.savedLastNight = true;
            continue;
        }
        const bodyguardId = bodyguardProtects.get(targetId);
        if (bodyguardId) {
            const bodyguard = room.players.get(bodyguardId);
            if (bodyguard && bodyguard.isAlive) {
                bodyguard.isAlive = false;
                bodyguard.deathType = 'night';
                room.killedLastNight.push({ id: bodyguardId, name: bodyguard.anonAlias ?? bodyguard.name, lastWill: bodyguard.lastWill ?? null });
                room.savedLastNight = true;
                continue;
            }
        }
        target.isAlive = false;
        target.deathType = 'night';
        room.killedLastNight.push({ id: targetId, name: target.anonAlias ?? target.name, lastWill: target.lastWill ?? null });
    }
    // ── Werewolf: the full-moon maul ─────────────────────────────────────
    // Nothing stops it — no doctor, no bodyguard — except a vampire's nature
    // and a veteran on alert, who meets the beast at the door.
    for (const action of actions) {
        if (action.role !== 'werewolf' || !isFullMoon(room.day))
            continue;
        if (alertedVeterans.has(action.targetId))
            continue;
        const target = room.players.get(action.targetId);
        if (!target || !target.isAlive || target.role === 'vampire')
            continue;
        target.isAlive = false;
        target.deathType = 'night';
        room.killedLastNight.push({ id: target.id, name: target.anonAlias ?? target.name, lastWill: target.lastWill ?? null });
    }
}
// ── Night skip ────────────────────────────────────────────────────────
/**
 * «გასქიფვა». For the roles that may change their mind (see canRetarget) it locks
 * the chosen target (or passes, with none chosen). For the other roles it passes the night. Either way
 * nothing can be changed afterwards.
 */
export function skipNight(room, actor) {
    const inKill = room.phase === 'mafia_kill' && !!room.donModeState;
    if (room.phase !== 'night' && !inKill)
        throw new Error('Not night phase.');
    if (!actor.isAlive)
        throw new Error('You have been eliminated.');
    if (inKill ? actor.team !== 'mafia' : (!actor.role || !getRole(actor.role).wakeAtNight))
        throw new Error('Your role has no night ability.');
    if (lockedTonight(room).has(actor.id) || (!inKill && !canRetarget(actor.role) && room.nightActions.has(actor.id))) {
        throw new Error('უკვე დაფიქსირებულია.');
    }
    lockedTonight(room).add(actor.id);
    actor.hasActedThisPhase = true;
}
// ── Night Action ──────────────────────────────────────────────────────
export function submitNightAction(room, actor, targetId) {
    if (room.phase !== 'night')
        throw new Error('Not night phase.');
    if (!actor.isAlive)
        throw new Error('You have been eliminated.');
    if (!actor.role || !getRole(actor.role).wakeAtNight)
        throw new Error('Your role has no night ability.');
    if (isNightDone(room, actor))
        throw new Error('უკვე დაფიქსირებულია — შეცვლა აღარ შეიძლება.');
    const target = room.players.get(targetId);
    if (!target || target.isSpectator)
        throw new Error('Target not found.');
    const isSelfTarget = actor.id === targetId;
    const record = () => {
        room.nightActions.set(actor.id, { actorId: actor.id, targetId, role: actor.role, submittedAt: Date.now() });
        // A changeable choice is not «done» until it is locked.
        actor.hasActedThisPhase = !canRetarget(actor.role);
    };
    // Veteran goes on alert by self-targeting
    if (actor.role === 'veteran') {
        if (!isSelfTarget)
            throw new Error('To go on alert, target yourself.');
        record();
        return;
    }
    // Arsonist can douse a player OR ignite (self-target)
    if (actor.role === 'arsonist') {
        if (!isSelfTarget && !target.isAlive)
            throw new Error('Cannot douse an eliminated player.');
        record();
        return;
    }
    if (!target.isAlive)
        throw new Error('Cannot target an eliminated player.');
    // Doctor/bodyguard self-target validation
    if ((actor.role === 'doctor' || actor.role === 'bodyguard') && isSelfTarget && !room.settings.allowDoctorSelfHeal) {
        throw new Error('Self-protection is disabled in this room.');
    }
    // Doctor Pressure: cannot protect same target as last night
    if (actor.role === 'doctor' && room.activeEvent?.key === 'doctor_pressure' && room.lastDoctorTarget && room.lastDoctorTarget === targetId) {
        throw new Error('Doctor Pressure — you cannot protect the same player two nights in a row.');
    }
    // Mafia cannot kill fellow mafia (self-kill allowed if setting enabled)
    if ((actor.role === 'mafia' || actor.role === 'don') && target.team === 'mafia') {
        if (isSelfTarget && room.settings.mafiaCanSelfKill) {
            // allowed — fall through
        }
        else {
            throw new Error('You cannot target a fellow mafia member.');
        }
    }
    if (isSelfTarget && ['sheriff', 'maniac', 'vigilante', 'tracker', 'escort', 'vampire', 'werewolf'].includes(actor.role)) {
        throw new Error(actor.role === 'vampire' ? 'You cannot bite yourself.' : 'You cannot target yourself.');
    }
    // 🎅 Santa: not the same player two nights in a row, and a gift to himself once a game
    if (actor.role === 'santa') {
        const st = santaState(room);
        if (isSelfTarget && st.selfUsed)
            throw new Error('საკუთარ თავს საჩუქარს მხოლოდ ერთხელ აჩუქებ.');
        if (st.last === targetId)
            throw new Error('იმავე ადამიანს ზედიზედ ორჯერ ვერ აჩუქებ.');
    }
    // The werewolf is only a beast under the full moon
    if (actor.role === 'werewolf' && !isFullMoon(room.day))
        throw new Error('The moon is not full tonight.');
    // Cult leader cannot recruit cult members or self
    if (actor.role === 'cult_leader') {
        if (isSelfTarget)
            throw new Error('You cannot recruit yourself.');
        if (target.team === 'cult')
            throw new Error('Already a cult member.');
    }
    // Yakuza cannot target fellow yakuza (Shogun is an ally)
    if (actor.role === 'yakuza' && target.team === 'yakuza') {
        throw new Error('You cannot target a fellow Yakuza member.');
    }
    record();
}
/**
 * Sheriff results that can be given now. A check is final on the tap, but an
 * escort can still cancel it, so while a living escort has not chosen, the
 * answer waits. `nightOver`: nobody can block any more.
 */
export function takeInvestigations(room, nightOver = false) {
    if (room.phase !== 'night')
        return [];
    const blocked = blockedTonight(room);
    const escortPending = !nightOver && getAlivePlayers(room)
        .some(p => p.role === 'escort' && !p.isBot && p.isConnected && !isNightDone(room, p));
    if (escortPending)
        return [];
    const told = toldTonight(room);
    const out = [];
    for (const action of room.nightActions.values()) {
        if (action.role !== 'sheriff' || told.has(action.actorId) || blocked.has(action.actorId))
            continue;
        const actor = room.players.get(action.actorId);
        const result = actor ? getInvestigationResult(room, actor) : null;
        told.set(action.actorId, result ? { targetName: result.targetName, result: result.result } : null);
        if (result)
            out.push({ actorId: action.actorId, result });
    }
    return out;
}
export function getInvestigationResult(room, actor) {
    const action = room.nightActions.get(actor.id);
    if (!action)
        return null;
    const target = room.players.get(action.targetId);
    if (!target)
        return null;
    // Blackout Night: no investigation result returned
    if (room.activeEvent?.key === 'blackout_night')
        return null;
    if (!target.role)
        return null;
    // Sheriff Fog: 40% chance of incorrect result
    // A werewolf looks human except under the full moon.
    let correct = target.role === 'werewolf' ? isFullMoon(room.day) : isSuspiciousToSheriff(target.role);
    if (room.activeEvent?.key === 'sheriff_fog' && Math.random() < 0.4) {
        correct = !correct;
    }
    return {
        targetId: target.id,
        targetName: target.anonAlias ?? target.name,
        result: correct ? 'suspicious' : 'not_suspicious',
    };
}
export function getTrackResult(room, actor) {
    const action = room.nightActions.get(actor.id);
    if (!action)
        return null;
    const tracked = room.players.get(action.targetId);
    if (!tracked)
        return null;
    // A blocked tracker learns nothing; a blocked (or self-targeting) player went nowhere.
    const blocked = blockedTonight(room);
    if (blocked.has(actor.id))
        return null;
    const trackedAction = blocked.has(tracked.id) ? undefined : room.nightActions.get(tracked.id);
    const visited = trackedAction && trackedAction.targetId !== tracked.id ? room.players.get(trackedAction.targetId) : null;
    return {
        trackedName: tracked.anonAlias ?? tracked.name,
        visitedName: visited ? (visited.anonAlias ?? visited.name) : null,
    };
}
// ── Nomination ────────────────────────────────────────────────────────
/** Submit actions for Don Mode special phases */
export function submitDonCheck(room, actor, targetId) {
    if (room.phase !== 'don_check')
        throw new Error('Not Don Check phase.');
    if (actor.role !== 'don')
        throw new Error('Only the Don can perform this check.');
    if (!actor.isAlive)
        throw new Error('You are eliminated.');
    if (!room.donModeState)
        throw new Error('Don Mode is not active.');
    if (room.donModeState.donCheckDone)
        throw new Error('Don check already performed this night.');
    const target = targetId ? room.players.get(targetId) : null;
    if (targetId) {
        if (!target || !target.isAlive || target.isSpectator)
            throw new Error('Target not found or eliminated.');
        if (target.id === actor.id)
            throw new Error('Cannot check yourself.');
    }
    room.donModeState.donCheckTargetId = targetId;
    room.donModeState.donCheckDone = true;
    room.donModeState.donCheckResult = target ? target.role === 'sheriff' : null; // null: skipped
}
export function submitSheriffCheck(room, actor, targetId) {
    if (room.phase !== 'sheriff_check')
        throw new Error('Not Sheriff Check phase.');
    if (actor.role !== 'sheriff')
        throw new Error('Only the Sheriff can perform this check.');
    if (!actor.isAlive)
        throw new Error('You are eliminated.');
    if (!room.donModeState)
        throw new Error('Don Mode is not active.');
    if (room.donModeState.sheriffCheckDone)
        throw new Error('Sheriff check already performed this night.');
    const target = targetId ? room.players.get(targetId) : null;
    if (targetId) {
        if (!target || !target.isAlive || target.isSpectator)
            throw new Error('Target not found or eliminated.');
        if (target.id === actor.id)
            throw new Error('Cannot check yourself.');
    }
    room.donModeState.sheriffCheckTargetId = targetId;
    room.donModeState.sheriffCheckDone = true;
    // The Don reads innocent; regular Mafia read guilty (isSuspiciousToSheriff).
    room.donModeState.sheriffCheckResult = target ? isSuspiciousToSheriff(target.role) : null; // null: skipped
}
export function submitMafiaKillVote(room, actor, targetId) {
    if (room.phase !== 'mafia_kill')
        throw new Error('Not Mafia Kill phase.');
    if (actor.team !== 'mafia')
        throw new Error('Only Mafia team members can vote.');
    if (!actor.isAlive)
        throw new Error('You are eliminated.');
    if (!room.donModeState)
        throw new Error('Don Mode is not active.');
    const target = room.players.get(targetId);
    if (!target || !target.isAlive || target.isSpectator)
        throw new Error('Invalid target.');
    if (target.team === 'mafia')
        throw new Error('Cannot target a fellow Mafia member.');
    if (lockedTonight(room).has(actor.id))
        throw new Error('უკვე დაფიქსირებულია — შეცვლა აღარ შეიძლება.');
    room.donModeState.mafiaKillVotes[actor.id] = targetId;
}
export function submitDoubleEliminationVote(room, voter, yes) {
    if (room.phase !== 'double_elim_vote')
        throw new Error('Not Double Elimination Vote phase.');
    if (!voter.isAlive || voter.isSpectator)
        throw new Error('Must be an active player.');
    const ct = classicTies.get(room);
    if (!room.donModeState) {
        if (!ct)
            throw new Error('No runoff is running.');
        if (ct.ids.includes(voter.id))
            throw new Error('Tribunal candidates cannot vote in the runoff.');
        if (voter.hasActedThisPhase)
            throw new Error('Already voted.');
        ct.votes[voter.id] = yes;
        voter.hasActedThisPhase = true;
        return;
    }
    // Spec: players on the tribunal (the tied candidates) cannot vote in this runoff.
    if (room.donModeState.tieCandidates.includes(voter.id))
        throw new Error('Tribunal candidates cannot vote in the runoff.');
    if (voter.hasActedThisPhase)
        throw new Error('Already voted.');
    room.donModeState.doubleEliminationVotes[voter.id] = yes;
    voter.hasActedThisPhase = true;
}
export function allMafiaKillVotesSubmitted(room) {
    if (!room.donModeState)
        return false;
    const aliveMafia = [...room.players.values()].filter(p => p.isAlive && !p.isSpectator && p.team === 'mafia' && !p.isBot && p.isConnected);
    return aliveMafia.length > 0 && aliveMafia.every(p => lockedTonight(room).has(p.id));
}
export function allDoubleElimVotesSubmitted(room) {
    const ct = classicTies.get(room);
    if (!room.donModeState && !ct)
        return false;
    const skip = new Set(room.donModeState ? room.donModeState.tieCandidates : ct.ids);
    const alive = [...room.players.values()].filter(p => p.isAlive && !p.isSpectator && !p.isQueuedNextRound && !p.isBot && !skip.has(p.id));
    return alive.length > 0 && alive.every(p => p.hasActedThisPhase);
}
export function submitNomination(room, actor, nomineeId) {
    if (room.phase !== 'speech')
        throw new Error('Nominations are only allowed during speech phase.');
    if (!actor.isAlive)
        throw new Error('Eliminated players cannot nominate.');
    if (actor.isSpectator)
        throw new Error('Spectators cannot nominate.');
    // Don Mode allows nominations from Day 1; normal mode requires Day 2+
    if (!room.settings.donMode && room.day < 2)
        throw new Error('Nominations are not allowed on Day 1.');
    const currentSpeakerId = room.speechOrder[room.currentSpeakerIdx];
    if (actor.id !== currentSpeakerId)
        throw new Error('Only the current speaker may nominate.');
    if (nomineeId === null) {
        room.nominations.delete(actor.id);
        return;
    }
    if (nomineeId === actor.id)
        throw new Error('You cannot nominate yourself.');
    const nominee = room.players.get(nomineeId);
    if (!nominee)
        throw new Error('Player not found.');
    if (!nominee.isAlive)
        throw new Error('Cannot nominate an eliminated player.');
    room.nominations.set(actor.id, nomineeId);
}
// ── Voting ────────────────────────────────────────────────────────────
export function submitVote(room, voter, targetId) {
    if (room.phase !== 'voting' && room.phase !== 'revote')
        throw new Error('Not voting phase.');
    if (!voter.isAlive)
        throw new Error('Eliminated players cannot vote.');
    if (targetId !== null) {
        const target = room.players.get(targetId);
        if (!target)
            throw new Error('Target not found.');
        if (!target.isAlive)
            throw new Error('Cannot vote for an eliminated player.');
        if (target.id === voter.id)
            throw new Error('You cannot vote for yourself.');
        if (room.tribunalCandidates.length > 0 && !room.tribunalCandidates.includes(targetId)) {
            throw new Error('That player was not nominated for tribunal.');
        }
    }
    voter.voteTarget = targetId;
    room.votes.set(voter.id, targetId);
}
export function resolveVotes(room) {
    if (!room.donModeState && room.phase !== 'double_elim_vote') {
        const q = classicTies.get(room);
        if (q && !q.queue.length)
            classicTies.delete(room);
    }
    const counts = new Map();
    const eventMultiplier = room.activeEvent?.key === 'double_vote' ? 2 : 1;
    for (const [voterId, targetId] of room.votes.entries()) {
        if (!targetId)
            continue;
        if (room.tribunalCandidates.length > 0 && !room.tribunalCandidates.includes(targetId))
            continue;
        const voter = room.players.get(voterId);
        const weight = voteWeight(room, voter) * eventMultiplier;
        counts.set(targetId, (counts.get(targetId) ?? 0) + weight);
    }
    if (counts.size === 0)
        return null;
    const sorted = [...counts.entries()].sort((a, b) => b[1] - a[1]);
    const [topId, topCount] = sorted[0];
    if (sorted.length > 1 && sorted[1][1] === topCount) {
        // Don mode has its own tie procedure (defence, revote, runoff): no coin toss there.
        if (room.donModeState || room.settings.tieVoteRule === 'no_elimination')
            return null;
        const tied = sorted.filter(([, c]) => c === topCount).map(([id]) => id);
        if (room.settings.tieVoteRule === 'double_vote' && !room.settings.donMode) {
            // Nobody is chosen yet: the room votes whether to punish all the tied players.
            const alive = tied.filter(id => room.players.get(id)?.isAlive);
            if (alive.length >= 2) {
                const prev = classicTies.get(room);
                classicTies.set(room, { ids: alive, votes: {}, queue: [] });
                void prev;
            }
            return null;
        }
        const winnerId = tied[Math.floor(Math.random() * tied.length)];
        // Queue for final_words; death is finalized by advancePhase 'final_words'
        room.deathSpeakerId = winnerId;
        room.finalWordsReason = 'vote_elimination';
        return winnerId;
    }
    const target = room.players.get(topId);
    if (!target || !target.isAlive)
        return null;
    // Queue for final_words; death is finalized by advancePhase 'final_words'
    room.deathSpeakerId = topId;
    room.finalWordsReason = 'vote_elimination';
    return topId;
}
// ── Win Condition ─────────────────────────────────────────────────────
/** Roles that kill alone, for themselves. */
const SOLO_KILLERS = new Set(['maniac', 'arsonist', 'vampire', 'werewolf']);
const NIGHT_KILLERS = new Set(['mafia', 'don', 'yakuza', 'vigilante', 'veteran', ...SOLO_KILLERS]);
/** Can `o` ever get the solo killer `x` out of the game at night? */
function canStop(o, x) {
    if (o.role === 'cult_leader')
        return true; // converts them
    if (x.role === 'vampire')
        return false; // nothing kills a vampire at night
    return !!o.role && NIGHT_KILLERS.has(o.role);
}
/**
 * Is the game over, and for whom? While a solo killer lives no faction can win:
 * not the town, and no parity (mafia, yakuza, cult) either. A solo killer wins
 * when they are at least as many as everyone else and nobody left can stop them.
 * `voteIsNext`: the table votes before the next night, so a heavier vote (mayor,
 * Santa's gift) can still stop them.
 */
export function checkWin(room, voteIsNext = ['night', 'day', 'speech', 'trial_defense'].includes(room.phase)) {
    if (room.winner)
        return true;
    const alive = getAlivePlayers(room);
    const end = (winner, ids = null) => {
        room.winner = winner;
        room.winnerIds = ids;
        return true;
    };
    if (alive.length === 0)
        return end('draw');
    const solo = alive.filter(p => p.role && SOLO_KILLERS.has(p.role));
    if (solo.length > 0) {
        // Halloween's two monsters end the game together; every other killer is alone.
        const monsters = solo.filter(p => p.role === 'vampire' || p.role === 'werewolf');
        const sides = [...(monsters.length ? [monsters] : []), ...solo.filter(p => !monsters.includes(p)).map(p => [p])];
        for (const side of sides) {
            const others = alive.filter(p => !side.includes(p));
            const weight = (list) => list.reduce((n, p) => n + voteWeight(room, p), 0);
            if (others.length === 0 || (side.length >= others.length
                && !others.some(o => side.some(x => canStop(o, x)))
                && !(voteIsNext && weight(others) > weight(side)))) {
                return end('neutral', side.map(p => p.id));
            }
        }
        return false;
    }
    const count = (team) => alive.filter(p => p.team === team).length;
    const mafia = count('mafia'), town = count('town'), cult = count('cult'), yakuza = count('yakuza');
    const jesters = count('neutral');
    const cultLeader = alive.some(p => p.role === 'cult_leader');
    // Cult: leader alive and the cult outnumbers everyone else.
    if (cultLeader && cult >= mafia + town + jesters + yakuza)
        return end('cult');
    // Yakuza: at parity with all the others (the Shogun alone counts).
    if (yakuza > 0 && yakuza >= mafia + town + jesters + cult)
        return end('yakuza');
    // Town: every killing faction and the cult are gone. Only jesters left is nobody's game.
    if (mafia === 0 && cult === 0 && yakuza === 0)
        return end(town > 0 ? 'town' : 'draw');
    // Mafia: at parity with all the others.
    if (mafia > 0 && mafia >= town + jesters + cult + yakuza)
        return end('mafia');
    // Cultists who outlived their leader and cannot be outvoted any more: without this the game never ended.
    if (mafia === 0 && yakuza === 0 && cult >= town + jesters)
        return end('cult');
    return false;
}
export function buildGameOverResult(room) {
    const allRoles = {};
    for (const p of room.players.values()) {
        if (p.isSpectator)
            continue;
        allRoles[p.id] = {
            // Incognito stays on after the game; the round-long Anonymous perk lifts.
            name: p.incognito && p.anonAlias ? p.anonAlias : p.name,
            role: p.role ?? 'citizen',
            team: p.team ?? 'town',
        };
    }
    return {
        winner: room.winner ?? 'town',
        winnerIds: room.winnerIds ?? null,
        reason: room.drawReason,
        allRoles,
        timeline: [...(room.gameTimeline ?? [])],
    };
}
/**
 * Has every living, connected player with a move tonight finished? A player the
 * escort has already chosen is not waited for: their move is cancelled anyway.
 */
export function allNightActionsSubmitted(room) {
    const blocked = blockedTonight(room);
    return getAlivePlayers(room)
        .filter(p => !p.isBot && p.isConnected && !blocked.has(p.id) && hasNightMove(room, p))
        .every(p => isNightDone(room, p));
}
/** May the night close before its clock? Not while paused, and not a night in which nobody did anything. */
export function nightCanEndEarly(room) {
    return room.phase === 'night' && !room.isPaused
        && room.nightActions.size + lockedTonight(room).size > 0
        && allNightActionsSubmitted(room);
}
//# sourceMappingURL=gameService.js.map