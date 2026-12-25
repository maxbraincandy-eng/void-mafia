/**
 * გალერეა — the rooms, the rounds, the drawings and the votes.
 *
 * Everybody in the room is given the same thing to draw and the same time to draw it; then the drawings are shown
 * without names and everybody votes for the ones they like best (never their own); then the names are shown, with
 * who got what. After the last round the points decide. A round may come with a twist — one line only, drawing
 * blind, one colour, half the time — if the host has switched twists on.
 *
 * Three to sixteen sit in a room and play; anybody else may watch (the screen and the voice, never a vote). The host
 * chooses the number of rounds, the time to draw and whether there are twists. Nothing is played in real time: a
 * room is a state with a deadline, and the loop only looks at the deadlines. A drawing is a list of strokes (small
 * whole numbers) sent once, when the player is done or when the time is up; nothing else a phone says is believed.
 *
 * The table itself — watchers, removal, hand-over, wake-up, voice — is the shared kit's (tableKit.ts). Rooms are held
 * in memory, like the other table games: a restart ends the match in progress.
 */
import { randomBytes } from 'crypto';
import { PROMPTS, TWISTS } from './galPrompts.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS };
/** Bumped whenever a rule or a number changes: a phone and a server that disagree on it must not play together. */
export const ENGINE = 1;
export const MAX_PLAYERS = 16;
export const MIN_PLAYERS = 3;
export const ROUND_CHOICES = [3, 5, 8];
export const TIME_CHOICES = [30, 45, 60, 90];
export const DEFAULT_ROUNDS = 5;
export const DEFAULT_TIME = 45;
export const VOTE_SECS = 30;
export const REVEAL_SECS = 12;
export const COUNT_SECS = 4;
/** A vote: each person may give this many, to different drawings. */
export const VOTES_EACH = 3;
export const WINNER_BONUS = 3;
export const DREW_BONUS = 1;
/** The room waits this long past the deadline for a phone's drawing (a slow connection) before it goes on without. */
const GRACE_MS = 2500;
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** The drawing board: 1000 across and 750 down. */
export const BOARD_W = 1000;
export const BOARD_H = 750;
export const COLORS = 12;
export const WIDTHS = 4;
const MAX_STROKES = 80;
const MAX_POINTS = 2400;
export const EMOTES = ['😂', '🔥', '👏', '😱', '🎨', '👑', '🤯', '💩'];
export const EMOTE_GAP_MS = 1200;
/** Where a finished match is kept (the board). Set by the socket layer; nothing by default, so that rooms can be tested without a database. */
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
const matches = new Map();
/** Which table each person is at — as a player or as a watcher. One at a time. */
const playerMatch = new Map();
const code6 = () => {
    for (;;) {
        const c = Array.from({ length: 6 }, () => CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]).join('');
        if (![...matches.values()].some(m => m.code === c))
            return c;
    }
};
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const humans = (m) => m.players.filter(p => !p.left);
const present = humans;
const pickRounds = (v) => (typeof v === 'number' && ROUND_CHOICES.includes(v) ? v : DEFAULT_ROUNDS);
const pickTime = (v) => (typeof v === 'number' && TIME_CHOICES.includes(v) ? v : DEFAULT_TIME);
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
function seatOf(userId, socketId, nickname, who) {
    return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), score: 0, left: false, roundsWon: 0, votesGot: 0 };
}
// ── Rooms ───────────────────────────────────────────────────────────────────────
export function getMatch(id) { return matches.get(id) ?? null; }
export function getMatchByCode(code) {
    const c = code.trim().toUpperCase();
    for (const m of matches.values())
        if (m.code === c)
            return m;
    return null;
}
export const isSpectator = (m, userId) => isWatcher(m, userId);
export function tableOf(userId) {
    const id = playerMatch.get(userId);
    return id ? matches.get(id) ?? null : null;
}
export function createMatch(hostId, socketId, nickname, opts = {}, who, now = Date.now()) {
    const id = randomBytes(8).toString('hex');
    const m = {
        id, code: code6(), status: 'lobby', hostId, maxPlayers: MAX_PLAYERS, rounds: pickRounds(opts.rounds), drawSecs: pickTime(opts.time), twists: opts.twists !== false,
        round: 0, prompt: '', twist: 'normal', phase: 'count', deadline: 0, drawings: new Map(), votes: new Map(), order: [], last: null, history: [],
        usedPrompts: new Set(), winnerIds: [], createdAt: now, emoteAt: new Map(), idleSince: null, startedAt: 0,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('gal', hostId), nudgedAt: new Map(),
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
/** Sit down in a room. In its lobby, only; somebody already in it (who dropped, say) is simply back on a new socket. */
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
/**
 * A player walks out, or is taken out. The room goes on without them: the host passes to somebody still there; in the
 * lobby and over the results they are simply gone; in a match their points stay and they are not asked for a drawing or
 * a vote again. Null when nobody is left to play — the room is over.
 */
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
        // too few left to play: the match ends where it is
        if (present(m).length < 2)
            finishMatch(m);
        else
            checkEarly(m, Date.now());
    }
    return m;
}
export function leaveMatch(matchId, userId) {
    const m = matches.get(matchId);
    return m ? removePlayer(m, userId) : null;
}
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
    if (!m)
        return null;
    return handOver(m, byUserId, targetUserId) ? m : null;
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
/** A connection went. A watcher is not watching any more; in a lobby a player is as good as gone; in a match the seat is kept for a moment. */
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
    playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status, rounds: m.rounds,
});
export function listMatches() {
    return [...matches.values()].filter(m => isListed(m) && m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < m.maxPlayers).map(listItem);
}
export function listWatchable() {
    return [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
}
const no = (error) => ({ ok: false, error });
/** The host's choices: the number of rounds, the time to draw, the twists. */
export function setOptions(matchId, byUserId, o) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    if (o.rounds !== undefined) {
        if (typeof o.rounds !== 'number' || !ROUND_CHOICES.includes(o.rounds))
            return no('ასეთი რაუნდების რაოდენობა არ არის.');
        m.rounds = o.rounds;
    }
    if (o.time !== undefined) {
        if (typeof o.time !== 'number' || !TIME_CHOICES.includes(o.time))
            return no('ასეთი დრო არ არის.');
        m.drawSecs = o.time;
    }
    if (o.twists !== undefined)
        m.twists = !!o.twists;
    return { ok: true, match: m };
}
export function startBlock(m) {
    if (present(m).length < MIN_PLAYERS)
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
        p.roundsWon = 0;
        p.votesGot = 0;
        p.left = false;
    }
    m.status = 'play';
    m.round = 0;
    m.history = [];
    m.last = null;
    m.winnerIds = [];
    m.usedPrompts = new Set();
    m.startedAt = now;
    nextRound(m, now);
    return { ok: true, match: m };
}
function nextRound(m, now) {
    m.round += 1;
    let i = Math.floor(Math.random() * PROMPTS.length);
    for (let k = 0; k < PROMPTS.length && m.usedPrompts.has(i); k++)
        i = (i + 1) % PROMPTS.length;
    m.usedPrompts.add(i);
    m.prompt = PROMPTS[i];
    // twists: from the second round on, and not every round
    m.twist = m.twists && m.round >= 2 && Math.random() < 0.55 ? TWISTS[Math.floor(Math.random() * TWISTS.length)] : 'normal';
    m.drawings = new Map();
    m.votes = new Map();
    m.order = [];
    m.last = null;
    m.phase = 'count';
    m.deadline = now + COUNT_SECS * 1000;
}
/** How long this round's drawing time is. */
export const drawSecsOf = (m) => (m.twist === 'fast' ? Math.max(15, Math.round(m.drawSecs / 2)) : m.drawSecs);
const drawers = (m) => present(m);
/** Clean what a phone sent as its drawing: whole numbers on the board, a bounded number of lines and points; null if it is not one. */
export function cleanStrokes(raw, twist = 'normal') {
    if (!Array.isArray(raw))
        return null;
    const out = [];
    let points = 0;
    for (const s of raw.slice(0, twist === 'oneline' ? 1 : MAX_STROKES)) {
        if (!s || typeof s !== 'object')
            continue;
        const o = s;
        const c = Math.max(0, Math.min(COLORS - 1, Math.floor(num(o.c))));
        const w = Math.max(0, Math.min(WIDTHS - 1, Math.floor(num(o.w))));
        if (!Array.isArray(o.p))
            continue;
        const p = [];
        for (let i = 0; i + 1 < o.p.length && points < MAX_POINTS; i += 2) {
            p.push(Math.max(0, Math.min(BOARD_W, Math.round(num(o.p[i])))), Math.max(0, Math.min(BOARD_H, Math.round(num(o.p[i + 1])))));
            points++;
        }
        if (p.length >= 2)
            out.push({ c: twist === 'mono' ? 0 : c, w, p });
    }
    return out;
}
/** A phone's drawing, once: when the player is done or the time is up. A second one replaces the first until the time is out. */
export function submitDrawing(matchId, userId, strokes, now = Date.now()) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId && !x.left);
    if (!m || !p || m.status !== 'play')
        return no('ახლა ვერ დახატავ.');
    if (m.phase !== 'draw' || now > m.deadline + GRACE_MS)
        return no('დრო გავიდა.');
    const s = cleanStrokes(strokes, m.twist);
    if (!s)
        return no('ნახატი არასწორია.');
    m.drawings.set(userId, { userId, strokes: s, at: now });
    checkEarly(m, now);
    return { ok: true, match: m };
}
/** Everybody who can has handed in a drawing (or voted): no reason to wait for the clock. */
function checkEarly(m, now) {
    if (m.status !== 'play')
        return;
    if (m.phase === 'draw' && drawers(m).every(p => m.drawings.has(p.userId)))
        m.deadline = Math.min(m.deadline, now);
    if (m.phase === 'vote') {
        const voters = drawers(m).filter(p => p.connected && votable(m).some(id => id !== p.userId));
        if (voters.length === 0 || voters.every(p => m.votes.has(p.userId)))
            m.deadline = Math.min(m.deadline, now);
    }
}
/** The drawings that can be voted for: those with something on them. */
const votable = (m) => m.order;
/** A vote: up to three different drawings, none of them the voter's own. Replaces the voter's earlier choice. */
export function vote(matchId, userId, ids, now = Date.now()) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId && !x.left);
    if (!m || !p || m.status !== 'play')
        return no('ახლა ვერ ხმას აძლევ.');
    if (m.phase !== 'vote')
        return no('კენჭისყრა ახლა არ მიდის.');
    if (!Array.isArray(ids))
        return no('არჩევანი არასწორია.');
    // the phone names drawings by their place in the order shown (d0, d1, …), never by who made them
    const chosen = [...new Set(ids.filter((x) => typeof x === 'string' && /^d\d{1,2}$/.test(x)).map(k => m.order[Number(k.slice(1))]).filter((id) => !!id && id !== userId))].slice(0, VOTES_EACH);
    m.votes.set(userId, chosen);
    checkEarly(m, now);
    return { ok: true, match: m };
}
/** Move the room on by the clock. Null when nothing happened. */
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    const graced = m.phase === 'draw' ? m.deadline + (drawers(m).every(p => m.drawings.has(p.userId) || !p.connected) ? 0 : GRACE_MS) : m.deadline;
    if (now < graced)
        return null;
    switch (m.phase) {
        case 'count':
            m.phase = 'draw';
            m.deadline = now + drawSecsOf(m) * 1000;
            return { changed: true, drawings: false };
        case 'draw': {
            // only drawings with something on them go to the vote, in an order of their own
            m.order = shuffle([...m.drawings.values()].filter(d => d.strokes.length > 0).map(d => d.userId));
            if (m.order.length < 2) {
                // nothing to choose between: a round without a vote
                scoreRound(m);
                m.phase = 'reveal';
                m.deadline = now + REVEAL_SECS * 1000 * 0.6;
                return { changed: true, drawings: true };
            }
            m.phase = 'vote';
            m.deadline = now + VOTE_SECS * 1000;
            return { changed: true, drawings: true };
        }
        case 'vote':
            scoreRound(m);
            m.phase = 'reveal';
            m.deadline = now + REVEAL_SECS * 1000;
            return { changed: true, drawings: true };
        case 'reveal':
            if (m.round >= m.rounds || present(m).length < 2) {
                finishMatch(m);
                return { changed: true, drawings: false, ...(matches.has(m.id) ? {} : { closed: true }) };
            }
            // somebody who dropped and did not come back is out of the next round
            for (const p of m.players)
                if (!p.connected && !p.left) {
                    p.left = true;
                    if (playerMatch.get(p.userId) === m.id)
                        playerMatch.delete(p.userId);
                }
            if (humans(m).length === 0) {
                closeMatch(m);
                return { changed: true, drawings: false, closed: true };
            }
            if (!m.players.some(p => p.userId === m.hostId && !p.left))
                m.hostId = nextHost(humans(m)) ?? m.hostId;
            nextRound(m, now);
            return { changed: true, drawings: false };
    }
}
/** Count the votes of the round: a point a vote, a bonus for the drawing with most, and one for having drawn at all. */
function scoreRound(m) {
    const count = new Map();
    for (const id of m.order)
        count.set(id, 0);
    for (const [voter, ids] of m.votes) {
        if (!m.players.some(p => p.userId === voter))
            continue;
        for (const id of ids)
            if (count.has(id))
                count.set(id, count.get(id) + 1);
    }
    const top = Math.max(0, ...count.values());
    const entries = [];
    for (const d of m.drawings.values()) {
        const p = m.players.find(x => x.userId === d.userId);
        if (!p || d.strokes.length === 0)
            continue;
        const votes = count.get(d.userId) ?? 0;
        const won = top > 0 && votes === top;
        const points = votes + (won ? WINNER_BONUS : 0) + DREW_BONUS;
        p.score += points;
        p.votesGot += votes;
        if (won)
            p.roundsWon += 1;
        entries.push({ userId: d.userId, nickname: p.nickname, votes, points, won, strokes: d.strokes });
    }
    entries.sort((a, b) => b.votes - a.votes || a.nickname.localeCompare(b.nickname));
    m.last = { round: m.round, prompt: m.prompt, twist: m.twist, entries };
    m.history.push(m.last);
}
function finishMatch(m) {
    m.status = 'results';
    const best = Math.max(0, ...m.players.map(p => p.score));
    m.winnerIds = best > 0 ? m.players.filter(p => p.score === best).map(p => p.userId) : [];
    if (recorder && countsForRewards(m) && m.history.some(h => h.entries.length > 0)) {
        try {
            recorder({
                at: Date.now(), rounds: m.rounds, players: m.players.map(p => ({ userId: p.userId, nickname: p.nickname, score: p.score, won: m.winnerIds.includes(p.userId), roundsWon: p.roundsWon, votes: p.votesGot })),
                fame: m.history.filter(h => h.entries[0] && h.entries[0].votes > 0).map(h => ({ prompt: h.prompt, twist: h.twist, userId: h.entries[0].userId, nickname: h.entries[0].nickname, votes: h.entries[0].votes, strokes: h.entries[0].strokes })),
            });
        }
        catch { /* the board is not worth a match */ }
    }
}
/** The host opens the room again for another match, with whoever is still there. */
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
    for (const p of m.players) {
        p.score = 0;
        p.roundsWon = 0;
        p.votesGot = 0;
    }
    m.status = 'lobby';
    m.round = 0;
    m.history = [];
    m.last = null;
    m.winnerIds = [];
    m.drawings = new Map();
    m.votes = new Map();
    m.order = [];
    return { ok: true, match: m };
}
/** Every room in a match: what the loop looks after. */
export function activeMatches() { return [...matches.values()].filter(m => m.status === 'play'); }
export function stateFor(m, viewerUserId, now = Date.now()) {
    const total = m.phase === 'count' ? COUNT_SECS * 1000 : m.phase === 'draw' ? drawSecsOf(m) * 1000 : m.phase === 'vote' ? VOTE_SECS * 1000 : REVEAL_SECS * 1000;
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: m.maxPlayers, rounds: m.rounds, drawSecs: m.drawSecs, twists: m.twists,
        round: m.round, prompt: m.status === 'play' ? m.prompt : '', twist: m.twist, phase: m.phase,
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0, total,
        players: m.players.filter(p => !(p.left && m.status !== 'play')).map(p => ({
            userId: p.userId, nickname: p.nickname, score: p.score, connected: p.connected, left: p.left, roundsWon: p.roundsWon, ...lookOf(p),
            done: m.status === 'play' && (m.phase === 'draw' ? m.drawings.has(p.userId) : m.phase === 'vote' ? m.votes.has(p.userId) : false),
        })),
        spectators: publicWatchers(m),
        last: m.last ? { ...m.last, entries: m.last.entries.map(({ strokes: _s, ...e }) => e) } : null,
        winnerIds: m.winnerIds, myVotes: (m.votes.get(viewerUserId) ?? []).map(id => `d${m.order.indexOf(id)}`),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'lobby' ? Math.max(0, m.maxPlayers - m.players.length) : 0,
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId,
        gallery: m.status === 'results' ? m.history.filter(h => h.entries[0]).map(h => ({ round: h.round, prompt: h.prompt, twist: h.twist, userId: h.entries[0].userId, nickname: h.entries[0].nickname, votes: h.entries[0].votes })) : [],
    };
}
export function drawingsOf(m, viewerUserId = '') {
    if (m.status === 'results') {
        return { id: m.id, round: m.round, phase: 'results', items: m.history.filter(h => h.entries[0]).map(h => ({ key: `r${h.round}`, strokes: h.entries[0].strokes, userId: h.entries[0].userId, nickname: h.entries[0].nickname, votes: h.entries[0].votes, won: true })) };
    }
    if (m.status !== 'play')
        return null;
    if (m.phase === 'vote') {
        // a key that is not the author's id: during the vote nobody can tell whose is whose
        return { id: m.id, round: m.round, phase: 'vote', items: m.order.map((uid, i) => ({ key: `d${i}`, strokes: m.drawings.get(uid).strokes, mine: uid === viewerUserId })) };
    }
    if (m.phase === 'reveal' && m.last) {
        return { id: m.id, round: m.round, phase: 'reveal', items: m.last.entries.map(e => ({ key: e.userId, strokes: e.strokes, userId: e.userId, nickname: e.nickname, votes: e.votes, won: e.won, points: e.points })) };
    }
    return null;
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
export const galVoiceRoom = (matchId) => `gal_${matchId}`;
export const galVoiceRights = voiceRights('gal', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=galService.js.map