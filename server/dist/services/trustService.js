/**
 * ნდობა თუ ღალატი — the rooms, the rounds and the results.
 *
 * The rules are in trustCore.ts. This file is the table: who is in it, what phase it is in, and the clock that moves it
 * on. Two to twelve people sit; every round they are paired off, talk (the room's voice), and choose in secret. Nobody
 * sees another's choice before both have been opened. Watchers see the same and cannot choose.
 */
import { randomBytes } from 'crypto';
import { PERSONAS, botChoice, ENGINE, DEFAULT_SETTINGS, cleanSettings, potOf, schedule, settle, emptyTally, trustRate, ranking, } from './trustCore.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
import { addBotSeat, removeBotSeat, peopleIn, botDue, isTableBot } from './tableBots.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 2;
export const INTRO_MS = 5000;
/** After the talk, a last moment to choose (the round goes on at once when everybody has). */
export const CHOOSE_MS = 10000;
export const REVEAL_MS = 6500;
/** Once everybody has chosen: this long to change a mind before the envelopes open. */
export const LOCK_MS = 3000;
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
export const EMOTES = ['😂', '🔥', '🤝', '🗡', '😇', '😈', '💔', '🤡'];
export const EMOTE_GAP_MS = 1200;
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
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
/** Everybody seated and not gone (bots too). */
const humans = (m) => m.players.filter(p => !p.left);
/** The people: a table with none is over, whatever bots are in it. */
const real = (m) => peopleIn(m);
const nameOf = (m, id) => m.players.find(p => p.userId === id)?.nickname ?? '?';
function seatOf(userId, socketId, nickname, who) {
    return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), left: false };
}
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
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: { ...DEFAULT_SETTINGS },
        seats: [], plan: [], round: 0, phase: 'intro', deadline: 0, choices: new Map(), tallies: {}, history: [], final: null,
        createdAt: now, emoteAt: new Map(), idleSince: null, botAt: new Map(),
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('trust', hostId), nudgedAt: new Map(),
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
/**
 * A player walks out, or is taken out. In the lobby the seat goes. In a match their team stays as it is (no more bids;
 * what is short is handed out at the end), and it is still placed.
 */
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
    if (!target)
        return null;
    const wasPlayer = m.players.some(p => p.userId === targetUserId);
    return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    return m && handOver(m, byUserId, targetUserId) ? m : null;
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
        if (m.status === 'play') {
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
    if (humans(m).length < MIN_PLAYERS)
        return `მინიმუმ ${MIN_PLAYERS} მოთამაშე უნდა იყოს — მოიწვიე მეგობარი.`;
    if (humans(m).filter(p => p.connected).length < MIN_PLAYERS)
        return 'ყველა მოთამაშე ხაზზე არ არის.';
    return null;
}
export function addBot(matchId, byUserId, rnd = rng) {
    const m = matches.get(matchId);
    if (!m)
        return no('ოთახი ვერ ვიპოვე.');
    const r = addBotSeat(m, 'lobby', 'trust', byUserId, b => ({ ...b, left: false, persona: PERSONAS[m.players.filter(p => p.bot).length % PERSONAS.length] }), rnd);
    return typeof r === 'string' ? no(r) : { ok: true, match: m };
}
export function removeBot(matchId, byUserId, botId) {
    const m = matches.get(matchId);
    return m && removeBotSeat(m, 'lobby', byUserId, botId) ? { ok: true, match: m } : no('ბოტი ვერ ვიპოვე.');
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    m.settings = cleanSettings(input, m.settings);
    return { ok: true, match: m };
}
export function startMatch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('ახლა ვერ დაიწყებ — მხოლოდ ჰოსტი იწყებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    for (const p of m.players)
        p.left = false;
    m.seats = humans(m).map(p => p.userId);
    m.plan = schedule(shuffle([...m.seats]), m.settings.rounds);
    m.tallies = Object.fromEntries(m.seats.map(id => [id, emptyTally()]));
    m.history = [];
    m.final = null;
    m.choices = new Map();
    m.round = 0;
    m.botAt = new Map();
    m.status = 'play';
    m.phase = 'intro';
    m.deadline = now + INTRO_MS;
    return { ok: true, match: m };
}
const inRound = (m) => (m.plan[m.round - 1]?.pairs ?? []).flat();
const present = (m, id) => m.players.some(p => p.userId === id && !p.left && p.connected);
/** Everybody who has a choice to make this round has made it (one who has gone, or is offline, is not waited for). */
const allChosen = (m) => inRound(m).every(id => m.choices.has(id) || !present(m, id));
/** Bots choose after a human-like pause, during the talk or the last moment. They never see this round's other choices. */
function botsAct(m, now) {
    let did = false;
    for (const p of m.players) {
        if (!p.bot || p.left || !inRound(m).includes(p.userId) || m.choices.has(p.userId))
            continue;
        if (!botDue(m.botAt, p.userId, now, rng))
            continue;
        const prev = m.history[m.history.length - 1]?.pairs.find(x => x.a === p.userId || x.b === p.userId);
        const lastTheirs = prev ? (prev.a === p.userId ? prev.cb : prev.ca) : null;
        m.choices.set(p.userId, botChoice(p.persona ?? 'tit', m.round, m.plan.length, lastTheirs, rng));
        did = true;
    }
    return did;
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    if ((m.phase === 'talk' || m.phase === 'choose') && botsAct(m, now)) {
        advance(m, now);
        return { changed: true };
    }
    switch (m.phase) {
        case 'intro':
            if (now < m.deadline)
                return null;
            return nextRound(m, now);
        case 'talk':
            // everybody has chosen: a last few seconds (a mind can still change), then the envelopes open
            if (allChosen(m)) {
                m.phase = 'choose';
                m.deadline = Math.min(m.deadline, now + LOCK_MS);
                return { changed: true };
            }
            if (now < m.deadline)
                return null;
            m.phase = 'choose';
            m.deadline = now + CHOOSE_MS;
            return { changed: true };
        case 'choose':
            if (now >= m.deadline)
                return reveal(m, now);
            if (allChosen(m) && m.deadline > now + LOCK_MS) {
                m.deadline = now + LOCK_MS;
                return { changed: true };
            }
            return null;
        case 'reveal':
            if (now < m.deadline)
                return null;
            if (m.round >= m.plan.length)
                return finish(m, now);
            return nextRound(m, now);
        default:
            return null;
    }
}
function nextRound(m, now) {
    m.round += 1;
    m.choices = new Map();
    m.botAt = new Map();
    m.phase = 'talk';
    m.deadline = now + m.settings.talk * 1000;
    return { changed: true };
}
/** The envelopes of every pair, opened together. Whoever did not choose trusts (splits). */
function reveal(m, now) {
    const plan = m.plan[m.round - 1];
    const pot = potOf(m.round, m.plan.length);
    const pairs = plan.pairs.map(([a, b]) => {
        const ca = m.choices.get(a) ?? 'split', cb = m.choices.get(b) ?? 'split';
        const [pa, pb] = settle(m.tallies[a], m.tallies[b], ca, cb, pot);
        return { a, b, ca, cb, pa, pb };
    });
    if (plan.rest)
        m.tallies[plan.rest].rests++;
    m.history.push({ round: m.round, pot, rest: plan.rest, pairs });
    m.phase = 'reveal';
    m.deadline = now + REVEAL_MS;
    return { changed: true };
}
function finish(m, now) {
    m.status = 'results';
    m.phase = 'results';
    m.final = ranking(m.tallies);
    if (recorder && countsForRewards(m)) {
        try {
            recorder(recordOf(m, now));
        }
        catch { /* the board is not worth a match */ }
    }
    return { changed: true };
}
function recordOf(m, now) {
    const fin = m.final;
    return {
        at: now,
        players: fin.filter(f => !isTableBot(f.id)).map(f => {
            const t = m.tallies[f.id];
            return { userId: f.id, nickname: nameOf(m, f.id), won: f.place === 1, place: f.place, points: t.points, splits: t.splits, steals: t.steals };
        }),
        winners: fin.filter(f => f.place === 1).map(f => nameOf(m, f.id)),
        bots: m.players.some(p => p.bot),
        rows: fin.map(f => ({ name: nameOf(m, f.id), place: f.place, points: m.tallies[f.id].points, trust: trustRate(m.tallies[f.id]) })),
    };
}
// ── The choice ──────────────────────────────────────────────────────────────────
/** A player's secret choice for this round. It can be changed until the round is opened. */
export function choose(matchId, userId, c) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || (m.phase !== 'talk' && m.phase !== 'choose'))
        return no('ახლა ვერ აირჩევ.');
    if (!m.players.some(p => p.userId === userId && !p.left))
        return no('ახლა ვერ აირჩევ.');
    if (!inRound(m).includes(userId))
        return no('ამ რაუნდში ისვენებ.');
    if (c !== 'split' && c !== 'steal')
        return no('ან 🤝, ან 🗡.');
    m.choices.set(userId, c);
    return { ok: true, match: m };
}
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no('ახალი თამაში ვერ დაიწყება.');
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.bot || (p.connected && !p.left));
    if (real(m).length === 0) {
        closeMatch(m);
        return no('ოთახი დაიხურა.');
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(real(m));
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
    m.status = 'lobby';
    m.seats = [];
    m.plan = [];
    m.round = 0;
    m.phase = 'intro';
    m.choices = new Map();
    m.tallies = {};
    m.history = [];
    m.final = null;
    return { ok: true, match: m };
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
export function stateFor(m, viewerUserId, now = Date.now()) {
    const plan = m.status === 'play' && m.round > 0 ? m.plan[m.round - 1] : undefined;
    const pair = plan?.pairs.find(p => p.includes(viewerUserId));
    const partner = pair ? (pair[0] === viewerUserId ? pair[1] : pair[0]) : null;
    const ended = m.status === 'results';
    const showTrust = m.settings.reputation || ended;
    const row = (id) => {
        const t = m.tallies[id] ?? emptyTally();
        return {
            id, name: nameOf(m, id), points: t.points, trust: showTrust ? trustRate(t) : null,
            betrayals: ended ? t.betrayals : 0, betrayed: ended ? t.betrayed : 0, splits: ended ? t.splits : 0, steals: ended ? t.steals : 0,
            left: !m.players.some(p => p.userId === id && !p.left),
        };
    };
    const lastH = m.phase === 'reveal' || ended ? m.history[m.history.length - 1] : undefined;
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, settings: { ...m.settings }, phase: m.phase,
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
        round: m.round, rounds: m.plan.length || m.settings.rounds, pot: m.round ? potOf(m.round, m.plan.length) : potOf(1, m.settings.rounds),
        pairs: (plan?.pairs ?? []).map(([a, b]) => ({ a, aName: nameOf(m, a), b, bName: nameOf(m, b), aDone: m.choices.has(a), bDone: m.choices.has(b) })),
        rest: plan?.rest ?? null, restName: plan?.rest ? nameOf(m, plan.rest) : null,
        last: lastH ? { round: lastH.round, pot: lastH.pot, pairs: lastH.pairs.map(p => ({ ...p, aName: nameOf(m, p.a), bName: nameOf(m, p.b) })) } : null,
        table: m.seats.map(row).sort((x, y) => y.points - x.points),
        me: {
            playing: m.seats.includes(viewerUserId) && m.players.some(p => p.userId === viewerUserId && !p.left),
            partner, partnerName: partner ? nameOf(m, partner) : null,
            choice: m.choices.get(viewerUserId) ?? null, partnerDone: !!partner && m.choices.has(partner),
            resting: !!plan && plan.rest === viewerUserId,
        },
        final: ended && m.final ? { places: m.final.map(f => ({ ...row(f.id), place: f.place })), winners: m.final.filter(f => f.place === 1).map(f => f.id) } : null,
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({ userId: p.userId, nickname: p.nickname, bot: !!p.bot, connected: p.connected, left: p.left, ...lookOf(p) })),
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
    };
}
export function emote(matchId, userId, e, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || !m.players.some(p => p.userId === userId && !p.left))
        return null;
    if (typeof e !== 'string' || !EMOTES.includes(e))
        return null;
    if (now - (m.emoteAt.get(userId) ?? 0) < EMOTE_GAP_MS)
        return null;
    m.emoteAt.set(userId, now);
    return { u: userId, e };
}
export const trustVoiceRoom = (matchId) => `trust_${matchId}`;
export const trustVoiceRights = voiceRights('trust', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=trustService.js.map