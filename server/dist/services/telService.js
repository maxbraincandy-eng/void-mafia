/**
 * გატეხილი ტელეფონი — the rooms, the chains, the steps and the laughs.
 *
 * Everybody starts a chain by writing a phrase. Then every chain is passed on, one player at a time: the next sees only
 * what was just made and has to draw it, the one after sees only that drawing and has to say in words what it is, and so
 * on — a drawing, a sentence, a drawing… Nobody sees a chain's start. At the end every chain is shown from its first
 * phrase to its last, one entry at a time, and everybody laughs (a tap) at the entries that made them laugh; the laughs
 * a player's entries got are their points.
 *
 * Four to twelve play; anybody else may watch (the screen and the voice). The host chooses how many steps a chain goes
 * through (never more than there are players, so that nobody gets a chain twice) and how long to draw. Nothing is played
 * in real time: a room is a state with a deadline, and the loop only looks at the deadlines.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts).
 */
import { randomBytes } from 'crypto';
import { cleanStrokes } from './galService.js';
import { STARTERS } from './telPrompts.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS };
export const ENGINE = 1;
export const MAX_PLAYERS = 12;
export const MIN_PLAYERS = 4;
export const STEP_CHOICES = [4, 6, 8];
export const TIME_CHOICES = [45, 60, 90];
export const DEFAULT_STEPS = 6;
export const DEFAULT_TIME = 60;
export const WRITE_SECS = 40;
export const COUNT_SECS = 3;
/** In the reveal: how long each kind of entry is on the screen, and how long a finished chain is left for laughing. */
export const SHOW_TEXT_SECS = 4;
export const SHOW_DRAW_SECS = 6;
export const END_CHAIN_SECS = 6;
const GRACE_MS = 2500;
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const MAX_TEXT = 90;
export const EMOTES = ['😂', '🔥', '👏', '😱', '🎨', '👑', '🤯', '💩'];
export const EMOTE_GAP_MS = 1200;
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
const matches = new Map();
const playerMatch = new Map();
const code6 = () => {
    for (;;) {
        const c = Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
        if (![...matches.values()].some(m => m.code === c))
            return c;
    }
};
const humans = (m) => m.players.filter(p => !p.left);
const pickSteps = (v) => (typeof v === 'number' && STEP_CHOICES.includes(v) ? v : DEFAULT_STEPS);
const pickTime = (v) => (typeof v === 'number' && TIME_CHOICES.includes(v) ? v : DEFAULT_TIME);
const seatOf = (userId, socketId, nickname, who) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), score: 0, left: false });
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
export function createMatch(hostId, socketId, nickname, opts = {}, who, now = Date.now()) {
    const id = randomBytes(8).toString('hex');
    const m = {
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, steps: pickSteps(opts.steps), drawSecs: pickTime(opts.time),
        order: [], totalSteps: 0, step: 0, phase: 'count', deadline: 0, chains: [], pending: new Map(), ri: 0, ei: 0, laughs: new Map(), winnerIds: [],
        createdAt: now, emoteAt: new Map(), idleSince: null, players: [], spectators: [], kicked: new Set(), ...bornPrivate('tel', hostId), nudgedAt: new Map(),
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
    if (!m || !hasSomeoneIn(humans(m)))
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
    if (humans(m).length === 0 && m.spectators.length === 0) {
        closeMatch(m);
        return null;
    }
    return m;
}
/** A player walks out: in a match their place in the chains is filled by the room (a "…" or an empty sheet) and the match goes on. */
function removePlayer(m, userId) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(x => x.userId === userId);
    if (!p)
        return m;
    if (m.status === 'play') {
        p.connected = false;
        p.left = true;
    }
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (humans(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(humans(m)) ?? m.hostId;
    if (m.status === 'play') {
        if (humans(m).length < 2)
            finishMatch(m);
        else
            checkEarly(m, Date.now());
    }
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
            if (!humans(m).some(h => h.connected))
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
        if (humans(m).some(h => h.connected)) {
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
    playerCount: humans(m).length, maxPlayers: m.maxPlayers, status: m.status, steps: m.steps,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
const no = (error) => ({ ok: false, error });
export function setOptions(matchId, byUserId, o) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    if (o.steps !== undefined) {
        if (typeof o.steps !== 'number' || !STEP_CHOICES.includes(o.steps))
            return no('ასეთი ნაბიჯების რაოდენობა არ არის.');
        m.steps = o.steps;
    }
    if (o.time !== undefined) {
        if (typeof o.time !== 'number' || !TIME_CHOICES.includes(o.time))
            return no('ასეთი დრო არ არის.');
        m.drawSecs = o.time;
    }
    return { ok: true, match: m };
}
export function startBlock(m) {
    if (humans(m).length < MIN_PLAYERS)
        return `მინიმუმ ${MIN_PLAYERS} მოთამაშე უნდა იყოს — მოიწვიე მეგობრები.`;
    if (humans(m).filter(p => p.connected).length < MIN_PLAYERS)
        return 'ყველა მოთამაშე ხაზზე არ არის.';
    return null;
}
// ── The match ───────────────────────────────────────────────────────────────────
export function startMatch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('თამაშს მხოლოდ ჰოსტი იწყებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    for (const p of m.players) {
        p.score = 0;
        p.left = false;
    }
    m.order = m.players.map(p => p.userId);
    m.totalSteps = Math.min(m.steps, m.order.length);
    m.chains = m.players.map(p => ({ owner: p.userId, ownerName: p.nickname, entries: [] }));
    m.status = 'play';
    m.step = 0;
    m.pending = new Map();
    m.ri = 0;
    m.ei = 0;
    m.laughs = new Map();
    m.winnerIds = [];
    beginStep(m, 1, now, true);
    return { ok: true, match: m };
}
/** What kind of thing is made at a step: a phrase first, then a drawing, a sentence, a drawing… */
export const kindOf = (step) => (step % 2 === 1 ? 'text' : 'draw');
const secsOf = (m, step) => (kindOf(step) === 'draw' ? m.drawSecs : WRITE_SECS + (step === 1 ? 5 : 0));
function beginStep(m, step, now, count = false) {
    m.step = step;
    m.pending = new Map();
    m.phase = count ? 'count' : 'act';
    m.deadline = now + (count ? COUNT_SECS * 1000 : secsOf(m, step) * 1000);
}
/** The chain a player works on at a step: they start the one they are named after and pass them on round the table. */
export function chainIndexOf(m, userId, step) {
    const i = m.order.indexOf(userId);
    return i < 0 ? -1 : (i + step - 1) % m.order.length;
}
/** What a player has been given to work on right now: null if nothing (a watcher, step one). */
export function taskOf(m, userId) {
    if (m.status !== 'play' || m.phase === 'reveal')
        return null;
    const ci = chainIndexOf(m, userId, m.step);
    if (ci < 0)
        return null;
    const prev = m.chains[ci].entries[m.step - 2];
    return { kind: kindOf(m.step), text: prev?.kind === 'text' ? prev.text : '', strokes: prev?.kind === 'draw' ? prev.strokes : [], chain: ci };
}
/** The clean text of a phrase: one line, bounded, no control characters. */
export function cleanText(raw) {
    if (typeof raw !== 'string')
        return '';
    return raw.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TEXT);
}
/** A phone's work for this step: a phrase or a drawing, as the step wants. A second one replaces the first until the time is out. */
export function submit(matchId, userId, body, now = Date.now()) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId && !x.left);
    if (!m || !p || m.status !== 'play')
        return no('ახლა ვერ გააგზავნი.');
    if (m.phase !== 'act' || now > m.deadline + GRACE_MS)
        return no('დრო გავიდა.');
    if (kindOf(m.step) === 'text') {
        const t = cleanText(body.text);
        m.pending.set(userId, { text: t });
    }
    else {
        const s = cleanStrokes(body.strokes);
        if (!s)
            return no('ნახატი არასწორია.');
        m.pending.set(userId, { strokes: s });
    }
    checkEarly(m, now);
    return { ok: true, match: m };
}
function checkEarly(m, now) {
    if (m.status === 'play' && m.phase === 'act' && humans(m).every(p => m.pending.has(p.userId)))
        m.deadline = Math.min(m.deadline, now);
}
/** What a place in a chain gets when its player did not hand anything in (or has gone). */
function filler(kind, step, prevText) {
    if (kind === 'draw')
        return { text: '', strokes: [] };
    return { text: step === 1 ? STARTERS[Math.floor(Math.random() * STARTERS.length)] : prevText ? '🙈 …' : '🙈 …', strokes: [] };
}
function closeStep(m) {
    const n = m.order.length;
    const kind = kindOf(m.step);
    for (let i = 0; i < n; i++) {
        const uid = m.order[i];
        const who = m.players.find(p => p.userId === uid);
        const ci = (i + m.step - 1) % n;
        const given = m.pending.get(uid);
        const prev = m.chains[ci].entries[m.step - 2];
        let text = given?.text ?? '', strokes = given?.strokes ?? [];
        if (kind === 'text' && !text)
            ({ text } = filler('text', m.step, prev?.text ?? ''));
        if (kind === 'draw' && !given)
            ({ strokes } = filler('draw', m.step, ''));
        m.chains[ci].entries.push({ userId: uid, nickname: who?.nickname ?? '?', kind, text: kind === 'text' ? text : '', strokes: kind === 'draw' ? strokes : [] });
    }
}
/** Move the room on by the clock. Null when nothing happened. */
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    const graced = m.phase === 'act' ? m.deadline + (humans(m).every(p => m.pending.has(p.userId) || !p.connected) ? 0 : GRACE_MS) : m.deadline;
    if (now < graced)
        return null;
    if (m.phase === 'count') {
        beginStep(m, 1, now);
        return { changed: true, chains: false };
    }
    if (m.phase === 'act') {
        closeStep(m);
        if (m.step < m.totalSteps) {
            beginStep(m, m.step + 1, now);
            return { changed: true, chains: false };
        }
        m.phase = 'reveal';
        m.ri = 0;
        m.ei = 1;
        m.deadline = now + showSecs(m) * 1000;
        return { changed: true, chains: true };
    }
    return stepReveal(m, now);
}
/** How long what is on the screen stays there. */
function showSecs(m) {
    const c = m.chains[m.ri];
    const e = c?.entries[m.ei - 1];
    if (!e)
        return END_CHAIN_SECS; // past the last entry: time to laugh
    return e.kind === 'draw' ? SHOW_DRAW_SECS : SHOW_TEXT_SECS;
}
/** The reveal goes one entry on; past the last of a chain it waits a little, then the next chain begins; after the last, the end. */
function stepReveal(m, now) {
    const c = m.chains[m.ri];
    if (m.ei <= c.entries.length)
        m.ei += 1; // one more entry; past the last, the time to laugh
    else if (m.ri + 1 < m.chains.length) {
        m.ri += 1;
        m.ei = 1;
    } // the next chain, its first entry at once
    else {
        finishMatch(m);
        return { changed: true, chains: true };
    }
    m.deadline = now + showSecs(m) * 1000;
    return { changed: true, chains: false };
}
/** The host moves the reveal on (a chain they have laughed enough at), or to the next chain. */
export function hostNext(matchId, byUserId, what, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId || m.status !== 'play' || m.phase !== 'reveal')
        return no('ახლა ვერ გადაახვევ.');
    if (what === 'chain') {
        // past the end of the chain, so that the next tick begins the next
        m.ei = m.chains[m.ri].entries.length + 1;
        m.deadline = now;
    }
    else
        m.deadline = now;
    return { ok: true, match: m };
}
/** A laugh at an entry of the chain being shown, once each, never at one's own; tapping again takes it back. */
export function laugh(matchId, userId, entry) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId && !x.left);
    if (!m || !p || m.status !== 'play' || m.phase !== 'reveal')
        return no('ახლა ვერ იცინი.');
    const e = typeof entry === 'number' ? Math.floor(entry) : -1;
    const c = m.chains[m.ri];
    if (!c || e < 0 || e >= c.entries.length || e >= m.ei)
        return no('ეს ჯერ არ ჩანს.');
    if (c.entries[e].userId === userId)
        return no('საკუთარ ნახატზე თავს ვერ გაიცინებ 😄');
    const key = `${m.ri}:${e}`;
    const set = m.laughs.get(key) ?? new Set();
    if (set.has(userId))
        set.delete(userId);
    else
        set.add(userId);
    m.laughs.set(key, set);
    rescore(m);
    return { ok: true, match: m };
}
function rescore(m) {
    const score = new Map();
    for (const [key, set] of m.laughs) {
        const [ci, ei] = key.split(':').map(Number);
        const uid = m.chains[ci]?.entries[ei]?.userId;
        if (uid)
            score.set(uid, (score.get(uid) ?? 0) + set.size);
    }
    for (const p of m.players)
        p.score = score.get(p.userId) ?? 0;
}
function finishMatch(m) {
    m.status = 'results';
    rescore(m);
    const best = Math.max(0, ...m.players.map(p => p.score));
    m.winnerIds = best > 0 ? m.players.filter(p => p.score === best).map(p => p.userId) : [];
    if (!recorder || m.chains.length === 0 || !countsForRewards(m))
        return;
    const totals = m.chains.map((c, ci) => ({ c, n: c.entries.reduce((s, _e, ei) => s + (m.laughs.get(`${ci}:${ei}`)?.size ?? 0), 0) }));
    const top = totals.sort((a, b) => b.n - a.n)[0];
    try {
        recorder({
            at: Date.now(), steps: m.totalSteps,
            players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, score: p.score, won: m.winnerIds.includes(p.userId) })),
            fame: top && top.n > 0 ? { ownerName: top.c.ownerName, laughs: top.n, entries: top.c.entries.map(e => ({ nickname: e.nickname, kind: e.kind, text: e.text, strokes: e.strokes })) } : null,
        });
    }
    catch { /* the board is not worth a match */ }
}
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no('ახალი მატჩი ვერ დაიწყება.');
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.connected && !p.left);
    if (humans(m).length === 0) {
        closeMatch(m);
        return no('ოთახი დაიხურა.');
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(humans(m));
    for (const p of m.players)
        p.score = 0;
    m.status = 'lobby';
    m.chains = [];
    m.order = [];
    m.step = 0;
    m.pending = new Map();
    m.laughs = new Map();
    m.winnerIds = [];
    m.ri = 0;
    m.ei = 0;
    return { ok: true, match: m };
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
export function stateFor(m, viewerUserId, now = Date.now()) {
    const t = m.status === 'play' ? taskOf(m, viewerUserId) : null;
    const total = m.phase === 'count' ? COUNT_SECS * 1000 : m.phase === 'act' ? secsOf(m, m.step) * 1000 : 0;
    const c = m.chains[m.ri];
    const laughs = m.status === 'play' && m.phase === 'reveal' && c ? c.entries.map((_e, ei) => m.laughs.get(`${m.ri}:${ei}`)?.size ?? 0) : [];
    const mine = m.status === 'play' && m.phase === 'reveal' && c ? c.entries.map((_e, ei) => (m.laughs.get(`${m.ri}:${ei}`)?.has(viewerUserId) ? ei : -1)).filter(x => x >= 0) : [];
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, steps: m.steps, drawSecs: m.drawSecs,
        totalSteps: m.totalSteps || Math.min(m.steps, m.players.length), step: m.step, phase: m.phase, kind: kindOf(m.step || 1),
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0, total,
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
            userId: p.userId, nickname: p.nickname, score: p.score, connected: p.connected, left: p.left, ...lookOf(p),
            done: m.status === 'play' && m.phase === 'act' && m.pending.has(p.userId),
        })),
        spectators: publicWatchers(m),
        task: t ? { kind: t.kind, text: t.text, strokes: t.strokes } : null,
        ri: m.ri, ei: m.ei, chainCount: m.chains.length, laughs, myLaughs: mine,
        winnerIds: m.winnerIds, startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'lobby' ? Math.max(0, m.maxPlayers - m.players.length) : 0,
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
    };
}
export function chainsOf(m) {
    if (m.status === 'lobby' || (m.status === 'play' && m.phase !== 'reveal'))
        return null;
    return {
        id: m.id, final: m.status === 'results',
        chains: m.chains.map((c, ci) => ({ owner: c.owner, ownerName: c.ownerName, entries: c.entries.map((e, ei) => ({ ...e, laughs: m.laughs.get(`${ci}:${ei}`)?.size ?? 0 })) })),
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
export const telVoiceRoom = (matchId) => `tel_${matchId}`;
export const telVoiceRights = voiceRights('tel', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=telService.js.map