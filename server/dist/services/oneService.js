/**
 * ერთი ღამე — the rooms, the clock and what each person is allowed to see.
 *
 * The rules are in oneCore.ts. This file is the table: who sits, the phase and its clock (deal -> night, one fixed-length
 * step after another -> day -> vote -> reveal -> results), and the one rule that matters most: every card and every night
 * action lives HERE only. `stateFor` sends each viewer their own cards and what they have learned, never anybody else's,
 * and the clock of a night step is the same whether or not the role exists, so neither the cards nor the timing give
 * anything away.
 */
import { randomBytes } from 'crypto';
import { ENGINE, MIN_PLAYERS, MAX_PLAYERS, nightSteps, DEFAULT_SETTINGS, cleanSettings, presetFor, validateRoles, countCards, deal, rememberDeal, openStep, actionStep, actorsOf, cleanAction, autoAction, doAction, snapshot, resolveVote, judge, seatRoles, midRoles, roleAt, fastMode, } from './oneCore.js';
import { E } from './oneStrings.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay } from './tableChat.js';
import { aiAvailable, generateStory } from './oneAi.js';
import { ROLE_NAME } from './oneStrings.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export const DEAL_MS = 8000;
export const VOTE_MS = 45000;
/** Once everybody has voted: this long to change a mind. */
export const LOCK_MS = 3000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export const REVEAL_MS = 10000;
export const HOLD_MS = 6000;
/** The dead and the winning side. */
export const DEATH_MS = 8000;
export const DEATH_HOLD_MS = 3000;
/** Everybody is ready to vote: the vote opens after this notice. */
export const GRACE_MS = 3000;
/** A finished game stays on the screen this long (the chronicle and the cards are read here) before everybody goes back to the lobby. */
export const RESULTS_MS = 180000;
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let botChatHook = null;
export function setBotChatHook(fn) { botChatHook = fn; }
let changeHook = null;
export function setChangeHook(fn) { changeHook = fn; }
let storyGen = i => generateStory(i);
export function _setStoryGen(fn) { storyGen = fn ?? (i => generateStory(i)); }
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
/** Test-only: shorter phases. */
const timing = { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, death: DEATH_MS, deathHold: DEATH_HOLD_MS, grace: GRACE_MS };
export function _setTiming(t) { Object.assign(timing, { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, death: DEATH_MS, deathHold: DEATH_HOLD_MS, grace: GRACE_MS }, t ?? {}); }
if (fastMode())
    _setTiming({ deal: 1500, vote: 6000, reveal: 3500, lock: 800, hold: 1500, death: 2500, deathHold: 800, grace: 800 });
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
/** Everyone seated (bots too): they are dealt cards, vote and win like anyone. */
const humans = (m) => m.players.filter(p => !p.left);
/** The people: no bots. A room with none is over, the host is one of them, and only they keep it alive. */
const real = (m) => m.players.filter(p => !p.left && !p.bot);
const nameOf = (m, id) => m.game?.names[id] ?? m.players.find(p => p.userId === id)?.nickname ?? '?';
const seatOf = (userId, socketId, nickname, who) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false });
// ── Rooms ───────────────────────────────────────────────────────────────────────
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
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, roles: {}, ...(fastMode() ? { step: 4, day: 25 } : {}) },
        phase: 'deal', step: -1, deadline: 0, game: null, gameNo: 0, story: 'off', storyText: null, createdAt: now, idleSince: null,
        players: [], spectators: [], kicked: new Set(), nudgedAt: new Map(),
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
    if (m.status !== 'lobby' || m.players.length >= m.maxPlayers)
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
/** In the lobby the seat goes. In a game the seat stays (the card is still on the table), the person is "gone". */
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
export const listMatches = () => [...matches.values()].filter(m => m.status === 'lobby' && hasSomeoneIn(real(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
const no = (error) => ({ ok: false, error });
/** The roles that would be dealt to the people at the table now. */
export const effectiveCounts = (m) => m.settings.rolesMode === 'auto' ? presetFor(humans(m).length) : { ...m.settings.roles };
export function rolesBlock(counts, n) {
    const v = validateRoles(counts, n);
    if (!v)
        return null;
    if (v.code === 'cards')
        return E.cardsCount(v.have, v.need);
    if (v.code === 'mafia')
        return E.needMafia;
    if (v.code === 'brothers')
        return E.brotherPair;
    return E.tooMany(ROLE_NAME[v.role], v.max);
}
export function startBlock(m) {
    const n = humans(m).length;
    if (n < MIN_PLAYERS)
        return E.minPlayers(MIN_PLAYERS);
    if (humans(m).filter(p => p.connected).length < n)
        return E.offline;
    return rolesBlock(effectiveCounts(m), n);
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no(E.hostOnlySettings);
    if (m.status !== 'lobby')
        return no(E.started);
    const before = m.settings;
    m.settings = cleanSettings(input, m.settings);
    // Switching to hand-picked roles starts from what the automatic set would have been.
    if (before.rolesMode === 'auto' && m.settings.rolesMode === 'manual' && countCards(m.settings.roles) === 0)
        m.settings.roles = presetFor(humans(m).length);
    return { ok: true, match: m };
}
function beginGame(m, now) {
    const seats = shuffle(humans(m).map(p => p.userId));
    const counts = effectiveCounts(m);
    const board = deal(seats, counts, rng);
    rememberDeal(board);
    const start = seatRoles(board);
    m.gameNo++;
    m.game = {
        no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])), counts, start, mid0: midRoles(board), board,
        notes: Object.fromEntries(seats.map(s => [s, [{ s: -1, i: { k: 'start', role: start[s] } }]])),
        steps: nightSteps(counts), stepApplied: false, chron: [], votes: {}, ready: new Set(), cont: new Set(), readyAt: null, phaseAt: now, botKey: '', botAt: new Map(), botDone: new Set(), outcome: null, verdict: null, endRoles: null, endMid: null,
    };
    m.story = 'off';
    m.storyText = null;
    m.status = 'play';
    m.phase = 'deal';
    m.step = -1;
    m.deadline = now + timing.deal;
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
    for (const p of m.players)
        p.left = false;
    beginGame(m, now);
    return { ok: true, match: m };
}
// ── The clock ───────────────────────────────────────────────────────────────────
const present = (m, id) => m.players.some(p => p.userId === id && !p.left && p.connected);
const stepMs = (m) => m.settings.step * 1000;
function pushChron(g, body) { if (body)
    g.chron.push({ ...body, after: snapshot(g.board) }); }
