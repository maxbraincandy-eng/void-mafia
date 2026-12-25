/**
 * აზაზელი — the rooms, the clock and what each person is allowed to see.
 *
 * The rules are in oneCore.ts. This file is the table: who sits, the phase and its clock (deal -> night -> day -> vote
 * [-> runoff] -> reveal -> expulsion -> night ... -> results), and the one rule that matters most: where the demons are
 * lives HERE only. `stateFor` sends each viewer whether HE is possessed, never anybody else's state, until the table
 * expels somebody (then only "possessed or not" of that person) or the game is over. The night is the same length and
 * shows the same thing whoever acts, so neither the screens nor the timing give anything away.
 */
import { randomBytes } from 'crypto';
import { ENGINE, MIN_PLAYERS, MAX_PLAYERS, TWO_AZAZEL_MIN, EXORCIST_WINDOW, DEFAULT_SETTINGS, cleanSettings, settingsIssue, roleCounts, pickHosts, cleanProtect, autoProtect, moveDemons, resolveRound, judge, fastMode, } from './oneCore.js';
import { E, BOT_LINES } from './oneStrings.js';
import { addBotSeat, removeBotSeat, isTableBot, withoutBots } from './tableBots.js';
import { chatSay, chatHistory, chatMute } from './tableChat.js';
import { aiAvailable, generateStory } from './oneAi.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export const DEAL_MS = 8000;
export const VOTE_MS = 45000;
/** Once everybody has voted: this long to change a mind. */
export const LOCK_MS = 3000;
/** Who voted for whom: at least HOLD_MS on the screen, then everybody's "continue" (or this long) moves on. */
export const REVEAL_MS = 12000;
export const HOLD_MS = 6000;
/** The expelled one and what was inside. */
export const EXPEL_MS = 9000;
export const EXPEL_HOLD_MS = 4000;
/** Everybody is ready to vote: the vote opens after this notice. */
export const GRACE_MS = 3000;
/** A finished game stays on the screen this long (the journey and the votes are read here) before everybody goes back to the lobby. */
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
/** Test-only: shorter phases. */
const timing = { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, expel: EXPEL_MS, expelHold: EXPEL_HOLD_MS, grace: GRACE_MS };
export function _setTiming(t) { Object.assign(timing, { deal: DEAL_MS, vote: VOTE_MS, reveal: REVEAL_MS, lock: LOCK_MS, hold: HOLD_MS, expel: EXPEL_MS, expelHold: EXPEL_HOLD_MS, grace: GRACE_MS }, t ?? {}); }
if (fastMode())
    _setTiming({ deal: 2800, vote: 6000, reveal: 5500, lock: 800, hold: 1500, expel: 6500, expelHold: 800, grace: 800 });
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
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS, ...(fastMode() ? { night: 4, day: 25 } : {}) },
        phase: 'deal', deadline: 0, game: null, gameNo: 0, story: 'off', storyText: null, createdAt: now, idleSince: null,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('one', hostId), nudgedAt: new Map(),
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
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(real(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
const no = (error) => ({ ok: false, error });
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
/** The roles that would be dealt to the people at the table now. */
export const effectiveCounts = (m) => roleCounts(m.settings, humans(m).length);
export function startBlock(m) {
    const n = humans(m).length;
    if (n < MIN_PLAYERS)
        return E.minPlayers(MIN_PLAYERS);
    if (humans(m).filter(p => p.connected).length < n)
        return E.offline;
    if (settingsIssue(m.settings, n))
        return E.twoAzazels(TWO_AZAZEL_MIN);
    return null;
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no(E.hostOnlySettings);
    if (m.status !== 'lobby')
        return no(E.started);
    const next = cleanSettings(input, m.settings);
    // Two Azazels are chosen only while the table is big enough (a table that shrinks later is stopped at the start).
    if (next.azazels === 2 && m.settings.azazels !== 2 && settingsIssue(next, humans(m).length))
        return no(E.twoAzazels(TWO_AZAZEL_MIN));
    m.settings = next;
    return { ok: true, match: m };
}
const aliveIds = (g) => g.seats.filter(s => !g.out.some(o => o.id === s));
const isAlive = (g, id) => g.seats.includes(id) && !g.out.some(o => o.id === id);
const liveDemons = (g) => g.demons.filter(d => d.alive);
const hostsNow = (g) => liveDemons(g).map(d => d.host);
const exWindowMs = (m) => Math.round(m.settings.night * 1000 * EXORCIST_WINDOW);
function beginGame(m, now) {
    const seats = shuffle(humans(m).map(p => p.userId));
    const hosts = pickHosts(seats, m.settings.azazels, rng);
    const exorcistId = m.settings.exorcist ? seats[Math.floor(rng() * seats.length)] : null;
    m.gameNo++;
    m.game = {
        no: m.gameNo, seats, names: Object.fromEntries(humans(m).map(p => [p.userId, p.nickname])),
        roles: Object.fromEntries(seats.map(s => [s, s === exorcistId ? 'exorcist' : 'citizen'])), exorcistId,
        demons: hosts.map(h => ({ host: h, alive: true, trail: [h] })), out: [], nights: [], days: [], n: 0,
        log: Object.fromEntries(seats.map(s => [s, [{ n: 0, possessed: hosts.includes(s) }]])),
        nightAt: 0, protect: null, round: 'main', votes: {}, votes2: {}, candidates: [], ready: new Set(), cont: new Set(), readyAt: null, phaseAt: now,
        botKey: '', botAt: new Map(), botDone: new Set(), expel: null, winner: null, winners: [],
    };
    m.story = 'off';
    m.storyText = null;
    m.status = 'play';
    m.phase = 'deal';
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
    gameStarts(m);
    for (const p of m.players)
        p.left = false;
    beginGame(m, now);
    return { ok: true, match: m };
}
// ── The clock ───────────────────────────────────────────────────────────────────
/** Everybody who still has a say: alive, here and connected. Nobody waits for the rest. */
const voters = (m) => { const g = m.game; return humans(m).filter(p => p.connected && isAlive(g, p.userId)); };
export function advance(m, now = Date.now()) {
    if (m.status !== 'play' || !m.game)
        return null;
    const g = m.game;
    switch (m.phase) {
        case 'deal':
            if (now < m.deadline)
                return null;
            return startNight(m, now);
        case 'night':
            if (now < m.deadline)
                return botsAct(m, now) ? { changed: true } : null;
            return endNight(m, now);
        case 'day': {
            const who = voters(m);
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
                return closeVote(m, now);
            const votes = g.round === 'main' ? g.votes : g.votes2;
            const who = voters(m);
            const allIn = who.length > 0 && who.every(p => votes[p.userId]);
            if (allIn && m.deadline > now + timing.lock) {
                m.deadline = now + timing.lock;
                return { changed: true };
            }
            return botsAct(m, now) ? { changed: true } : null;
        }
        case 'reveal':
        case 'expel': {
            const who = voters(m);
            const hold = m.phase === 'reveal' ? timing.hold : timing.expelHold;
            const all = who.length > 0 && who.every(p => g.cont.has(p.userId));
            if (now >= m.deadline || (all && now - g.phaseAt >= hold))
                return m.phase === 'reveal' ? afterReveal(m, now) : afterExpel(m, now);
            return botsAct(m, now) ? { changed: true } : null;
        }
        default: return null;
    }
}
function startNight(m, now) {
    const g = m.game;
    // Checked here too, so no game can ever start a night that is already decided.
    const w = judge(aliveIds(g).length, hostsNow(g).length);
    if (w) {
        g.winner = w;
        return finish(m, now);
    }
    g.n++;
    m.phase = 'night';
    m.deadline = now + m.settings.night * 1000;
    g.nightAt = now;
    g.protect = null;
    g.phaseAt = now;
    return { changed: true };
}
/** The night is over: the exorcist's protection (or a random one), then every demon moves. Everybody is told about himself only. */
function endNight(m, now) {
    const g = m.game;
    const alive = aliveIds(g);
    let protectedId = null, auto = false;
    if (g.exorcistId && alive.includes(g.exorcistId)) {
        protectedId = g.protect && g.protect !== g.exorcistId && alive.includes(g.protect) ? g.protect : null;
        if (!protectedId) {
            protectedId = autoProtect(g.exorcistId, alive, rng);
            auto = true;
        }
    }
    const moves = moveDemons(alive, g.demons, protectedId, rng);
    for (const mv of moves) {
        const d = g.demons[mv.demon];
        d.host = mv.to;
        d.trail.push(mv.to);
    }
    g.nights.push({ n: g.n, protectedId, auto });
    const hosts = hostsNow(g);
    for (const s of alive)
        g.log[s].push({ n: g.n, possessed: hosts.includes(s) });
    m.phase = 'day';
    m.deadline = now + m.settings.day * 1000;
    g.ready = new Set();
    g.readyAt = null;
    g.phaseAt = now;
    g.votes = {};
    g.votes2 = {};
    g.candidates = [];
    g.round = 'main';
    g.expel = null;
    return { changed: true };
}
function openVote(m, now) { m.phase = 'vote'; m.deadline = now + timing.vote; m.game.readyAt = null; m.game.phaseAt = now; return { changed: true }; }
function closeVote(m, now) {
    const g = m.game;
    m.phase = 'reveal';
    m.deadline = now + timing.reveal;
    g.cont = new Set();
    g.phaseAt = now;
    return { changed: true };
}
/** After the votes were shown: a tie at the top goes to ONE runoff among the tied; otherwise somebody is expelled, or nobody. */
function afterReveal(m, now) {
    const g = m.game;
    const r = resolveRound(g.round === 'main' ? g.votes : g.votes2);
    if (g.round === 'main' && r.tied.length > 1) {
        g.round = 'runoff';
        g.candidates = r.tied;
        g.votes2 = {};
        m.phase = 'vote';
        m.deadline = now + timing.vote;
        g.phaseAt = now;
        g.cont = new Set();
        return { changed: true };
    }
    const id = r.expelled;
    let possessed = null;
    if (id) {
        const d = g.demons.find(x => x.alive && x.host === id);
        possessed = !!d;
        if (d)
            d.alive = false;
        g.out.push({ id, day: g.n, possessed });
    }
    const main = resolveRound(g.votes);
    g.days.push({
        day: g.n, votes: { ...g.votes }, counts: main.counts,
        runoff: g.round === 'runoff' ? { candidates: [...g.candidates], votes: { ...g.votes2 }, counts: resolveRound(g.votes2).counts } : null,
        expelled: id, possessed,
    });
    g.expel = { id, possessed };
    g.winner = judge(aliveIds(g).length, hostsNow(g).length);
    m.phase = 'expel';
    m.deadline = now + timing.expel;
    g.cont = new Set();
    g.phaseAt = now;
    return { changed: true };
}
function afterExpel(m, now) {
    const g = m.game;
    return g.winner ? finish(m, now) : startNight(m, now);
}
function finish(m, now) {
    const g = m.game;
    g.winners = g.winner === 'citizens' ? [...g.seats] : hostsNow(g);
    m.status = 'results';
    m.phase = 'results';
    m.deadline = now + RESULTS_MS;
    if (recorder && countsForRewards(m)) {
        try {
            recorder({ at: now, bots: g.seats.some(isTableBot), players: withoutBots(g.seats.map(s => ({ userId: s, nickname: g.names[s], won: g.winners.includes(s) }))), winners: g.winners });
        }
        catch { /* the board is not worth a game */ }
    }
    if (m.settings.ai && aiAvailable())
        requestStory(m);
    return { changed: true };
}
// ── Bots (the host seats them in the lobby; they play from the same public facts a player has) ──
export function addBot(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m)
        return no(E.noRoom);
    const r = addBotSeat(m, 'lobby', 'one', byUserId, b => ({ ...b, left: false }), rng);
    return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId, byUserId, botId) {
    const m = matches.get(matchId);
    return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no(E.noBot);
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
function botsAct(m, now) {
    const g = m.game;
    if (!g)
        return false;
    const bots = aliveIds(g).filter(id => m.players.some(p => p.userId === id && p.bot && !p.left));
    if (bots.length === 0)
        return false;
    const key = `${m.phase}:${g.n}:${g.round}`;
    if (g.botKey !== key) {
        g.botKey = key;
        g.botAt = new Map();
        g.botDone = new Set();
    }
    let did = false;
    for (const id of bots) {
        if (m.phase === 'night') {
            // The exorcist bot protects a random other player, always inside his window.
            if (id !== g.exorcistId || g.protect)
                continue;
            if (!botWhen(g, `prot:${id}`, now, 300, Math.max(400, exWindowMs(m) * 0.7)))
                continue;
            const t = autoProtect(id, aliveIds(g), rng);
            if (t) {
                g.protect = t;
                did = true;
            }
        }
        else if (m.phase === 'day') {
            const dayMs = m.settings.day * 1000;
            for (const i of [0, 1]) {
                // 0–2 short lines, each only sometimes; never anything about who is possessed.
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
        else if (m.phase === 'reveal' || m.phase === 'expel') {
            const lo = (m.phase === 'reveal' ? timing.hold : timing.expelHold) + 300;
            if (!g.cont.has(id) && botWhen(g, `cont:${id}`, now, lo, lo + 2500)) {
                g.cont.add(id);
                did = true;
            }
        }
        else if (m.phase === 'vote') {
            const votes = g.round === 'main' ? g.votes : g.votes2;
            if (votes[id] || !botWhen(g, `vote:${id}`, now, 800, Math.max(1200, Math.min(6000, timing.vote * 0.4))))
                continue;
            const pool = (g.round === 'main' ? aliveIds(g) : g.candidates).filter(s => s !== id);
            if (pool.length === 0)
                continue;
            votes[id] = pool[Math.floor(rng() * pool.length)];
            did = true;
        }
    }
    return did;
}
// ── The story (optional, and never waited for) ──────────────────────────────────
function storyInput(m) {
    const g = m.game;
    const n = (id) => g.names[id] ?? '?';
    const hostNights = (id) => g.demons.flatMap(d => d.trail.map((h, k) => (h === id ? k : -1)).filter(k => k >= 0));
    return {
        players: g.seats.map(s => {
            const o = g.out.find(x => x.id === s);
            return { name: n(s), role: g.roles[s] === 'exorcist' ? 'ეგზორცისტი' : 'მოქალაქე', expelledOnDay: o?.day ?? null, wasPossessedWhenExpelled: o ? o.possessed : null, possessedAtNights: hostNights(s) };
        }),
        nights: g.nights.map(x => ({ ღამე: x.n, ეგზორცისტმა_დაიცვა: x.protectedId ? n(x.protectedId) : null })),
        days: g.days.map(d => ({ დღე: d.day, ხმები: Object.entries(d.votes).map(([from, to]) => `${n(from)} → ${n(to)}`), გააძევეს: d.expelled ? n(d.expelled) : null, იყო_შეპყრობილი: d.possessed })),
        demonTrails: g.demons.map(d => d.trail.map(n)),
        winner: g.winner === 'citizens' ? 'ხალხმა გაიმარჯვა' : 'აზაზელმა გაიმარჯვა',
        winners: g.winners.map(n),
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
const inGame = (m, id) => seated(m, id) && isAlive(m.game, id);
/** The exorcist's choice (an alive player other than himself), accepted during the first part of the night and changeable until it ends. */
export function act(matchId, userId, raw, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'night' || !m.game || !inGame(m, userId))
        return no(E.notNow);
    const g = m.game;
    if (g.exorcistId !== userId)
        return no(E.notExorcist);
    if (now - g.nightAt > exWindowMs(m))
        return no(E.tooLate);
    const t = cleanProtect(userId, aliveIds(g), raw && typeof raw === 'object' ? raw.target : raw);
    if (!t)
        return no(E.badAction);
    g.protect = t;
    return { ok: true, match: m };
}
/** "I am ready to vote" (day: when everybody who is here is, a 3-second notice and the vote opens); "continue" on the vote reveal and the expulsion. */
export function ready(matchId, userId, on = true) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || !m.game || !inGame(m, userId))
        return no(E.notNow);
    const set = m.phase === 'day' ? m.game.ready : m.phase === 'reveal' || m.phase === 'expel' ? m.game.cont : null;
    if (!set)
        return no(E.notNow);
    if (on)
        set.add(userId);
    else
        set.delete(userId);
    return { ok: true, match: m };
}
/** A secret vote for one other alive player (in a runoff: one of the tied); it can be changed until the vote closes. */
export function vote(matchId, userId, target) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'vote' || !m.game || !inGame(m, userId))
        return no(E.notNow);
    const g = m.game;
    if (typeof target !== 'string' || target === userId || !isAlive(g, target) || (g.round === 'runoff' && !g.candidates.includes(target)))
        return no(E.badVote);
    (g.round === 'main' ? g.votes : g.votes2)[userId] = target;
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
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
    m.status = 'lobby';
    m.phase = 'deal';
    m.game = null;
    m.story = 'off';
    m.storyText = null;
    return { ok: true, match: m };
}
/** "ახალი რიტუალი": same room and settings, a new game at once (two Azazels fall back to one when the table is too small now). */
export function again(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no(E.noAgain);
    const r = rematch(matchId, byUserId);
    if (!r.ok)
        return r;
    if (settingsIssue(m.settings, humans(m).length))
        m.settings = { ...m.settings, azazels: 1 };
    return startMatch(matchId, byUserId, now);
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
// ── The table chat: the living and the ghost channel ────────────────────────────
/**
 * While a game is going on there are TWO channels. The living talk to everybody (lobby, day, vote, reveal, expulsion, results);
 * the deal and the night are silent for the living: it is the atmosphere and it keeps secrets (a possessed player cannot signal,
 * nobody can coordinate during the move of the demon). The ghosts — the expelled and the watchers — have a channel of their own
 * that the living never see (and may write in at night too: nothing they say can reach the living). Outside a game
 * (lobby, results) everybody sees everything.
 */
export function isGhost(m, userId) {
    if (m.status !== 'play' || !m.game)
        return false;
    if (m.players.some(p => p.userId === userId))
        return m.game.seats.includes(userId) && !isAlive(m.game, userId);
    return m.spectators.some(s => s.userId === userId);
}
/** The living cannot write in the deal and the night. */
export const chatClosed = (m, userId) => m.status === 'play' && (m.phase === 'deal' || m.phase === 'night') && !isGhost(m, userId);
/** Writes a line (a ghost's is marked `watcher: true` and goes to the ghosts only), or why not: 'night', 'slow', 'muted', 'hidden'; null = not at this table. */
export function say(m, userId, text, now = Date.now()) {
    if (chatClosed(m, userId))
        return 'night';
    const ghost = isGhost(m, userId);
    const r = chatSay(m, userId, text, now);
    if (r === null || typeof r === 'string')
        return r;
    if (ghost)
        r.watcher = true;
    return { line: r, ghost };
}
/** Who sees a line: everybody, or (a ghost's) the ghosts only. */
export function audience(m, ghost) {
    const all = [...m.players, ...m.spectators];
    return ghost ? all.filter(s => isGhost(m, s.userId)) : all;
}
/** What a viewer is given when he sits down or comes back: the ghost channel only if he is a ghost. */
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
    const alive = !!g && me && isAlive(g, viewerUserId);
    const exOpen = !!g && me && m.phase === 'night' && g.exorcistId === viewerUserId && alive && now - g.nightAt <= exWindowMs(m);
    const reveal = g && m.status === 'play' && m.phase === 'reveal'
        ? (() => {
            const votes = g.round === 'main' ? g.votes : g.votes2;
            const r = resolveRound(votes);
            return { round: g.round, votes: Object.entries(votes).map(([from, to]) => ({ from, to })), counts: r.counts, tied: g.round === 'main' ? r.tied : [], candidates: g.round === 'runoff' ? [...g.candidates] : [] };
        })() : null;
    const over = !!g?.winner;
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings }, phase: m.phase,
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
        voteIn: g && m.phase === 'day' && g.readyAt !== null ? Math.max(0, g.readyAt + timing.grace - now) : null,
        n: g && m.status !== 'lobby' ? g.n : 0, exWindow: exWindowMs(m),
        roles: g ? { azazel: g.demons.length, exorcist: g.exorcistId ? 1 : 0, citizen: g.seats.length - g.demons.length - (g.exorcistId ? 1 : 0) } : effectiveCounts(m),
        settingsIssue: m.status === 'lobby' ? (settingsIssue(m.settings, humans(m).length) ? E.twoAzazels(TWO_AZAZEL_MIN) : null) : null,
        aiAvailable: aiAvailable(),
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => {
            const o = g?.out.find(x => x.id === p.userId) ?? null;
            return {
                userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p),
                voted: m.phase === 'vote' && !!g && !!(g.round === 'main' ? g.votes : g.votes2)[p.userId],
                ready: !!g && ((m.phase === 'day' && g.ready.has(p.userId)) || ((m.phase === 'reveal' || m.phase === 'expel') && g.cont.has(p.userId))),
                alive: !g || m.status === 'lobby' ? true : !o, out: o ? { day: o.day, possessed: o.possessed } : null,
            };
        }),
        me: {
            playing: me, alive,
            role: me && g ? g.roles[viewerUserId] ?? null : null,
            possessed: alive && g ? g.log[viewerUserId]?.at(-1)?.possessed ?? false : null,
            log: me && g ? (g.log[viewerUserId] ?? []).map(x => ({ ...x })) : [],
            act: g && me && g.exorcistId === viewerUserId && alive && m.phase === 'night' ? { open: exOpen, target: g.protect } : null,
            vote: alive && m.phase === 'vote' && g ? (g.round === 'main' ? g.votes : g.votes2)[viewerUserId] ?? null : null,
            ready: alive && !!g && (m.phase === 'day' ? g.ready.has(viewerUserId) : (m.phase === 'reveal' || m.phase === 'expel') ? g.cont.has(viewerUserId) : false),
        },
        reveal,
        candidates: g && m.phase === 'vote' && g.round === 'runoff' ? [...g.candidates] : [],
        expel: g && m.phase === 'expel' && g.expel ? { id: g.expel.id, possessed: g.expel.possessed, over, winner: over ? g.winner : null } : null,
        final: m.status === 'results' && g && g.winner ? {
            winner: g.winner, winners: g.winners, roles: g.roles,
            demons: g.demons.map(d => ({ trail: [...d.trail], destroyedDay: d.alive ? null : g.out.find(o => o.id === d.host)?.day ?? null })),
            nights: g.nights.map(x => ({ ...x })), days: g.days, out: g.out.map(x => ({ ...x })),
            story: { state: m.story, text: m.storyText },
        } : null,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
    };
}
export const oneVoiceRoom = (matchId) => `one_${matchId}`;
const baseVoiceRights = voiceRights('one', id => matches.get(id) ?? null);
/**
 * Who may be HEARD in the room `one_<id>`: the people at the table, but not the expelled while the game is on (they are ghosts:
 * they listen, they never talk to the living) and never a watcher. And NOBODY while the game is on and it is not the day: the deal,
 * the night, the vote, its reveal and the expulsion are silent (voices are for the day's discussion, the lobby and the results).
 * A token (or a p2p join) made in a closed phase is listen-only, so the client re-joins when the day comes; the p2p relay asks again for
 * every packet (p2pVoice.ts), and every client also mutes what it hears while the phase is closed (client/src/components/one/OneRoom.tsx).
 */
export const voiceOpen = (m) => m.status !== 'play' || m.phase === 'day';
export const oneVoiceRights = (room, identity) => {
    const r = baseVoiceRights(room, identity);
    if (!r || !r.canPublish)
        return r;
    const m = matches.get(room.slice('one_'.length));
    return { canPublish: !(m && (isGhost(m, identity) || !voiceOpen(m))) };
};
export function _reset() { matches.clear(); playerMatch.clear(); }
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=oneService.js.map