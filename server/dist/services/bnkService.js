/**
 * ბუნკერი — the rooms, the clock and what each person may see.
 *
 * The rules are in bnkCore.ts. This file is the table: who sits, the phases and their clock
 * (setup → intro → [reveal → speech → discussion → vote → (defense → revote) → outcome → last words] × rounds → ending → results),
 * and the rule that matters most: every card, every special card and every vote lives HERE only. `stateFor` sends each
 * viewer their OWN cards and the cards the others have REVEALED (everything of an eliminated player), never anything else;
 * votes stay hidden until the vote is closed.
 */
import { randomBytes } from 'crypto';
import { ENGINE, MIN_PLAYERS, MAX_PLAYERS, EXTRA_MAX, CATS, SPECIAL_NEEDS, fastMode, capacity, defaultRounds, cleanRounds, roundsRange, eliminationSchedule, roundQuota, tally, resolveVote, pickRandom, dealCards, redrawCards, fixYears, dealSpecial, SCENARIOS, ruleVerdict, VERDICT_WORD, } from './bnkCore.js';
import { E, L, CAT_NAME, FALLBACK } from './bnkStrings.js';
import { newTurnVoice, nextVoiceSpeaker, stallVerdict, applyVerdict, relaySilent, relayVerdict } from './bnkVoiceHealth.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay, chatHistory, chatMute } from './tableChat.js';
import { aiAvailable, generateScenario, generateEpilogue } from './bnkAi.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE, EXTRA_MAX };
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
const LOG_KEEP = 40;
export const DEFAULT_SETTINGS = { rounds: null, speech: null, discussion: null, special: true, narrate: false, hideOwn: true };
export const SPEECH_OPTIONS = [20, 30, 45, 60, 90];
export const DISCUSSION_OPTIONS = [60, 90, 120, 180, 300];
const oneOf = (v, opts) => (typeof v === 'number' && opts.includes(v) ? v : null);
export function cleanSettings(input, cur) {
    const i = (input && typeof input === 'object' ? input : {});
    const out = { ...cur };
    if ('rounds' in i)
        out.rounds = i.rounds === null ? null : Number.isFinite(Number(i.rounds)) ? Math.max(2, Math.min(8, Math.floor(Number(i.rounds)))) : cur.rounds;
    if ('speech' in i)
        out.speech = i.speech === null ? null : oneOf(i.speech, SPEECH_OPTIONS) ?? cur.speech;
    if ('discussion' in i)
        out.discussion = i.discussion === null ? null : oneOf(i.discussion, DISCUSSION_OPTIONS) ?? cur.discussion;
    if (typeof i.special === 'boolean')
        out.special = i.special;
    if (typeof i.narrate === 'boolean')
        out.narrate = i.narrate;
    if (typeof i.hideOwn === 'boolean')
        out.hideOwn = i.hideOwn;
    return out;
}
/** The lengths a table of n people plays with, host's choices and defaults together (seconds). */
export function resolvedTimers(s, n) {
    const small = n <= 5;
    const fast = fastMode();
    const speech = fast ? 3 : s.speech ?? (small ? 30 : 45);
    const speech1 = fast ? 4 : s.speech ? s.speech + 15 : small ? 45 : 60;
    const discussion = fast ? 6 : s.discussion ?? (small ? 90 : 120);
    const rounds = cleanRounds(n, s.rounds ?? defaultRounds(n));
    return { speech1, speech, discussion, rounds, schedule: eliminationSchedule(n, rounds) };
}
const T0 = { setupMin: 2500, setupHard: 60000, intro: 45000, reveal1: 40000, reveal: 25000, vote: 45000, lock: 3000, defense: 30000, revote: 30000, outcome: 14000, outcomeMin: 6000, last: 20000, endingMin: 7000, endingHard: 55000 };
const FAST = { setupMin: 600, setupHard: 60000, intro: 6000, reveal1: 6000, reveal: 5000, vote: 6000, lock: 800, defense: 3000, revote: 5000, outcome: 3000, outcomeMin: 1000, last: 2000, endingMin: 1500, endingHard: 55000 };
const timing = { ...T0 };
/** How long a speaker who has dropped out is waited for before the turn passes on. */
const SPEAKER_GRACE = 3000;
export function _setTiming(t) { Object.assign(timing, T0, t ?? {}); }
if (fastMode())
    _setTiming(FAST);
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let botChatHook = null;
export function setBotChatHook(fn) { botChatHook = fn; }
let changeHook = null;
export function setChangeHook(fn) { changeHook = fn; }
let scenarioGen = null;
export function _setScenarioGen(fn) { scenarioGen = fn; }
let epilogueGen = null;
export function _setEpilogueGen(fn) { epilogueGen = fn; }
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
const matches = new Map();
const playerMatch = new Map();
const code6 = () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (;;) {
        const c = Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('');
        if (![...matches.values()].some(m => m.code === c))
            return c;
    }
};
/** Everyone seated (bots too). */
const humans = (m) => m.players.filter(p => !p.left);
/** The people: no bots. */
const real = (m) => m.players.filter(p => !p.left && !p.bot);
const seatOf = (userId, socketId, nickname, who) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false });
const nm = (g, id) => g.names[id] ?? '?';
// ── Rooms (the same table as every game: see tableKit) ─────────────────────────
export const getMatch = (id) => matches.get(id) ?? null;
export function getMatchByCode(code) {
    const c = code.trim().toUpperCase();
    for (const m of matches.values())
        if (m.code === c)
            return m;
    return null;
}
export const isSpectator = (m, userId) => isWatcher(m, userId);
export function tableOf(userId) { const id = playerMatch.get(userId); return id ? matches.get(id) ?? null : null; }
export function createMatch(hostId, socketId, nickname, who, now = Date.now()) {
    const id = randomBytes(8).toString('hex');
    const m = {
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS },
        phase: 'setup', deadline: 0, game: null, gameNo: 0, createdAt: now, idleSince: null,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('bnk', hostId), nudgedAt: new Map(),
    };
    m.players.push(seatOf(hostId, socketId, nickname, who));
    matches.set(id, m);
    playerMatch.set(hostId, id);
    setTimeout(() => closeMatch(m), GC_MS).unref();
    return m;
}
function closeMatch(m) {
    matches.delete(m.id);
    for (const p of m.players)
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    for (const w of m.spectators)
        if (playerMatch.get(w.userId) === m.id)
            playerMatch.delete(w.userId);
}
export function joinMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || m.kicked.has(userId))
        return null;
    const there = m.players.find(p => p.userId === userId);
    if (there) {
        if (there.left)
            return null;
        there.socketId = socketId;
        there.connected = true;
        playerMatch.set(userId, matchId);
        m.idleSince = null;
        return { match: m, isNew: false };
    }
    if (m.status !== 'lobby') { // a game is going on: watch it, and sit down when the next one starts
        const w = waitAtTable(m, m.maxPlayers, userId, socketId, nickname, who);
        if (!w)
            return null;
        playerMatch.set(userId, matchId);
        m.idleSince = null;
        return { match: m, isNew: w.isNew };
    }
    if (m.players.length >= m.maxPlayers)
        return null;
    dropWatcher(m, userId);
    m.players.push(seatOf(userId, socketId, nickname, who));
    playerMatch.set(userId, matchId);
    m.idleSince = null;
    return { match: m, isNew: true };
}
export function spectateMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || !hasSomeoneIn(real(m)))
        return null;
    const r = addWatcher(m, userId, socketId, nickname, who);
    if (!r)
        return null;
    playerMatch.set(userId, matchId);
    return { match: m, isNew: r.isNew };
}
export function leaveSpectator(matchId, userId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    dropWatcher(m, userId);
    if (playerMatch.get(userId) === matchId)
        playerMatch.delete(userId);
    if (real(m).length === 0 && m.spectators.length === 0) {
        closeMatch(m);
        return null;
    }
    return m;
}
/** In the lobby the seat goes. In a game the seat stays (the cards are still on the table), the person is "gone". */
function removePlayer(m, userId) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(x => x.userId === userId);
    if (!p)
        return m;
    if (m.status === 'play')
        p.left = true;
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (real(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(real(m)) ?? m.hostId;
    return m;
}
export function leaveMatch(matchId, userId) { const m = matches.get(matchId); return m ? removePlayer(m, userId) : null; }
export function kickFromTable(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    const target = kickTarget(m, byUserId, targetUserId);
    if (!target || (target.bot && m.status !== 'lobby'))
        return null;
    const wasPlayer = m.players.some(p => p.userId === targetUserId);
    return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    return m && !m.players.some(p => p.bot && p.userId === targetUserId) && handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId, byUserId, targetUserId, now = Date.now()) {
    const m = matches.get(matchId);
    return m ? nudgeTarget(m, byUserId, targetUserId, now) : null;
}
export function resumeForUser(userId, socketId) {
    const id = playerMatch.get(userId);
    const m = id ? matches.get(id) : null;
    if (!m) {
        if (id)
            playerMatch.delete(userId);
        return null;
    }
    const p = m.players.find(x => x.userId === userId) ?? m.spectators.find(s => s.userId === userId);
    if (!p || p.left) {
        playerMatch.delete(userId);
        return null;
    }
    p.socketId = socketId;
    p.connected = true;
    m.idleSince = null;
    return m;
}
export function disconnectSocket(socketId, now = Date.now()) {
    for (const m of matches.values()) {
        const w = m.spectators.find(s => s.socketId === socketId);
        if (w) {
            leaveSpectator(m.id, w.userId);
            return m.id;
        }
        const p = m.players.find(x => x.socketId === socketId);
        if (!p)
            continue;
        if (m.status !== 'lobby') {
            p.connected = false;
            if (!real(m).some(h => h.connected))
                m.idleSince = m.idleSince ?? now;
            return m.id;
        }
        removePlayer(m, p.userId);
        return m.id;
    }
    return null;
}
export function sweepIdle(now = Date.now()) {
    const gone = [];
    for (const m of [...matches.values()]) {
        if (m.status === 'lobby')
            continue;
        if (real(m).some(h => h.connected)) {
            m.idleSince = null;
            continue;
        }
        m.idleSince = m.idleSince ?? now;
        if (now - m.idleSince >= IDLE_CLOSE_MS) {
            closeMatch(m);
            gone.push(m.id);
        }
    }
    return gone;
}
const listItem = (m) => ({
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?',
    playerCount: humans(m).length, bots: m.players.filter(p => p.bot).length, maxPlayers: m.maxPlayers, status: m.status,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
const no = (error) => ({ ok: false, error });
export function startBlock(m) {
    const n = humans(m).length;
    if (n < MIN_PLAYERS)
        return E.minPlayers(MIN_PLAYERS);
    if (humans(m).filter(p => p.connected).length < n)
        return E.offline;
    return null;
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no(E.hostOnlySettings);
    if (m.status !== 'lobby')
        return no(E.started);
    m.settings = cleanSettings(input, m.settings);
    return { ok: true, match: m };
}
const logAdd = (g, text) => { g.log.push({ n: ++g.logSeq, text }); if (g.log.length > LOG_KEEP)
    g.log.splice(0, g.log.length - LOG_KEEP); };
function localScenario() { return SCENARIOS[Math.floor(rng() * SCENARIOS.length)]; }
function beginGame(m, now) {
    const seats = shuffle(humans(m).map(p => p.userId));
    const used = new Map();
    const names = {};
    for (const id of seats) {
        const base = m.players.find(p => p.userId === id).nickname;
        const k = (used.get(base) ?? 0) + 1;
        used.set(base, k);
        names[id] = k === 1 ? base : `${base} (${k})`;
    }
    const n = seats.length;
    const timers = resolvedTimers(m.settings, n);
    const cards = Object.fromEntries(seats.map(s => [s, dealCards(rng)]));
    m.gameNo++;
    m.game = {
        no: m.gameNo, seats, names, n, cap: capacity(n), rounds: timers.rounds, schedule: timers.schedule, timers,
        sc: null, scSource: null,
        cards, shown: Object.fromEntries(seats.map(s => [s, CATS.map(() => false)])),
        special: Object.fromEntries(seats.map(s => [s, { kind: dealSpecial(rng), used: false }])),
        alive: [...seats], out: [], round: 0, quota: 0, picked: new Set(),
        queue: [], qi: 0, votes: {}, votes2: {}, tied: [], tieSlots: 0, preOut: [], first: null,
        immune: new Set(), double: new Set(), veto: new Set(), cancel: false, intel: Object.fromEntries(seats.map(s => [s, []])),
        log: [], logSeq: 0, outcome: null, ready: new Set(), goneAt: 0, botKey: '', botAt: new Map(), botDone: new Set(), vh: null, relayAt: new Map(),
        epi: { state: 'pending', data: null, source: 'rules', fallback: null, reasons: [], verdictByRules: 'partly' },
        survivors: [], startedAt: now, endingAt: 0, setupAt: now, outcomeAt: 0,
    };
    m.status = 'play';
    m.phase = 'setup';
    m.deadline = now + timing.setupMin;
    requestScenario(m);
}
export function startMatch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no(E.hostOnlyStart);
    if (m.status !== 'lobby')
        return no(E.started);
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    for (const p of m.players)
        p.left = false;
    beginGame(m, now);
    return { ok: true, match: m };
}
/** The catastrophe: the AI's if there is a key and it answers well, else one of the written ones. Never waited for beyond a minute. */
function requestScenario(m) {
    const no_ = m.gameNo;
    const g = m.game;
    const give = (sc) => {
        const cur = matches.get(m.id);
        if (!cur || cur.gameNo !== no_ || !cur.game || cur.game.sc)
            return;
        cur.game.sc = sc ?? localScenario();
        cur.game.scSource = sc ? 'ai' : 'fallback';
        changeHook?.(cur);
    };
    // No key (and no test double): the written scenarios, at once.
    if (!scenarioGen && !aiAvailable()) {
        g.sc = localScenario();
        g.scSource = 'fallback';
        return;
    }
    try {
        (scenarioGen ?? generateScenario)().then(give, () => give(null));
    }
    catch {
        give(null);
    }
}
// ── The clock ───────────────────────────────────────────────────────────────────
const present = (m, id) => m.players.some(p => p.userId === id && !p.left && p.connected);
const isBot = (m, id) => m.players.some(p => p.userId === id && p.bot);
const aliveHere = (m) => m.game.alive.filter(id => present(m, id));
const speaker = (g) => g.queue[g.qi] ?? null;
function startRound(m, now) {
    const g = m.game;
    g.round++;
    g.quota = roundQuota(g.n, g.schedule, g.round, g.alive.length, g.out.length);
    g.immune = new Set();
    g.double = new Set();
    g.veto = new Set();
    g.cancel = false;
    g.votes = {};
    g.votes2 = {};
    g.tied = [];
    g.preOut = [];
    g.first = null;
    g.outcome = null;
    g.picked = new Set();
    g.ready = new Set();
    if (g.round > g.schedule.length)
        logAdd(g, L.extra(g.round - g.schedule.length));
    // Round 1: the profession is opened for everybody; then one more card of their choice, like in every later round.
    if (g.round === 1)
        for (const id of g.alive)
            openCard(g, id, 0, true);
    for (const id of g.alive)
        if (g.shown[id].every(Boolean))
            g.picked.add(id);
    m.phase = 'reveal';
    m.deadline = now + (g.round === 1 ? timing.reveal1 : timing.reveal);
}
function openCard(g, id, idx, silent = false) {
    if (g.shown[id][idx])
        return false;
    g.shown[id][idx] = true;
    if (!silent)
        logAdd(g, L.revealed(nm(g, id), CATS[idx], g.cards[id][idx].text));
    return true;
}
const hiddenIdx = (g, id) => CATS.map((_, i) => i).filter(i => !g.shown[id][i]);
function startTurns(m, kind, queue, now) {
    const g = m.game;
    g.queue = queue;
    g.qi = 0;
    m.phase = kind;
    m.deadline = now + turnMs(m, kind);
}
const turnMs = (m, kind) => {
    const g = m.game;
    return kind === 'speech' ? (g.round === 1 ? g.timers.speech1 : g.timers.speech) * 1000 : kind === 'defense' ? timing.defense : timing.last;
};
export function advance(m, now = Date.now()) {
    if (m.status !== 'play' || !m.game)
        return null;
    const g = m.game;
    switch (m.phase) {
        case 'setup':
            if (g.sc && now >= m.deadline) {
                m.phase = 'intro';
                m.deadline = now + timing.intro;
                g.ready = new Set();
                return { changed: true };
            }
            if (!g.sc && now - g.setupAt >= timing.setupHard) {
                g.sc = localScenario();
                g.scSource = 'fallback';
                return { changed: true };
            }
            return null;
        case 'intro': {
            const who = humans(m).filter(p => p.connected);
            if (now >= m.deadline || (who.length > 0 && who.every(p => g.ready.has(p.userId)))) {
                startRound(m, now);
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'reveal': {
            const need = g.alive.filter(id => !g.picked.has(id) && present(m, id));
            if (now >= m.deadline || need.length === 0) {
                for (const id of g.alive)
                    if (!g.picked.has(id)) {
                        const h = hiddenIdx(g, id);
                        if (h.length)
                            openCard(g, id, h[Math.floor(rng() * h.length)]);
                        g.picked.add(id);
                    }
                const q = g.alive.slice();
                startTurns(m, 'speech', q, now);
                skipAbsent(m, now);
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'speech':
        case 'defense':
        case 'last': {
            if (now < m.deadline) {
                // A speaker who drops out in the middle of the turn is given a short grace (a flaky line), then the turn passes on.
                const sp = speaker(g);
                if (sp && !present(m, sp)) {
                    if (!g.goneAt)
                        g.goneAt = now;
                    else if (now - g.goneAt >= SPEAKER_GRACE) {
                        nextTurn(m, now);
                        return { changed: true };
                    }
                }
                else
                    g.goneAt = 0;
                return botsAct(m, now) ? { changed: true } : null;
            }
            nextTurn(m, now);
            return { changed: true };
        }
        case 'discussion': {
            const who = aliveHere(m);
            if (now >= m.deadline || (who.length > 0 && who.every(id => g.ready.has(id)))) {
                afterDiscussion(m, now);
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'vote': {
            if (now >= m.deadline) {
                closeVote(m, now);
                return { changed: true };
            }
            const voters = aliveHere(m);
            if (voters.length > 0 && voters.every(id => g.votes[id]) && m.deadline > now + timing.lock) {
                m.deadline = now + timing.lock;
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'revote': {
            if (now >= m.deadline) {
                closeRevote(m, now);
                return { changed: true };
            }
            const voters = aliveHere(m);
            if (voters.length > 0 && voters.every(id => g.votes2[id]) && m.deadline > now + timing.lock) {
                m.deadline = now + timing.lock;
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'outcome': {
            // The result stays on the screen for at least `outcomeMin`; after that everybody still in the game can say "go on".
            const who = aliveHere(m);
            const early = now >= g.outcomeAt + timing.outcomeMin && who.length > 0 && who.every(id => g.ready.has(id));
            if (now < m.deadline && !early)
                return botsAct(m, now) ? { changed: true } : null;
            if (g.outcome && g.outcome.out.length > 0) {
                startTurns(m, 'last', g.outcome.out.slice(), now);
                skipAbsent(m, now);
            }
            else
                afterRound(m, now);
            return { changed: true };
        }
        case 'ending': {
            const settled = g.epi.state === 'ready';
            if ((settled && now >= m.deadline) || now - g.endingAt >= timing.endingHard) {
                if (!settled)
                    g.epi.state = 'ready';
                finish(m, now);
                return { changed: true };
            }
            return null;
        }
        default: return null;
    }
}
/** A speaker who is not here (or who is a person gone) is skipped at once; a bot speaks briefly (see botsAct). */
function skipAbsent(m, now) {
    const g = m.game;
    while (m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last') {
        const s = speaker(g);
        if (s === null) {
            endTurns(m, now);
            return;
        }
        if (present(m, s))
            return;
        g.qi++;
        m.deadline = now + turnMs(m, m.phase);
    }
}
function nextTurn(m, now) {
    const g = m.game;
    g.goneAt = 0;
    g.qi++;
    m.deadline = now + turnMs(m, m.phase);
    skipAbsent(m, now);
}
function endTurns(m, now) {
    const g = m.game;
    if (m.phase === 'speech') {
        m.phase = 'discussion';
        m.deadline = now + g.timers.discussion * 1000;
        g.ready = new Set();
    }
    else if (m.phase === 'defense') {
        m.phase = 'revote';
        m.deadline = now + timing.revote;
        g.votes2 = {};
    }
    else if (m.phase === 'last')
        afterRound(m, now);
}
function afterDiscussion(m, now) {
    const g = m.game;
    if (g.cancel) {
        setOutcome(m, now, { kind: 'cancel', out: [], carried: g.quota, first: null, second: null, tied: [] });
        logAdd(g, L.cancelled);
        return;
    }
    if (g.quota <= 0) {
        setOutcome(m, now, { kind: 'none', out: [], carried: 0, first: null, second: null, tied: [] });
        return;
    }
    m.phase = 'vote';
    m.deadline = now + timing.vote;
    g.votes = {};
}
const votesOf = (g, v, valid) => {
    const list = Object.entries(v).filter(([from, to]) => g.alive.includes(from) && valid(to)).map(([from, to]) => ({ from, to }));
    const counts = tally({ votes: Object.fromEntries(list.map(x => [x.from, x.to])), double: g.double, veto: g.veto, immune: g.immune });
    return { votes: list, counts };
};
function closeVote(m, now) {
    const g = m.game;
    const first = votesOf(g, g.votes, to => g.alive.includes(to));
    g.first = first;
    const res = resolveVote(first.counts, g.quota);
    if (res.tied.length > 0) {
        g.tied = res.tied;
        g.tieSlots = res.tieSlots;
        g.preOut = res.out;
        logAdd(g, L.tie);
        startTurns(m, 'defense', res.tied.slice(), now);
        skipAbsent(m, now);
        return;
    }
    const final = settle(g, res.out, res.shortfall);
    setOutcome(m, now, { kind: final.random ? 'random' : final.out.length > 0 ? 'out' : 'carry', out: final.out, carried: g.quota - final.out.length, first, second: null, tied: [] });
}
/** After the votes: people who have to go but were not chosen (nobody voted) are picked at random only when the extra rounds ran out. */
function settle(g, out, shortfall) {
    const list = out.slice();
    let random = false;
    if (shortfall > 0 && g.round > g.schedule.length + EXTRA_MAX - 1) {
        const pool = g.alive.filter(id => !list.includes(id));
        list.push(...pickRandom(pool, shortfall, rng));
        random = true;
    }
    return { out: list, random };
}
function closeRevote(m, now) {
    const g = m.game;
    const second = votesOf(g, g.votes2, to => g.tied.includes(to));
    const res = resolveVote(second.counts, g.tieSlots);
    let out = [...g.preOut, ...res.out];
    let random = false;
    // Still tied (or nobody voted) in the last allowed extra round: the table does not wait forever.
    if ((res.tied.length > 0 || res.shortfall > 0) && g.round > g.schedule.length + EXTRA_MAX - 1) {
        const pool = res.tied.length ? res.tied : g.tied.filter(id => !out.includes(id));
        out.push(...pickRandom(pool, g.tieSlots - res.out.length, rng));
        random = true;
        logAdd(g, L.random);
    }
    setOutcome(m, now, { kind: random ? 'random' : out.length > 0 ? 'out' : 'carry', out, carried: g.quota - out.length, first: g.first, second, tied: g.tied.slice() });
}
function setOutcome(m, now, o) {
    const g = m.game;
    g.outcome = o;
    for (const id of o.out) {
        g.alive = g.alive.filter(x => x !== id);
        g.out.push({ id, round: g.round });
        // Everything an eliminated player had is on the table now.
        g.shown[id] = CATS.map(() => true);
        logAdd(g, L.out(nm(g, id)));
    }
    if (o.out.length === 0 && o.kind !== 'cancel')
        logAdd(g, L.none);
    if (o.carried > 0 && o.kind !== 'none')
        logAdd(g, L.carry(o.carried));
    g.ready = new Set();
    g.outcomeAt = now;
    m.phase = 'outcome';
    m.deadline = now + timing.outcome;
}
function afterRound(m, now) {
    const g = m.game;
    if (g.alive.length <= g.cap) {
        beginEnding(m, now);
        return;
    }
    startRound(m, now);
}
// ── The ending and the epilogue ─────────────────────────────────────────────────
const cardsOf = (g, id) => Object.fromEntries(g.cards[id].map(c => [CAT_NAME[c.cat], c.text]));
const hashOf = (t) => { let h = 7; for (const c of t)
    h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
const baseText = (t) => t.split(' · ')[0];
/** The rule-based epilogue. What it says depends on the survivors' real cards (who can heal, feed, repair, have children; their hobbies, bags, facts), so two games read differently. */
function fallbackEpilogue(g) {
    const surv = g.alive.map(id => ({ name: nm(g, id), cards: Object.fromEntries(g.cards[id].map(c => [c.cat, c.text])) }));
    const r = ruleVerdict(surv);
    const seed = hashOf(g.alive.map(id => g.cards[id].map(c => c.text).join('|')).join('#'));
    const pick = (a, k = 0) => a[(seed + k) % a.length];
    const sc = g.sc;
    const parts = [FALLBACK.intro(sc?.years ?? 2, sc?.title ?? 'ბუნკერი'), pick(FALLBACK[r.verdict])];
    for (const k of r.reasons) {
        const t = FALLBACK[k];
        if (typeof t === 'string')
            parts.push(t);
    }
    // A few of the survivors, each with something of their own (a hobby, the bag, a fact or the trade).
    const kinds = ['hobby', 'bag', 'fact', 'prof'];
    g.alive.slice(0, 3).forEach((id, i) => {
        const kind = kinds[(seed + i) % kinds.length];
        const card = g.cards[id].find(c => c.cat === kind);
        if (card)
            parts.push(FALLBACK[kind](nm(g, id), kind === 'prof' ? baseText(card.text) : card.text));
    });
    if (sc)
        parts.push(FALLBACK.problem[r.verdict](sc.bunker.problem));
    const gone = (id) => {
        const n = nm(g, id), h = hashOf(n + g.cards[id].map(c => c.text).join('|')) % 3;
        const bag = g.cards[id].find(c => c.cat === 'bag'), fact = g.cards[id].find(c => c.cat === 'fact');
        return h === 0 ? FALLBACK.gone(n) : h === 1 ? FALLBACK.goneBag(n, bag.text) : FALLBACK.goneFact(n, fact.text);
    };
    return { data: { epilogue: parts.join(' '), verdict: r.verdict, lines: Object.fromEntries(g.out.map(o => [nm(g, o.id), gone(o.id)])) }, reasons: r.reasons, verdict: r.verdict };
}
function beginEnding(m, now) {
    const g = m.game;
    g.survivors = g.alive.slice();
    g.endingAt = now;
    const fb = fallbackEpilogue(g);
    g.epi = { state: 'pending', data: null, source: 'rules', fallback: fb.data, reasons: fb.reasons, verdictByRules: fb.verdict };
    m.phase = 'ending';
    m.deadline = now + timing.endingMin;
    const no_ = m.gameNo;
    const input = {
        catastrophe: { title: g.sc.title, description: g.sc.description, outside: g.sc.outside }, years: g.sc.years, bunker: g.sc.bunker, capacity: g.cap,
        survivors: g.survivors.map(id => ({ name: nm(g, id), cards: cardsOf(g, id) })),
        eliminated: g.out.map(o => ({ name: nm(g, o.id), round: o.round, cards: cardsOf(g, o.id) })),
    };
    const done = (e) => {
        const cur = matches.get(m.id);
        if (!cur || cur.gameNo !== no_ || !cur.game)
            return;
        cur.game.epi.data = e ?? cur.game.epi.fallback;
        cur.game.epi.source = e ? 'ai' : 'rules';
        cur.game.epi.state = 'ready';
        changeHook?.(cur);
    };
    if (!epilogueGen && !aiAvailable()) {
        done(null);
        return;
    }
    try {
        (epilogueGen ?? generateEpilogue)(input).then(done, () => done(null));
    }
    catch {
        done(null);
    }
}
function finish(m, now) {
    const g = m.game;
    if (!g.epi.data)
        g.epi.data = g.epi.fallback;
    m.status = 'results';
    m.phase = 'results';
    if (recorder && countsForRewards(m)) {
        try {
            recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s], won: g.survivors.includes(s) }))), winners: g.survivors.filter(s => !isTableBot(s)) });
        }
        catch { /* the board is not worth a game */ }
    }
}
// ── Bots (the host seats them in the lobby) ─────────────────────────────────────
const BOT_LINES = [
    'ჰმ, საინტერესოა.', 'ჯერ ვუსმენ.', 'მოდი, ყველამ თავისი სათქმელი თქვას.', 'ცოტა დაბნეული ვარ, მაგრამ ვეცდები.', 'ძნელი არჩევანია ამ ყველაფერში 🤔',
    'მგონი ჩვენ ყველას გვჭირდება შანსი.', 'ვინმეს ექიმი თუ ჰყავს, ახლა დროა გამოჩნდეს.', 'მე მეჩვენება, რომ ბუნკერში ახალგაზრდები უფრო გამოდგებიან.',
    'ვინ რას აპირებს ხმის მიცემისას?', 'ყველას ბარათები კარგად დავიმახსოვროთ.', 'თქვენი ჯანმრთელობა რა მდგომარეობაშია?', 'შიმშილით არ გვინდა დავიხოცოთ, მარაგზე ვიფიქროთ.',
    'მე არავის მიმართ არაფერი მაქვს, მაგრამ ხმა უნდა მივცეთ.', 'რა ვქნათ, ადგილები ცოტაა…',
];
/** A bot's line in its own turn: often about one of the cards it has already opened. */
const BOT_LAST = ['წარმატებას გისურვებთ. ბუნკერი კარგად დაიცავით!', 'ვწუხვარ, მაგრამ გასაგებია. კარგად იყავით!', 'გმადლობთ ყველას. იმედია, სწორად აირჩიეთ.', 'მე წავალ, თქვენ კი ერთმანეთს მოუფრთხილდით.'];
const BOT_DEFENSE = ['გთხოვთ, კიდევ ერთხელ დაფიქრდით — ბუნკერში მე გამოგადგებით.', 'ეს ხმები სამართლიანი არ არის, მე ბევრის გაკეთება შემიძლია.', 'მე რომ წავიდე, ჯგუფი ბევრს დაკარგავს, დამიჯერეთ.'];
function botSpeech(g, id, phase) {
    if (phase === 'last')
        return BOT_LAST[Math.floor(rng() * BOT_LAST.length)];
    if (phase === 'defense')
        return BOT_DEFENSE[Math.floor(rng() * BOT_DEFENSE.length)];
    const open = g.cards[id].filter((_, i) => g.shown[id][i]);
    const c = open.length ? open[Math.floor(rng() * open.length)] : null;
    if (c && rng() < 0.6) {
        if (c.cat === 'prof')
            return `მე ვარ ${baseText(c.text)} — ეს ბუნკერში გამოგვადგება.`;
        if (c.cat === 'health')
            return `ჩემი ჯანმრთელობა: ${c.text}. ამაზე ნუ შეშფოთდებით.`;
        if (c.cat === 'hobby')
            return `თავისუფალ დროს ჩემი საქმეა: ${c.text}. გრძელ საღამოებს გავამხიარულებ.`;
        if (c.cat === 'bag')
            return `ჩემს ბარგში არის: ${c.text}. ვფიქრობ, გამოგვადგება.`;
        if (c.cat === 'phobia')
            return `ჩემი ფობია: ${c.text}. მაგრამ გავუმკლავდები.`;
        if (c.cat === 'bio')
            return `ჩემზე მოკლედ: ${c.text}.`;
        return `ერთი რამ ჩემზე: ${c.text}.`;
    }
    return BOT_LINES[Math.floor(rng() * BOT_LINES.length)];
}
export function addBot(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m)
        return no(E.noRoom);
    const r = addBotSeat(m, 'lobby', 'bnk', byUserId, b => ({ ...b, left: false }), rng);
    return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId, byUserId, botId) {
    const m = matches.get(matchId);
    return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no(E.botMissing);
}
/** True the first time `key` is due: its moment is picked (between `min` and `max` ms from first asked) and kept until the phase changes. */
function botWhen(g, key, now, min, max) {
    if (g.botDone.has(key))
        return false;
    const at = g.botAt.get(key);
    if (at === undefined) {
        g.botAt.set(key, now + min + Math.floor(rng() * Math.max(1, max - min)));
        return false;
    }
    if (now < at)
        return false;
    g.botDone.add(key);
    return true;
}
/** A bot uses its special card now and then: only the ones that are simple to aim (it never cancels a vote). */
function botSpecial(m, id) {
    const g = m.game;
    const sp = g.special[id];
    if (!sp || sp.used || !m.settings.special)
        return;
    const others = g.alive.filter(x => x !== id);
    const target = others.length ? others[Math.floor(rng() * others.length)] : undefined;
    const mineHidden = hiddenIdx(g, id).map(i => CATS[i]);
    const hiddenOf = (t) => hiddenIdx(g, t).map(i => CATS[i]);
    switch (sp.kind) {
        case 'immunity':
        case 'double_vote':
        case 'fresh_start':
            useSpecial(m.id, id, {});
            break;
        case 'swap_card':
            if (mineHidden.length)
                useSpecial(m.id, id, { cat: mineHidden[Math.floor(rng() * mineHidden.length)] });
            break;
        case 'random_reveal':
        case 'veto':
            if (target)
                useSpecial(m.id, id, { target });
            break;
        case 'force_reveal': {
            const h = target ? hiddenOf(target) : [];
            if (target && h.length)
                useSpecial(m.id, id, { target, cat: h[Math.floor(rng() * h.length)] });
            break;
        }
        default: break;
    }
}
/**
 * What the bots do, at human-looking moments (each one picked once, between a minimum and a maximum, and kept until the phase
 * changes). Every wait has an end, so a table of bots (and one person) never stands still: each action is also covered by the
 * phase's own deadline.
 */
function botsAct(m, now) {
    const g = m.game;
    if (!g)
        return false;
    const speaking = m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last';
    // An eliminated bot still says its last word; otherwise only the ones still in play act.
    const bots = (speaking ? g.seats : g.alive).filter(id => isBot(m, id));
    if (bots.length === 0)
        return false;
    const key = `${m.phase}:${g.round}:${g.qi}`;
    if (g.botKey !== key) {
        g.botKey = key;
        g.botAt = new Map();
        g.botDone = new Set();
    }
    const f = fastMode() ? 0.15 : 1;
    const when = (k, min, max) => botWhen(g, k, now, min * f, Math.max(min * f + 1, max * f));
    let did = false;
    const say = (id, text) => { const line = chatSay(m, id, text, now); if (line && typeof line !== 'string')
        botChatHook?.(m, line); };
    for (const id of bots) {
        if (m.phase === 'intro') {
            if (!g.ready.has(id) && when(`r:${id}`, 2500, 14000)) {
                g.ready.add(id);
                did = true;
            }
        }
        else if (m.phase === 'reveal') {
            if (g.picked.has(id) || !when(`pick:${id}`, 2000, 11000))
                continue;
            const h = hiddenIdx(g, id);
            if (h.length)
                openCard(g, id, h[Math.floor(rng() * h.length)]);
            g.picked.add(id);
            did = true;
        }
        else if (m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last') {
            if (speaker(g) !== id)
                continue;
            if (when('say', 700, 2500))
                say(id, botSpeech(g, id, m.phase));
            if (when('end', 7000, 15000)) {
                m.deadline = now;
                did = true;
            }
        }
        else if (m.phase === 'discussion') {
            // Some bots talk once or twice, some stay silent; all of them get ready at some point.
            if (!g.botAt.has(`q:${id}`)) {
                g.botAt.set(`q:${id}`, 0);
                const dice = rng();
                if (dice < 0.45)
                    g.botDone.add(`s0:${id}`);
                if (dice < 0.75)
                    g.botDone.add(`s1:${id}`);
                if (rng() > 0.3)
                    g.botDone.add(`sp:${id}`);
            }
            if (when(`s0:${id}`, 3000, 25000))
                say(id, BOT_LINES[Math.floor(rng() * BOT_LINES.length)]);
            if (when(`s1:${id}`, 30000, 60000))
                say(id, BOT_LINES[Math.floor(rng() * BOT_LINES.length)]);
            if (when(`sp:${id}`, 4000, 20000)) {
                botSpecial(m, id);
                did = true;
            }
            if (!g.ready.has(id) && when(`r:${id}`, 9000, 40000)) {
                g.ready.add(id);
                did = true;
            }
        }
        else if (m.phase === 'vote') {
            if (g.votes[id] || !when(`v:${id}`, 2500, 16000))
                continue;
            const others = g.alive.filter(s => s !== id);
            if (others.length) {
                g.votes[id] = others[Math.floor(rng() * others.length)];
                did = true;
            }
        }
        else if (m.phase === 'revote') {
            if (g.votes2[id] || !when(`v2:${id}`, 2500, 12000))
                continue;
            const others = g.tied.filter(s => s !== id);
            if (others.length) {
                g.votes2[id] = others[Math.floor(rng() * others.length)];
                did = true;
            }
        }
        else if (m.phase === 'outcome') {
            if (!g.ready.has(id) && when(`r:${id}`, 6500, 11000)) {
                g.ready.add(id);
                did = true;
            }
        }
    }
    return did;
}
// ── What a player does ──────────────────────────────────────────────────────────
const seated = (m, id) => !!m.game && m.game.seats.includes(id) && m.players.some(p => p.userId === id && !p.left);
const aliveSeat = (m, id) => seated(m, id) && m.game.alive.includes(id);
/** "I am ready" in the intro and in the discussion (and "go on" after a vote): when everybody here is, the phase ends early. */
export function ready(matchId, userId, on = true) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || (m.phase !== 'intro' && m.phase !== 'discussion' && m.phase !== 'outcome') || !aliveSeat(m, userId))
        return no(E.notNow);
    if (on)
        m.game.ready.add(userId);
    else
        m.game.ready.delete(userId);
    return { ok: true, match: m };
}
/** The card a player opens in the reveal phase (round 1: besides the profession, which is already open). */
export function reveal(matchId, userId, cat) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'reveal' || !aliveSeat(m, userId))
        return no(E.notNow);
    const g = m.game;
    if (g.picked.has(userId))
        return no(E.already);
    const idx = CATS.indexOf(cat);
    if (idx < 0 || g.shown[userId][idx])
        return no(E.badCard);
    openCard(g, userId, idx);
    g.picked.add(userId);
    return { ok: true, match: m };
}
/** The speaker is done: the next turn starts at once. */
export function endTurn(matchId, userId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || (m.phase !== 'speech' && m.phase !== 'defense' && m.phase !== 'last') || !m.game)
        return no(E.notNow);
    if (speaker(m.game) !== userId)
        return no(E.notYou);
    m.deadline = now;
    return { ok: true, match: m };
}
/** A secret vote for one other player; it can be changed until the vote closes. In the revote only the tied can be chosen. */
export function vote(matchId, userId, target) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || (m.phase !== 'vote' && m.phase !== 'revote') || !aliveSeat(m, userId))
        return no(E.notNow);
    const g = m.game;
    if (typeof target !== 'string' || target === userId || !g.alive.includes(target))
        return no(E.badVote);
    if (m.phase === 'revote') {
        if (!g.tied.includes(target))
            return no(E.badVote);
        g.votes2[userId] = target;
    }
    else
        g.votes[userId] = target;
    return { ok: true, match: m };
}
const EARLY = new Set(['reveal', 'speech', 'discussion', 'defense']);
/** The special card: once per game, in the talking phases, with the choices it needs. Resolved here, on the spot. */
export function useSpecial(matchId, userId, a = {}) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || !m.game || !aliveSeat(m, userId))
        return no(E.notNow);
    const g = m.game;
    if (!m.settings.special)
        return no(E.specialOff);
    const sp = g.special[userId];
    if (!sp || sp.used)
        return no(E.noSpecial);
    if (!EARLY.has(m.phase))
        return no(E.specialNotNow);
    // A card that changes the count is wasted in a round with no vote (nobody leaves this round): keep it for a later one.
    if ((sp.kind === 'immunity' || sp.kind === 'double_vote' || sp.kind === 'veto') && g.quota <= 0)
        return no(E.noVoteRound);
    const need = SPECIAL_NEEDS[sp.kind];
    const target = typeof a.target === 'string' ? a.target : null;
    // With hidden own cards a peek may also be aimed at yourself: the way to learn one of your own face-down cards, in private.
    const selfPeek = sp.kind === 'peek' && m.settings.hideOwn && target === userId;
    if (need.target && (!target || (target === userId && !selfPeek) || !g.alive.includes(target)))
        return no(E.badTarget);
    const idx = typeof a.cat === 'string' ? CATS.indexOf(a.cat) : -1;
    if (need.cat && idx < 0)
        return no(E.badTarget);
    const me = nm(g, userId);
    const done = () => { sp.used = true; logAdd(g, L.used(me, sp.kind)); return { ok: true, match: m }; };
    switch (sp.kind) {
        case 'swap_card': {
            if (g.shown[userId][idx])
                return no(E.badTarget);
            redrawCards(g.cards[userId], [idx], rng);
            return done();
        }
        case 'exchange': {
            if (g.shown[userId][idx] || g.shown[target][idx])
                return no(E.noEffect);
            const mine = g.cards[userId][idx], theirs = g.cards[target][idx];
            g.cards[userId][idx] = theirs;
            g.cards[target][idx] = mine;
            fixYears(g.cards[userId]);
            fixYears(g.cards[target]);
            return done();
        }
        case 'force_reveal': {
            if (g.shown[target][idx])
                return no(E.noEffect);
            const r = done();
            openCard(g, target, idx, true);
            logAdd(g, L.forced(nm(g, target), me, CATS[idx]));
            return r;
        }
        case 'random_reveal': {
            const h = hiddenIdx(g, target);
            if (!h.length)
                return no(E.noEffect);
            const r = done();
            openCard(g, target, h[Math.floor(rng() * h.length)]);
            return r;
        }
        case 'immunity':
            g.immune.add(userId);
            return done();
        case 'double_vote':
            g.double.add(userId);
            return done();
        case 'cancel_vote':
            if (m.phase === 'defense' || g.round > g.schedule.length || g.quota <= 0)
                return no(E.specialNotNow);
            g.cancel = true;
            return done();
        case 'veto':
            g.veto.add(target);
            return done();
        case 'swap_health': {
            const h = CATS.indexOf('health');
            if (!g.shown[userId][h] || !g.shown[target][h])
                return no(E.noEffect);
            const a_ = g.cards[userId][h], b_ = g.cards[target][h];
            g.cards[userId][h] = b_;
            g.cards[target][h] = a_;
            const r = done();
            logAdd(g, L.healthSwap(me, nm(g, target)));
            return r;
        }
        case 'peek': {
            if (g.shown[target][idx])
                return no(E.noEffect);
            g.intel[userId].push({ target: target, cat: CATS[idx], text: g.cards[target][idx].text, round: g.round });
            return done();
        }
        case 'fresh_start': {
            const h = hiddenIdx(g, userId);
            if (!h.length)
                return no(E.noEffect);
            redrawCards(g.cards[userId], h, rng);
            return done();
        }
    }
}
/** Back to the lobby: seats and host stay, the game is gone (also what ⛔ and "return" do). */
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no(E.noAgain);
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.connected && !p.left);
    if (real(m).length === 0) {
        closeMatch(m);
        return no(E.closed);
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(real(m));
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
    m.status = 'lobby';
    m.phase = 'setup';
    m.game = null;
    return { ok: true, match: m };
}
/** "კიდევ ერთი თამაში": same room, a new game at once (a table that is too small goes back to the lobby). */
export function again(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no(E.noAgain);
    const r = rematch(matchId, byUserId);
    if (!r.ok)
        return r;
    return startMatch(matchId, byUserId, now);
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
// ── The ghost chat ──────────────────────────────────────────────────────────────
/** In a game that is going on, eliminated players and watchers talk in a chat the players at the table do not see. */
export function isGhost(m, userId) {
    if (m.status !== 'play' || !m.game)
        return false;
    if (m.spectators.some(s => s.userId === userId))
        return !m.players.some(p => p.userId === userId);
    return m.game.seats.includes(userId) && !m.game.alive.includes(userId);
}
/** Writes a line; a ghost's is marked (watcher: true) and meant for ghosts only. */
export function say(m, userId, text, now = Date.now()) {
    const ghost = isGhost(m, userId);
    const r = chatSay(m, userId, text, now);
    if (r === null || typeof r === 'string')
        return r;
    if (ghost)
        r.watcher = true;
    return { line: r, ghost };
}
/** Who sees a line: everybody, or (a ghost's) the eliminated and the watchers. */
export function audience(m, ghost) {
    const all = [...m.players, ...m.spectators];
    return ghost ? all.filter(s => isGhost(m, s.userId)) : all;
}
export function history(m, viewerUserId) {
    const lines = chatHistory(m);
    if (m.status !== 'play')
        return lines;
    return isGhost(m, viewerUserId) ? lines : lines.filter(l => !l.watcher);
}
export { chatMute };
export function stateFor(m, viewerUserId, now = Date.now()) {
    const g = m.game;
    const me = !!g && seated(m, viewerUserId);
    const nPlayers = humans(m).length;
    const rr = roundsRange(Math.max(MIN_PLAYERS, nPlayers));
    const rs = resolvedTimers(m.settings, g ? g.n : Math.max(MIN_PLAYERS, nPlayers));
    const live = m.status === 'play' && !!g;
    const afterVote = !!g && (m.phase === 'defense' || m.phase === 'revote' || m.phase === 'outcome' || m.phase === 'last' || m.phase === 'ending' || m.status === 'results');
    const order = g ? g.seats.filter(id => m.players.some(p => p.userId === id)) : m.players.map(p => p.userId);
    const byId = new Map(m.players.map(p => [p.userId, p]));
    const meAlive = !!g && me && g.alive.includes(viewerUserId);
    const sp = g && me ? g.special[viewerUserId] : undefined;
    const results = m.status === 'results' && !!g && !!g.epi.data;
    const spk = g && (m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last') && speaker(g) ? { id: speaker(g), kind: m.phase, index: g.qi, total: g.queue.length } : null;
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings },
        resolved: { ...rs, cap: capacity(g ? g.n : Math.max(MIN_PLAYERS, nPlayers)), roundsMin: rr.min, roundsMax: rr.max },
        phase: m.phase, left: live ? Math.max(0, m.deadline - now) : 0,
        round: g?.round ?? 0, rounds: g?.rounds ?? rs.rounds, extra: g ? Math.max(0, g.round - g.schedule.length) : 0, quota: g?.quota ?? 0, cap: g?.cap ?? capacity(Math.max(MIN_PLAYERS, nPlayers)), aliveCount: g ? g.alive.length : nPlayers,
        scenario: g && g.sc && m.phase !== 'setup' ? g.sc : null,
        aiAvailable: aiAvailable(),
        players: order.map(id => {
            const p = byId.get(id);
            const out = g?.out.find(o => o.id === id);
            const all = !!out || results;
            return {
                userId: id, nickname: g ? nm(g, id) : p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
                alive: !g || g.alive.includes(id), outRound: out?.round ?? null,
                shown: g ? g.cards[id].filter((_, i) => all || g.shown[id][i]).map(c => ({ cat: c.cat, text: c.text })) : [],
                picked: !!g?.picked.has(id) && m.phase === 'reveal', voted: (m.phase === 'vote' && !!g?.votes[id]) || (m.phase === 'revote' && !!g?.votes2[id]), ready: (m.phase === 'intro' || m.phase === 'discussion' || m.phase === 'outcome') && !!g?.ready.has(id),
            };
        }),
        speaker: spk,
        nextSpeaker: spk && g ? nextVoiceSpeaker(g.queue, g.qi, id => present(m, id) && !isBot(m, id)) : null,
        voiceTrouble: spk && g?.vh && g.vh.key === turnKey(m) && g.vh.trouble ? spk.id : null,
        me: {
            playing: me, alive: meAlive,
            // With "hidden own cards" a card the viewer has not opened is face-down for him too: its text never leaves the server.
            cards: me && g ? g.cards[viewerUserId].map((c, i) => { const shown = g.shown[viewerUserId][i]; return { cat: c.cat, text: shown || !m.settings.hideOwn ? c.text : '', shown }; }) : [],
            special: sp && m.settings.special ? { ...sp } : null,
            intel: me && g ? g.intel[viewerUserId].map(x => ({ ...x })) : [],
            vote: me && g ? (m.phase === 'vote' ? g.votes[viewerUserId] ?? null : m.phase === 'revote' ? g.votes2[viewerUserId] ?? null : null) : null,
            ready: me && g ? g.ready.has(viewerUserId) : false,
            mustPick: me && meAlive && m.phase === 'reveal' && !!g && !g.picked.has(viewerUserId),
            flags: { immune: !!g?.immune.has(viewerUserId), double: !!g?.double.has(viewerUserId) },
        },
        tie: g && (m.phase === 'defense' || m.phase === 'revote') ? { tied: g.tied.slice(), slots: g.tieSlots } : null,
        tally: g && afterVote ? { first: g.outcome?.first ?? g.first, second: g.outcome?.second ?? null } : null,
        outcome: g && g.outcome && (m.phase === 'outcome' || m.phase === 'last') ? { kind: g.outcome.kind, out: g.outcome.out, carried: g.outcome.carried, tied: g.outcome.tied } : null,
        roundFlags: { cancelled: !!g?.cancel },
        log: g ? g.log.map(x => ({ ...x })) : [],
        final: results && g && g.sc ? {
            survivors: g.survivors, eliminated: g.out.map(o => ({ ...o })), cards: g.cards, scenario: g.sc,
            epilogue: { text: g.epi.data.epilogue, verdict: g.epi.data.verdict, verdictWord: VERDICT_WORD[g.epi.data.verdict], lines: Object.fromEntries(g.out.map(o => [o.id, g.epi.data.lines[nm(g, o.id)] ?? ''])), source: g.epi.source },
        } : null,
        ending: g && m.phase === 'ending' ? { survivors: g.survivors.slice() } : null,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
    };
}
// ── The speaker's voice line (see bnkVoiceHealth.ts) ────────────────────────────
const isTurn = (m) => m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last';
const turnKey = (m) => `${m.phase}:${m.game.round}:${m.game.qi}`;
/** The voice state of the turn that is on (made when the turn is first seen), or null outside a one-person turn. */
function vhTurn(m, now) {
    const g = m.game;
    if (!g || m.status !== 'play' || !isTurn(m) || !speaker(g))
        return null;
    const key = turnKey(m);
    if (!g.vh || g.vh.key !== key)
        g.vh = newTurnVoice(key, now);
    return g.vh;
}
/** A phone says its voice line is ready (or is not): kept for the diagnostics; the turn is never held back by it. */
export function voiceReady(matchId, userId, ok, why, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || !m.game || !seated(m, userId))
        return null;
    const tv = vhTurn(m, now);
    const role = !tv ? 'none' : speaker(m.game) === userId ? 'now' : nextVoiceSpeaker(m.game.queue, m.game.qi, id => present(m, id) && !isBot(m, id)) === userId ? 'next' : 'none';
    if (tv && role !== 'none') {
        tv.ready.set(userId, { at: now, ok, why: String(why ?? '').slice(0, 24), forNow: role === 'now' });
        if (role === 'now' && ok)
            tv.trouble = false; // he mended it himself
    }
    return { ok: true, role };
}
/**
 * A listener hears nothing from the speaker, 2 s into his turn. Returns what the caller (bnk.ts) must do: tell the speaker's phone to rebuild its
 * line (`rebuild`), tell the table (`banner`, the state changed), or nothing.
 */