function mergeInfo(g, info, step) {
    var _a;
    for (const [seat, list] of Object.entries(info))
        for (const i of list)
            ((_a = g.notes)[seat] ?? (_a[seat] = [])).push({ s: step, i });
}
function enterStep(m, i, now) {
    const g = m.game;
    m.phase = 'night';
    m.step = i;
    m.deadline = now + stepMs(m);
    g.stepApplied = false;
    const r = openStep(g.board, g.start, g.steps[i]);
    mergeInfo(g, r.info, i);
    pushChron(g, r.chron);
}
/** The step's own choice, if it was not made in time: random, or nothing where that is logical. */
function closeStep(m) {
    const g = m.game;
    const step = g.steps[m.step];
    if (!actionStep(g.start, step) || g.stepApplied)
        return;
    const actor = actorsOf(g.start, step)[0];
    const r = doAction(g.board, step, actor, autoAction(step, actor, g.board, rng), true);
    mergeInfo(g, r.info, m.step);
    pushChron(g, r.chron);
    g.stepApplied = true;
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play' || !m.game)
        return null;
    const g = m.game;
    switch (m.phase) {
        case 'deal':
            if (now < m.deadline)
                return null;
            enterStep(m, 0, now);
            return { changed: true };
        case 'night':
            if (now < m.deadline)
                return botsAct(m, now) ? { changed: true } : null;
            closeStep(m);
            if (m.step + 1 < g.steps.length)
                enterStep(m, m.step + 1, now);
            else {
                m.phase = 'day';
                m.step = -1;
                m.deadline = now + m.settings.day * 1000;
                g.ready = new Set();
                g.readyAt = null;
                g.phaseAt = now;
            }
            return { changed: true };
        case 'day': {
            const who = humans(m).filter(p => p.connected);
            if (now >= m.deadline)
                return openVote(m, now);
            // Everybody here is ready: a short notice ("the vote starts in 3…") first, so the day never ends silently.
            const all = who.length > 0 && who.every(p => g.ready.has(p.userId));
            if (!all && g.readyAt !== null) {
                g.readyAt = null;
                return { changed: true };
            }
            if (all) {
                if (g.readyAt === null) {
                    g.readyAt = now;
                    return { changed: true };
                }
                if (now - g.readyAt >= timing.grace)
                    return openVote(m, now);
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'vote': {
            if (now >= m.deadline)
                return reveal(m, now);
            const voters = humans(m).filter(p => p.connected);
            const allIn = voters.length > 0 && voters.every(p => g.votes[p.userId]);
            if (allIn && m.deadline > now + timing.lock) {
                m.deadline = now + timing.lock;
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'reveal':
        case 'death': {
            const who = humans(m).filter(p => p.connected);
            const hold = m.phase === 'reveal' ? timing.hold : timing.deathHold;
            const all = who.length > 0 && who.every(p => g.cont.has(p.userId));
            if (now >= m.deadline || (all && now - g.phaseAt >= hold))
                return m.phase === 'reveal' ? death(m, now) : finish(m, now);
            return botsAct(m, now) ? { changed: true } : null;
        }
        default: return null;
    }
}
function openVote(m, now) { m.phase = 'vote'; m.deadline = now + timing.vote; m.game.readyAt = null; m.game.phaseAt = now; return { changed: true }; }
function reveal(m, now) {
    const g = m.game;
    g.endRoles = seatRoles(g.board);
    g.endMid = midRoles(g.board);
    g.outcome = resolveVote(g.votes, g.endRoles);
    g.verdict = judge(g.endRoles, g.outcome.dead);
    m.phase = 'reveal';
    m.deadline = now + timing.reveal;
    g.cont = new Set();
    g.phaseAt = now;
    return { changed: true };
}
/** After the votes were shown: the dead and the winning side. */
function death(m, now) {
    const g = m.game;
    m.phase = 'death';
    m.deadline = now + timing.death;
    g.cont = new Set();
    g.phaseAt = now;
    return { changed: true };
}
function finish(m, now) {
    const g = m.game;
    m.status = 'results';
    m.phase = 'results';
    m.deadline = now + RESULTS_MS;
    if (recorder) {
        try {
            recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s], won: !!g.verdict.won[s] }))), winners: g.verdict.winners });
        }
        catch { /* the board is not worth a game */ }
    }
    if (m.settings.ai && aiAvailable())
        requestStory(m);
    return { changed: true };
}
// ── Bots (the host seats them in the lobby; they play from the same public facts a player has) ──
const BOT_LINES = ['ჰმ, ძნელია გასაგები.', 'ვის რა აქვს სათქმელი?', 'ცოტა დაბნეული ვარ ამ ღამით 🤔', 'მოდი ყველამ ჩვენი ვერსია თქვას.', 'არ ვიცი, ვის ვენდო...', 'ჯერ ვუსმენ.', 'ვინმე ძალიან ჩუმადაა 👀'];
export function addBot(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m)
        return no(E.noRoom);
    const r = addBotSeat(m, 'lobby', 'one', byUserId, b => ({ ...b, left: false }), rng);
    return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId, byUserId, botId) {
    const m = matches.get(matchId);
    return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no('ბოტი ვერ ვიპოვე.');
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
/** A bot's night choice: always valid, random (the intriguer swaps two others). */
function botNightAction(step, actor, board) {
    if (step === 'intriguer') {
        const others = Object.keys(board.cards).filter(s => s !== actor);
        if (others.length < 2)
            return null;
        const a = others.splice(Math.floor(rng() * others.length), 1)[0];
        return { kind: 'intriguer', a, b: others[Math.floor(rng() * others.length)] };
    }
    if (step === 'detective' && rng() < 0.3) {
        const a = Math.floor(rng() * 3), b = (a + 1 + Math.floor(rng() * 2)) % 3;
        return { kind: 'detective', mid: [a, b] };
    }
    return autoAction(step, actor, board, rng);
}
function botsAct(m, now) {
    const g = m.game;
    if (!g)
        return false;
    const bots = g.seats.filter(id => m.players.some(p => p.userId === id && p.bot && !p.left));
    if (bots.length === 0)
        return false;
    const key = `${m.phase}:${m.step}`;
    if (g.botKey !== key) {
        g.botKey = key;
        g.botAt = new Map();
        g.botDone = new Set();
    }
    let did = false;
    for (const id of bots) {
        if (m.phase === 'night') {
            const step = g.steps[m.step];
            if (!actionStep(g.start, step) || g.stepApplied || actorsOf(g.start, step)[0] !== id)
                continue;
            if (!botWhen(g, `act:${id}`, now, 300, Math.max(400, stepMs(m) * 0.6)))
                continue;
            const a = botNightAction(step, id, g.board);
            const r = doAction(g.board, step, id, a);
            mergeInfo(g, r.info, m.step);
            pushChron(g, r.chron);
            g.stepApplied = true;
            did = true;
        }
        else if (m.phase === 'day') {
            const dayMs = m.settings.day * 1000;
            for (const i of [0, 1]) {
                // 0–2 short lines, each only sometimes; never anything about a card.
                if (!g.botAt.has(`say${i}:${id}`) && rng() < 0.45)
                    g.botDone.add(`say${i}:${id}`);
                if (botWhen(g, `say${i}:${id}`, now, 2000 + i * 5000, Math.max(3000, dayMs * 0.5))) {
                    const line = chatSay(m, id, BOT_LINES[Math.floor(rng() * BOT_LINES.length)], now);
                    if (line && typeof line !== 'string')
                        botChatHook?.(m, line);
                }
            }
            if (!g.ready.has(id) && botWhen(g, `ready:${id}`, now, 2500, Math.max(3500, Math.min(20000, dayMs * 0.6)))) {
                g.ready.add(id);
                did = true;
            }
        }
        else if (m.phase === 'reveal' || m.phase === 'death') {
            const lo = (m.phase === 'reveal' ? timing.hold : timing.deathHold) + 300;
            if (!g.cont.has(id) && botWhen(g, `cont:${id}`, now, lo, lo + 2500)) {
                g.cont.add(id);
                did = true;
            }
        }
        else if (m.phase === 'vote') {
            if (g.votes[id] || !botWhen(g, `vote:${id}`, now, 800, Math.max(1200, Math.min(6000, timing.vote * 0.4))))
                continue;
            const others = g.seats.filter(s => s !== id);
            if (others.length === 0)
                continue;
            g.votes[id] = others[Math.floor(rng() * others.length)];
            did = true;
        }
    }
    return did;
}
// ── The story (optional, and never waited for) ──────────────────────────────────
function storyInput(m) {
    const g = m.game;
    const o = g.outcome;
    const v = g.verdict;
    const n = (id) => g.names[id] ?? '?';
    const night = g.chron.map(c => {
        const base = { ეტაპი: ROLE_NAME[c.k === 'mafia' ? 'mafia' : c.k === 'brother' ? 'brother' : c.k] };
        switch (c.k) {
            case 'mafia': return { ...base, მოქმედი: c.by.map(n), ...(c.role ? { შუა_ბარათი: ROLE_NAME[c.role] } : {}) };
            case 'informant': return { ...base, მოქმედი: n(c.by), ნახა_მაფიოზები: c.saw.map(n) };
            case 'brother': return { ...base, მოქმედი: c.by.map(n) };
            case 'detective': return { ...base, მოქმედი: n(c.by), ...(c.player ? { შეხედა: n(c.player) } : { შუა_ბარათებს: c.saw.map(r => ROLE_NAME[r]) }) };
            case 'pickpocket': return { ...base, მოქმედი: n(c.by), ბარათი_წაართვა: n(c.target), აიღო: ROLE_NAME[c.took], მისცა: ROLE_NAME[c.gave] };
            case 'intriguer': return c.skipped ? { ...base, მოქმედი: n(c.by), არაფერი_გააკეთა: true } : { ...base, მოქმედი: n(c.by), გაცვალა: [n(c.a), n(c.b)] };
            case 'drunk': return { ...base, მოქმედი: n(c.by), აიღო_შუადან: ROLE_NAME[c.took], დატოვა_შუაში: ROLE_NAME[c.gave] };
            case 'insomniac': return { ...base, მოქმედი: n(c.by), ბარათი_შეიცვალა: c.changed };
        }
    });
    return {
        players: g.seats.map(s => ({ name: n(s), start: ROLE_NAME[g.start[s]], final: ROLE_NAME[g.endRoles[s]], dead: o.dead.includes(s), won: !!v.won[s] })),
        middle: { start: g.mid0.map(r => ROLE_NAME[r]), final: g.endMid.map(r => ROLE_NAME[r]) },
        night, votes: Object.entries(g.votes).map(([from, to]) => ({ from: n(from), to: n(to) })), winners: v.winners.map(n),
    };
}
function requestStory(m) {
    const no = m.gameNo;
    m.story = 'pending';
    const done = (text) => {
        const cur = matches.get(m.id);
        if (!cur || cur.gameNo !== no || cur.status !== 'results')
            return;
        cur.storyText = text;
        cur.story = text ? 'ready' : 'failed';
        changeHook?.(cur);
    };
    try {
        storyGen(storyInput(m)).then(done, () => done(null));
    }
    catch {
        done(null);
    }
}
// ── What a player does ──────────────────────────────────────────────────────────
const seated = (m, id) => !!m.game && m.game.seats.includes(id) && m.players.some(p => p.userId === id && !p.left);
/** A night action by the seat whose STARTING card is the role being woken. Applied at once; the step still lasts its whole time. */
export function act(matchId, userId, raw) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'night' || !m.game || !seated(m, userId))
        return no(E.notNow);
    const g = m.game;
    const step = g.steps[m.step];
    const kind = actionStep(g.start, step);
    if (!kind || actorsOf(g.start, step)[0] !== userId)
        return no(E.notYourStep);
    if (g.stepApplied)
        return no(E.alreadyDone);
    const a = cleanAction(step, userId, raw, g.board);
    if (!a)
        return no(E.badAction);
    const r = doAction(g.board, step, userId, a);
    mergeInfo(g, r.info, m.step);
    pushChron(g, r.chron);
    g.stepApplied = true;
    return { ok: true, match: m };
}
/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the death screen. */
export function ready(matchId, userId, on = true) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || !m.game || !seated(m, userId))
        return no(E.notNow);
    const set = m.phase === 'day' ? m.game.ready : m.phase === 'reveal' || m.phase === 'death' ? m.game.cont : null;
    if (!set)
        return no(E.notNow);
    if (on)
        set.add(userId);
    else
        set.delete(userId);
    return { ok: true, match: m };
}
/** A secret vote for one other player; it can be changed until the vote closes. */
export function vote(matchId, userId, target) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.game || !seated(m, userId))
        return no(E.notNow);
    if (typeof target !== 'string' || target === userId || !m.game.seats.includes(target))
        return no(E.badVote);
    m.game.votes[userId] = target;
    return { ok: true, match: m };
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
    m.status = 'lobby';
    m.phase = 'deal';
    m.step = -1;
    m.game = null;
    m.story = 'off';
    m.storyText = null;
    return { ok: true, match: m };
}
/** "კიდევ ერთი ღამე": same room, same roles (the automatic set follows the number of people), a new game at once. */
export function again(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no(E.noAgain);
    const r = rematch(matchId, byUserId);
    if (!r.ok)
        return r;
    // A hand-picked set that no longer fits the number of people goes back to the automatic one.
    if (m.settings.rolesMode === 'manual' && rolesBlock(m.settings.roles, humans(m).length))
        m.settings.rolesMode = 'auto';
    return startMatch(matchId, byUserId, now);
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
/** Which sides won, for the banner: town, the mafia, the informant alone, the jester. */
export function sidesOf(v, end) {
    const out = [];
    if (v.town)
        out.push('town');
    if (v.mafia)
        out.push('mafia');
    else if (v.winners.some(id => end[id] === 'informant'))
        out.push('informant');
    if (v.winners.some(id => end[id] === 'jester'))
        out.push('jester');
    return out;
}
export function stateFor(m, viewerUserId, now = Date.now()) {
    const g = m.game;
    const me = !!g && seated(m, viewerUserId);
    const step = g && m.status === 'play' && m.phase === 'night' ? g.steps[m.step] : null;
    const ended = m.phase === 'reveal' || m.phase === 'death' || m.status === 'results';
    let act = null;
    if (g && me && step) {
        const kind = actionStep(g.start, step);
        if (kind && actorsOf(g.start, step)[0] === viewerUserId)
            act = { kind, done: g.stepApplied };
    }
    const n = (id) => g?.names[id] ?? '?';
    const o = g?.outcome, v = g?.verdict;
    const revealInfo = ended && g && o && g.endRoles ? {
        votes: Object.entries(g.votes).map(([from, to]) => ({ from, to })), counts: o.counts,
        // The votes come first; who died and who won is told on the next screen, so it is not sent before.
        dead: m.phase === 'reveal' ? [] : o.dead.map(id => ({ id, role: g.endRoles[id], hunterOf: o.shots.find(s => s.target === id)?.hunter ?? null })), none: m.phase !== 'reveal' && o.dead.length === 0,
        verdict: m.phase === 'reveal' || !v ? null : { sides: sidesOf(v, g.endRoles), winners: v.winners },
    } : null;
    const counts = g ? g.counts : effectiveCounts(m);
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings, roles: { ...m.settings.roles } }, phase: m.phase,
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
        voteIn: g && m.phase === 'day' && g.readyAt !== null ? Math.max(0, g.readyAt + timing.grace - now) : null,
        step: m.status === 'play' && m.phase === 'night' ? m.step : -1, stepRole: step, steps: nightSteps(g ? g.counts : effectiveCounts(m)).length, stepList: nightSteps(g ? g.counts : effectiveCounts(m)),
        roles: counts, rolesIssue: m.status === 'lobby' ? rolesBlock(counts, humans(m).length) : null, preset: presetFor(humans(m).length),
        aiAvailable: aiAvailable(),
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
            userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
            voted: m.phase === 'vote' && !!g?.votes[p.userId], ready: (m.phase === 'day' && !!g?.ready.has(p.userId)) || ((m.phase === 'reveal' || m.phase === 'death') && !!g?.cont.has(p.userId)),
        })),
        me: {
            playing: me, notes: me && g ? (g.notes[viewerUserId] ?? []).map(x => ({ ...x })) : [], act,
            vote: me && m.phase === 'vote' ? g.votes[viewerUserId] ?? null : null, ready: me && (m.phase === 'day' ? !!g.ready.has(viewerUserId) : (m.phase === 'reveal' || m.phase === 'death') ? g.cont.has(viewerUserId) : false),
        },
        reveal: revealInfo,
        final: m.status === 'results' && g && o && v && g.endRoles && g.endMid ? {
            start: g.start, end: g.endRoles, midStart: g.mid0, midEnd: g.endMid, chron: g.chron,
            votes: Object.entries(g.votes).map(([from, to]) => ({ from, to })), counts: o.counts, dead: o.dead, shots: o.shots,
            verdict: { town: v.town, mafia: v.mafia, jester: v.jester, winners: v.winners },
            story: { state: m.story, text: m.storyText },
        } : null,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null,
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
    };
}
export const oneVoiceRoom = (matchId) => `one_${matchId}`;
export const oneVoiceRights = voiceRights('one', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];
export { roleAt };
//# sourceMappingURL=oneService.js.map