export function voiceStall(matchId, reporterId, now = Date.now()) {
    const m = matches.get(matchId);
    const none = { act: 'ignore', speaker: null };
    if (!m || m.status !== 'play' || !m.game || !seated(m, reporterId))
        return none;
    const tv = vhTurn(m, now);
    const sp = speaker(m.game);
    if (!tv || !sp || sp === reporterId || isBot(m, sp) || !present(m, sp))
        return none;
    const listeners = humans(m).filter(p => !p.bot && p.connected && p.userId !== sp).length;
    const act = stallVerdict(tv, reporterId, listeners, now);
    applyVerdict(tv, act, now);
    return { act, speaker: sp };
}
/** A packet of the speaker went through the p2p relay (the server sees it; direct lines it does not). */
export function bnkNoteAudio(room, identity, now = Date.now()) {
    const m = matches.get(room.slice('bnk_'.length));
    const g = m?.game;
    if (!m || !g)
        return;
    g.relayAt.set(identity, now);
    if (g.vh && isTurn(m) && g.vh.key === turnKey(m) && speaker(g) === identity && now >= g.vh.at)
        g.vh.heard = true;
}
/** Relay rooms: a speaker whose packets do not arrive 2 s into his turn is told to rebuild his line. `changed`: the banner went up or down. */
export function voiceTick(m, now) {
    const g = m.game;
    const out = { rebuild: null, changed: false };
    if (!g || m.status !== 'play')
        return out;
    const tv = vhTurn(m, now);
    const sp = tv ? speaker(g) : null;
    if (!tv || !sp)
        return out;
    if (tv.trouble && tv.heard) {
        tv.trouble = false;
        out.changed = true;
        return out;
    }
    if (isBot(m, sp) || !present(m, sp) || !relaySilent(tv, g.relayAt.get(sp), now))
        return out;
    const v = relayVerdict(tv, now);
    applyVerdict(tv, v, now);
    if (v === 'rebuild')
        out.rebuild = sp;
    if (v === 'banner')
        out.changed = true;
    return out;
}
export const bnkVoiceRoom = (matchId) => `bnk_${matchId}`;
/**
 * Who may be HEARD in `bnk_<id>` at all (the join rule, for LiveKit tokens, the SFU and the p2p handshake): the people at the table. It does NOT
 * change per phase: the speaker changes every few seconds and a line cannot be re-made that fast, so a token made in the middle of a speech must
 * still be able to speak in the next one. The per-phase rule is bnkVoiceNow, which the p2p relay asks for every packet.
 */
export const bnkVoiceRights = voiceRights('bnk', id => matches.get(id) ?? null);
/**
 * Who may be heard RIGHT NOW: everybody at the table in the lobby, in the open discussion (the alive) and in the results; in the one-person turns
 * (a speech, a defense, a last word) ONLY the speaker; in every other phase (intro, reveal, vote, outcome, ending) nobody. The expelled and the
 * watchers only listen. Pure, so the tests and the relay can ask it for every packet.
 */
export function bnkCanPublish(m, userId) {
    if (m.status !== 'play')
        return true;
    const g = m.game;
    if (!g)
        return true;
    if (m.phase === 'discussion')
        return g.alive.includes(userId);
    if (m.phase === 'speech' || m.phase === 'defense' || m.phase === 'last')
        return speaker(g) === userId;
    return false;
}
export const bnkVoiceNow = (room, identity) => {
    const r = bnkVoiceRights(room, identity);
    if (!r || !r.canPublish)
        return r;
    const m = matches.get(room.slice('bnk_'.length));
    return { canPublish: !m || bnkCanPublish(m, identity) };
};
export function _reset() { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=bnkService.js.map