/**
 * «ნაღმი»: 2–16 people open boxes in turn; some hide a bomb, and whoever opens one performs the room's «სასჯელი».
 *
 * THE ONE SECRET: what is inside a box that has not been opened. It lives in `board` and `stateFor` — the only thing
 * that leaves this file for a screen — sends a box's content only once it is open. The single exception is «რადარი»,
 * whose one row of bombs goes to the one person who opened it.
 */
import { randomBytes } from 'crypto';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, waitAtTable, seatWaiting, canWait, freeSeats, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, } from './tableKit.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { hasWatchPass, isInvisible, isWatchHidden } from '../lib/stealth.js';
import { isAbusive } from './autoModService.js';
import { MINE_PUNISHMENTS, MINE_CATS } from './minePunishments.js';
export const ENGINE = 1;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 16;
export const INTRO_MS = 3000;
export const BOOM_MS = 3200;
export const ADVISE_MS = 15000;
export const JUDGE_MS = 60000;
export const PICK_MS = 10000;
export const ROUND_MS = 4000;
/** A player who is offline is not waited for longer than this. */
export const AWAY_MS = 5000;
export const IDLE_CLOSE_MS = 90000;
export const RESULTS_RETURN_MS = 90000;
export const CUSTOM_MAX = 20;
export const CUSTOM_LEN = 120;
export const PTS = { safe: 10, round: 20, done: 30, failed: -10, refused: -30 };
const GC_MS = 3 * 60 * 60 * 1000;
export const SIZES = [9, 16, 25, 36];
export const SPECIALS = ['shield', 'skip', 'reverse', 'double', 'radar', 'pass'];
export const DEFAULT_SETTINGS = {
    boxes: 16, bombs: 3, format: 'one', rounds: 3, turnSecs: 15, source: 'preset', cats: [...MINE_CATS], custom: [], specials: ['shield', 'reverse', 'radar'],
};
/** Never more than half the board. */
export const maxBombs = (boxes) => Math.min(5, Math.floor(boxes / 2));
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
} return a; };
const pick = (a) => a[Math.floor(rng() * a.length)];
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
const present = (m) => m.players.filter(p => !p.left);
const seatIn = (m, id) => m.players.find(p => p.userId === id);
/** Seated at the start and not walked out (knocked out or not). */
const inGame = (m, id) => { const p = seatIn(m, id); return !!p && !p.left && m.seats.includes(id); };
/** Still opening boxes. */
const alive = (m) => m.seats.filter(id => inGame(m, id) && !seatIn(m, id).out);
const fresh = { left: false, ready: false, points: 0, safe: 0, hits: 0, survived: 0, done: 0, refused: 0, refuseUsed: false, shield: false, out: 0 };
const seatOf = (userId, socketId, nickname, who) => ({ userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), ...fresh });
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
const cleanSlate = () => ({
    seats: [], board: [], bombsTotal: 0, round: 0, dir: 1, current: null, turn: 0, owe: 1, nextOwe: 1, skipNext: false, mayPick: false,
    radar: new Map(), guesses: new Map(), prophets: new Map(), boom: null, last: null, outcome: null, opens: 0, manual: 0, booms: 0, outs: 0,
    used: new Set(), deadline: 0, awayCut: false, final: null,
});
const copySettings = (s) => ({ ...s, cats: [...s.cats], custom: [...s.custom], specials: [...s.specials] });
export function createMatch(hostId, socketId, nickname, who, now = Date.now()) {
    const id = randomBytes(8).toString('hex');
    const m = {
        id, code: code6(), status: 'lobby', phase: 'lobby', hostId, maxPlayers: MAX_PLAYERS, settings: copySettings(DEFAULT_SETTINGS),
        ...cleanSlate(), idleSince: null, createdAt: now,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('mine', hostId), nudgedAt: new Map(),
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
/** A seat that is already mine: back in it (also after walking out of a running game). */
function sitBack(m, p, socketId) {
    p.socketId = socketId;
    p.connected = true;
    p.left = false;
    playerMatch.set(p.userId, m.id);
    m.idleSince = null;
}
export function joinMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || m.kicked.has(userId))
        return null;
    const there = m.players.find(p => p.userId === userId);
    if (there) {
        const back = there.left;
        sitBack(m, there, socketId);
        return { match: m, isNew: back };
    }
    if (m.status !== 'lobby') {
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
/** May this person be an unseen watcher here? Never an admin at a private table (the owner holds a pass, or is Invisible). */
export const unseenAllowed = (m, userId) => !m.isPrivate || !isWatchHidden(userId) || isInvisible(userId) || hasWatchPass(userId, `mine:${m.id}`);
/** A table that is (or became) private puts out any admin watching unseen. Returns who was put out. */
export function dropForbiddenWatchers(m) {
    const out = m.spectators.filter(s => !unseenAllowed(m, s.userId));
    for (const s of out) {
        dropWatcher(m, s.userId);
        if (playerMatch.get(s.userId) === m.id)
            playerMatch.delete(s.userId);
    }
    return out;
}
export function spectateMatch(matchId, userId, socketId, nickname, who) {
    const m = matches.get(matchId);
    if (!m || !hasSomeoneIn(present(m)) || m.kicked.has(userId))
        return null;
    const seat = m.players.find(p => p.userId === userId);
    if (seat) {
        sitBack(m, seat, socketId);
        return { match: m, isNew: false };
    }
    if (!unseenAllowed(m, userId))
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
    m.guesses.delete(userId);
    if (playerMatch.get(userId) === matchId)
        playerMatch.delete(userId);
    if (present(m).length === 0 && m.spectators.length === 0) {
        closeMatch(m);
        return null;
    }
    return m;
}
function removePlayer(m, userId, now = Date.now()) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(x => x.userId === userId);
    if (!p)
        return m;
    // during a game and on its result screen the seat stays (the game's story belongs to it)
    if (m.status !== 'lobby') {
        p.left = true;
        p.connected = false;
    }
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (present(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(present(m)) ?? m.hostId;
    // a leaver never stalls the table
    if (m.status === 'play')
        advance(m, now);
    return m;
}
export function leaveMatch(matchId, userId, now) { const m = matches.get(matchId); return m ? removePlayer(m, userId, now) : null; }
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
            if (!present(m).some(h => h.connected))
                m.idleSince = m.idleSince ?? now;
            return m.id;
        }
        removePlayer(m, p.userId, now);
        return m.id;
    }
    return null;
}
export function sweepIdle(now = Date.now()) {
    const gone = [];
    for (const m of [...matches.values()]) {
        if (m.status === 'lobby')
            continue;
        if (present(m).some(h => h.connected)) {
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
    id: m.id, code: m.code, hostName: m.players.find(p => p.userId === m.hostId)?.nickname ?? '?', playerCount: present(m).length, maxPlayers: m.maxPlayers, status: m.status,
    boxes: m.settings.boxes, bombs: m.settings.bombs,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m)) && (m.status === 'lobby' ? m.players.length < m.maxPlayers : canWait(m, m.maxPlayers))).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(present(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
export const allMatches = () => [...matches.values()];
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
const no = (error) => ({ ok: false, error });
export function startBlock(m) {
    const ps = present(m);
    if (ps.length < MIN_PLAYERS)
        return `მინიმუმ ${MIN_PLAYERS} მოთამაშეა საჭირო.`;
    if (ps.some(p => !p.connected))
        return 'ყველა მოთამაშე ხაზზე არ არის.';
    if (ps.some(p => p.userId !== m.hostId && !p.ready))
        return 'ველოდებით, სანამ ყველა დააჭერს «მზად ვარ»-ს.';
    if (m.settings.source === 'custom' && !m.settings.custom.length)
        return 'ჩაწერე შენი სასჯელები ან აირჩიე მზა სია.';
    return null;
}
/** The host's own punishments: one a line, trimmed, no control characters, no repeats. */
export function cleanCustom(input) {
    if (!Array.isArray(input))
        return null;
    const out = [];
    for (const x of input) {
        if (typeof x !== 'string')
            continue;
        const line = x.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CUSTOM_LEN);
        if (line && !out.includes(line))
            out.push(line);
        if (out.length >= CUSTOM_MAX)
            break;
    }
    return out;
}
export function setSettings(matchId, byUserId, input) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('პარამეტრებს მხოლოდ ჰოსტი ცვლის.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const i = (input ?? {});
    const next = copySettings(m.settings);
    if (SIZES.includes(i.boxes))
        next.boxes = i.boxes;
    if (Number.isInteger(i.bombs))
        next.bombs = i.bombs;
    next.bombs = Math.max(1, Math.min(maxBombs(next.boxes), next.bombs));
    if (i.format === 'one' || i.format === 'series' || i.format === 'last')
        next.format = i.format;
    if ([3, 5, 7].includes(i.rounds))
        next.rounds = i.rounds;
    if ([10, 15, 30].includes(i.turnSecs))
        next.turnSecs = i.turnSecs;
    if (i.source === 'preset' || i.source === 'custom' || i.source === 'vote')
        next.source = i.source;
    if (Array.isArray(i.cats)) {
        const cats = MINE_CATS.filter(c => i.cats.includes(c));
        if (!cats.length)
            return no('ერთი კატეგორია მაინც დატოვე.');
        next.cats = cats;
    }
    if (i.custom !== undefined) {
        const lines = cleanCustom(i.custom);
        if (!lines)
            return no('სასჯელები ვერ წავიკითხე.');
        if (lines.some(isAbusive))
            return no('შეურაცხმყოფელი სიტყვები არ დაიშვება.');
        next.custom = lines;
    }
    if (Array.isArray(i.specials))
        next.specials = SPECIALS.filter(s => i.specials.includes(s));
    m.settings = next;
    return { ok: true, match: m };
}
export function setReady(matchId, userId, on) {
    const m = matches.get(matchId);
    const p = m?.players.find(x => x.userId === userId);
    if (!m || !p || m.status !== 'lobby')
        return no('ახლა ვერ შეცვლი.');
    p.ready = on === true;
    return { ok: true, match: m };
}
export function startMatch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('მხოლოდ ჰოსტი იწყებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const why = startBlock(m);
    if (why)
        return no(why);
    gameStarts(m);
    Object.assign(m, cleanSlate());
    m.seats = shuffle(present(m).map(p => p.userId));
    for (const p of m.players)
        Object.assign(p, fresh);
    m.current = pick(m.seats);
    m.status = 'play';
    deal(m);
    m.phase = 'intro';
    m.deadline = now + INTRO_MS;
    return { ok: true, match: m };
}
// ── The board and the turns ─────────────────────────────────────────────────────
/** A new board for a new round: the bombs, then as many of the switched-on specials as leave one box plain. */
function deal(m) {
    const { boxes, bombs, specials } = m.settings;
    const kinds = Array.from({ length: bombs }, () => 'bomb');
    const extras = shuffle(specials.flatMap(s => (boxes >= 25 ? [s, s] : [s])));
    kinds.push(...extras.slice(0, Math.max(0, boxes - bombs - 1)));
    while (kinds.length < boxes)
        kinds.push('empty');
    m.board = shuffle(kinds).map(kind => ({ kind, by: null }));
    m.bombsTotal = bombs;
    m.round += 1;
    m.radar.clear();
    m.last = null;
    m.boom = null;
    m.dir = 1;
    m.owe = 1;
    m.nextOwe = 1;
    m.skipNext = false;
    m.mayPick = false;
    for (const p of m.players)
        p.shield = false;
}
export const bombsLeft = (m) => m.board.filter(c => c.kind === 'bomb' && !c.by).length;
const closed = (m) => m.board.flatMap((c, i) => (c.by ? [] : [i]));
/** The next one still in after `from`, the way the table is going round. */
function after(m, from) {
    const n = m.seats.length;
    const at = from ? m.seats.indexOf(from) : -1;
    const ok = new Set(alive(m));
    for (let k = 1; k <= n; k++) {
        const id = m.seats[(((at + m.dir * k) % n) + n) % n];
        if (ok.has(id))
            return id;
    }
    return null;
}
function turnTo(m, id, now) {
    m.current = id;
    m.turn += 1;
    m.owe = m.nextOwe;
    m.nextOwe = 1;
    m.mayPick = false;
    m.awayCut = false;
    m.boom = null;
    m.phase = 'turn';
    m.deadline = now + m.settings.turnSecs * 1000;
}
/** The turn is over: whoever is next gets it. */
function passOn(m, now) {
    let next = after(m, m.current);
    if (next && m.skipNext)
        next = after(m, next);
    m.skipNext = false;
    if (!next) {
        finish(m, now);
        return;
    }
    turnTo(m, next, now);
}
function endTurn(m, now) {
    if (m.mayPick && m.current && alive(m).includes(m.current)) {
        m.phase = 'pick';
        m.turn += 1;
        m.deadline = now + PICK_MS;
        m.awayCut = false;
        return;
    }
    passOn(m, now);
}
/** The bombs are all found: another round, or the end. Returns false while the round goes on. */
function roundOver(m, now) {
    const { format, rounds } = m.settings;
    const lastStands = format === 'last' && alive(m).length <= 1;
    if (bombsLeft(m) > 0 && !lastStands)
        return false;
    for (const id of alive(m)) {
        const p = seatIn(m, id);
        p.survived += 1;
        p.points += PTS.round;
    }
    if (format === 'one' || lastStands || (format === 'series' && m.round >= rounds)) {
        finish(m, now);
        return true;
    }
    m.phase = 'round';
    m.boom = null;
    m.turn += 1;
    m.deadline = now + ROUND_MS;
    return true;
}
function open(m, box, auto, now) {
    const id = m.current, p = seatIn(m, id), cell = m.board[box];
    cell.by = id;
    m.opens += 1;
    if (!auto)
        m.manual += 1;
    const shielded = cell.kind === 'bomb' && p.shield;
    m.last = { n: m.opens, by: id, box, kind: cell.kind, auto, shielded };
    if (cell.kind === 'bomb' && !shielded) {
        explode(m, id, box, now);
        return;
    }
    if (shielded) {
        p.shield = false;
        p.survived += 1;
    }
    p.safe += 1;
    p.points += PTS.safe;
    switch (cell.kind) {
        case 'shield':
            p.shield = true;
            break;
        case 'skip':
            m.skipNext = true;
            break;
        case 'reverse':
            m.dir = m.dir === 1 ? -1 : 1;
            break;
        case 'double':
            m.nextOwe = 2;
            break;
        case 'radar':
            scan(m, id);
            break;
        case 'pass':
            m.mayPick = true;
            break;
        default: break;
    }
    if (roundOver(m, now))
        return;
    m.owe -= 1;
    if (m.owe > 0 && closed(m).length) {
        m.turn += 1;
        m.awayCut = false;
        m.deadline = now + m.settings.turnSecs * 1000;
        return;
    }
    endTurn(m, now);
}
/** «რადარი»: the bombs of one row that still has closed boxes, for this one person. */
function scan(m, id) {
    const side = Math.sqrt(m.settings.boxes);
    const rows = [...new Set(closed(m).map(i => Math.floor(i / side)))];
    if (!rows.length)
        return;
    const row = pick(rows);
    m.radar.set(id, { row, bombs: closed(m).filter(i => Math.floor(i / side) === row && m.board[i].kind === 'bomb') });
}
// ── The bomb and the «სასჯელი» ───────────────────────────────────────────────────
const pool = (m) => (m.settings.source === 'custom' ? m.settings.custom : m.settings.cats.flatMap(c => MINE_PUNISHMENTS[c]));
/** Punishments this table has not had yet; a long evening starts the pile over. */
function draw(m, n) {
    const all = pool(m);
    let free = all.filter(x => !m.used.has(x));
    if (free.length < n) {
        m.used.clear();
        free = all.slice();
    }
    const got = shuffle(free).slice(0, n);
    for (const x of got)
        m.used.add(x);
    return got;
}
function explode(m, victim, box, now) {
    const p = seatIn(m, victim);
    p.hits += 1;
    m.booms += 1;
    const correct = [...m.guesses].filter(([, t]) => t === victim).map(([u]) => u);
    for (const u of correct) {
        const name = seatIn(m, u)?.nickname ?? publicWatchers(m).find(w => w.userId === u)?.nickname;
        if (name)
            m.prophets.set(u, { name, n: (m.prophets.get(u)?.n ?? 0) + 1 });
    }
    m.guesses.clear();
    if (m.settings.format === 'last')
        p.out = ++m.outs;
    m.owe = 0;
    m.boom = { n: m.booms, victim, box, text: null, options: [], ballots: new Map(), votes: new Map(), correct };
    m.phase = 'boom';
    m.turn += 1;
    m.deadline = now + BOOM_MS;
}
/** Everybody else still at the table and online has a say. */
const voters = (m) => m.seats.filter(id => inGame(m, id) && id !== m.boom?.victim && seatIn(m, id).connected);
const allSaid = (m, said) => { const v = voters(m); return v.length > 0 && v.every(id => said.has(id)); };
function judge(m, text, now) {
    m.boom.text = text;
    m.phase = 'judge';
    m.turn += 1;
    m.deadline = now + JUDGE_MS;
}
function settle(m, result, now) {
    const b = m.boom, p = seatIn(m, b.victim);
    if (p) {
        if (result === 'done') {
            p.done += 1;
            p.points += PTS.done;
        }
        else if (result === 'failed')
            p.points += PTS.failed;
        else if (result === 'refused') {
            p.refused += 1;
            p.points += PTS.refused;
        }
    }
    m.outcome = { n: b.n, victim: b.victim, result };
    if (roundOver(m, now))
        return;
    endTurn(m, now);
}
/** The room's verdict: more «არა» than «შეასრულა» is a no. */
function tally(m) {
    const v = [...m.boom.votes.values()];
    return v.filter(x => x === 'no').length > v.filter(x => x === 'yes').length ? 'failed' : 'done';
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play')
        return null;
    const changed = { changed: true };
    if (m.seats.filter(id => inGame(m, id)).length < MIN_PLAYERS) {
        finish(m, now);
        return changed;
    }
    if (m.phase === 'intro' || m.phase === 'round') {
        if (now < m.deadline)
            return null;
        if (m.phase === 'round')
            deal(m);
        const who = m.current && alive(m).includes(m.current) && m.phase === 'intro' ? m.current : after(m, m.current);
        if (!who) {
            finish(m, now);
            return changed;
        }
        turnTo(m, who, now);
        return changed;
    }
    if (m.phase === 'turn' || m.phase === 'pick') {
        const p = seatIn(m, m.current);
        if (!p || p.left) {
            m.skipNext = false;
            m.mayPick = false;
            passOn(m, now);
            return changed;
        }
        if (!p.connected && !m.awayCut) {
            m.awayCut = true;
            if (m.deadline > now + AWAY_MS) {
                m.deadline = now + AWAY_MS;
                return changed;
            }
        }
        if (now < m.deadline)
            return null;
        if (m.phase === 'pick')
            passOn(m, now);
        else
            open(m, pick(closed(m)), true, now);
        return changed;
    }
    const b = m.boom;
    const gone = !inGame(m, b.victim);
    // a victim who walked out owes nothing
    if (gone) {
        settle(m, 'gone', now);
        return changed;
    }
    if (m.phase === 'boom') {
        if (now < m.deadline)
            return null;
        if (m.settings.source === 'vote') {
            b.options = draw(m, 3);
            m.phase = 'advise';
            m.turn += 1;
            m.deadline = now + ADVISE_MS;
        }
        else
            judge(m, draw(m, 1)[0], now);
        return changed;
    }
    if (m.phase === 'advise') {
        if (now < m.deadline && !allSaid(m, b.ballots))
            return null;
        const count = b.options.map((_, i) => [...b.ballots.values()].filter(x => x === i).length);
        const top = Math.max(...count);
        judge(m, b.options[pick(count.flatMap((c, i) => (c === top ? [i] : [])))], now);
        return changed;
    }
    if (now < m.deadline && !allSaid(m, b.votes))
        return null;
    settle(m, tally(m), now);
    return changed;
}
// ── What a player does ──────────────────────────────────────────────────────────
const onTurn = (m, userId, turn, phase) => !!m && m.status === 'play' && m.phase === phase && m.current === userId && m.turn === turn && inGame(m, userId);
export function openBox(matchId, userId, turn, box, now = Date.now()) {
    const m = matches.get(matchId);
    if (!onTurn(m, userId, turn, 'turn'))
        return no('ახლა შენი სვლა არ არის.');
    if (!Number.isInteger(box) || !m.board[box])
        return no('ასეთი ყუთი არ არის.');
    if (m.board[box].by)
        return no('ეს ყუთი უკვე გახსნილია.');
    open(m, box, false, now);
    return { ok: true, match: m };
}
/** «გადაულოცე»: who opens next. */
export function choose(matchId, userId, turn, to, now = Date.now()) {
    const m = matches.get(matchId);
    if (!onTurn(m, userId, turn, 'pick'))
        return no('ახლა ვერ აირჩევ.');
    if (typeof to !== 'string' || to === userId || !alive(m).includes(to))
        return no('ამ მოთამაშეს ვერ აირჩევ.');
    m.skipNext = false;
    turnTo(m, to, now);
    return { ok: true, match: m };
}
export function advise(matchId, userId, turn, index, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'advise' || m.turn !== turn || !m.boom)
        return no('არჩევის დრო არ არის.');
    if (!inGame(m, userId) || userId === m.boom.victim)
        return no('აქ ხმას ვერ მისცემ.');
    if (!Number.isInteger(index) || index < 0 || index >= m.boom.options.length)
        return no('უცნობი პასუხი.');
    m.boom.ballots.set(userId, index);
    advance(m, now);
    return { ok: true, match: m };
}
export function vote(matchId, userId, turn, v, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'judge' || m.turn !== turn || !m.boom)
        return no('ხმის მიცემის დრო არ არის.');
    if (!inGame(m, userId) || userId === m.boom.victim)
        return no('აქ ხმას ვერ მისცემ.');
    if (v !== 'yes' && v !== 'no')
        return no('უცნობი პასუხი.');
    m.boom.votes.set(userId, v);
    advance(m, now);
    return { ok: true, match: m };
}
/** «უარი»: once a game, for points. */
export function refuse(matchId, userId, turn, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'judge' || m.turn !== turn || m.boom?.victim !== userId)
        return no('ახლა ვერ.');
    const p = seatIn(m, userId);
    if (p.refuseUsed)
        return no('უარი ერთხელ უკვე თქვი.');
    p.refuseUsed = true;
    settle(m, 'refused', now);
    return { ok: true, match: m };
}
/** The host moves a stuck «სასჯელი» along, with whatever votes there are. */
export function hostNext(matchId, byUserId, turn, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.phase !== 'judge' || m.turn !== turn || m.hostId !== byUserId)
        return no('ახლა ვერ.');
    settle(m, tally(m), now);
    return { ok: true, match: m };
}
/** Who goes up next? Watchers and the knocked-out, for bragging only. */
export function guess(matchId, userId, target) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play')
        return no('ახლა ვერ.');
    const out = !!seatIn(m, userId)?.out;
    if (!out && !publicWatchers(m).some(w => w.userId === userId))
        return no('ვარაუდი მხოლოდ მაყურებელს შეუძლია.');
    if (typeof target !== 'string' || !alive(m).includes(target))
        return no('ამ მოთამაშეს ვერ აირჩევ.');
    m.guesses.set(userId, target);
    return { ok: true, match: m };
}
export function endNow(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'play' || m.hostId !== byUserId)
        return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
    finish(m, now);
    return { ok: true, match: m };
}
// ── The end ─────────────────────────────────────────────────────────────────────
export function summary(m) {
    const ps = m.seats.map(id => seatIn(m, id)).filter(Boolean);
    const elimination = m.settings.format === 'last';
    // elimination: the longer you stayed the higher; between those still in, and otherwise, by points
    const rank = (p) => (elimination ? (p.out || 1000) * 100000 : 0) + p.points;
    const ranking = ps.map(p => ({
        id: p.userId, place: 1 + ps.filter(o => rank(o) > rank(p)).length, points: p.points, safe: p.safe, hits: p.hits, survived: p.survived, done: p.done, refused: p.refused,
    })).sort((a, b) => a.place - b.place);
    const awards = [];
    const give = (icon, label, list) => {
        const n = Math.max(0, ...list.map(x => x.n));
        if (n <= 0)
            return;
        const top = list.filter(x => x.n === n);
        awards.push({ icon, label, ids: top.map(x => x.id), names: top.map(x => x.name).join(', '), n });
    };
    const by = (f) => ps.map(p => ({ id: p.userId, name: p.nickname, n: f(p) }));
    give('🧨', 'ყველაზე გამბედავი', by(p => p.safe));
    give('💥', 'ნაღმის მაგნიტი', by(p => p.hits));
    give('🎭', 'საუკეთესო შემსრულებელი', by(p => p.done));
    give('🔮', 'წინასწარმეტყველი', [...m.prophets].map(([id, x]) => ({ id, name: x.name, n: x.n })));
    return { ranking, awards };
}
function finish(m, now) {
    if (m.status !== 'play')
        return;
    // a «სასჯელი» cut short is judged by the votes that are in; one not yet shown counts for nothing
    if (m.boom && m.phase === 'judge' && m.boom.votes.size) {
        const p = seatIn(m, m.boom.victim);
        if (p && tally(m) === 'done') {
            p.done += 1;
            p.points += PTS.done;
        }
    }
    m.status = 'results';
    m.phase = 'results';
    m.current = null;
    m.boom = null;
    m.deadline = now + RESULTS_RETURN_MS;
    m.radar.clear();
    m.guesses.clear();
    m.final = summary(m);
    // hands must have opened the boxes: a table left to the clock earns nobody anything
    if (m.seats.length >= MIN_PLAYERS && m.manual >= Math.max(4, m.seats.length))
        record(m, now);
}
function record(m, now) {
    const players = m.final.ranking.map(r => ({ userId: r.id, place: r.place, won: r.place === 1, score: Math.max(0, r.points) }));
    if (recorder && countsForRewards(m)) {
        try {
            recorder({ at: now, players });
        }
        catch { /* the record is not worth a match */ }
    }
}
/** «თავიდან თამაში»: the same table, back in its lobby. */
export function rematch(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no('ახალი თამაში ვერ დაიწყება.');
    for (const p of m.players.filter(x => !x.connected || x.left))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.connected && !p.left);
    if (m.players.length === 0) {
        closeMatch(m);
        return no('ოთახი დაიხურა.');
    }
    if (!m.players.some(p => p.userId === m.hostId))
        m.hostId = nextHost(m.players);
    seatWaiting(m, m.maxPlayers, w => seatOf(w.userId, w.socketId, w.nickname, w));
    for (const p of m.players)
        Object.assign(p, fresh);
    Object.assign(m, cleanSlate());
    m.status = 'lobby';
    m.phase = 'lobby';
    return { ok: true, match: m };
}
// ── What is sent to the screens ─────────────────────────────────────────────────
export function stateFor(m, viewer, now = Date.now()) {
    const seated = inGame(m, viewer);
    const mine = seatIn(m, viewer);
    const players = m.players.filter(p => !(p.left && m.status === 'lobby')).map(p => ({
        userId: p.userId, nickname: p.nickname, connected: p.connected, left: p.left, ready: p.ready, ...lookOf(p),
        playing: m.seats.includes(p.userId), points: p.points, shield: p.shield, out: p.out > 0,
    }));
    const flags = viewerFlags(m, viewer);
    const scanned = m.radar.get(viewer);
    const b = m.boom;
    return {
        id: m.id, code: m.code, status: m.status, phase: m.phase, hostId: m.hostId, maxPlayers: m.maxPlayers,
        settings: copySettings(m.settings),
        left: m.status === 'play' ? Math.max(0, m.deadline - now) : 0,
        turn: m.turn, round: m.round, dir: m.dir, seats: m.seats.slice(), currentId: m.current, owe: m.owe, nextOwe: m.nextOwe, skipNext: m.skipNext,
        bombsLeft: bombsLeft(m), bombsTotal: m.bombsTotal,
        // A closed box says nothing at all.
        board: m.board.map(c => (c.by ? { kind: c.kind, by: c.by } : { kind: null, by: null })),
        last: m.last,
        boom: b ? {
            n: b.n, victim: b.victim, box: b.box, text: b.text, options: b.options.slice(), myBallot: b.ballots.get(viewer) ?? null,
            ballots: b.options.map((_, i) => [...b.ballots.values()].filter(x => x === i).length),
            yes: [...b.votes].filter(([, v]) => v === 'yes').map(([id]) => id), no: [...b.votes].filter(([, v]) => v === 'no').map(([id]) => id),
            myVote: b.votes.get(viewer) ?? null, correct: b.correct.slice(),
        } : null,
        outcome: m.outcome,
        me: {
            playing: seated, out: !!mine?.out, shield: seated && !!mine?.shield,
            canRefuse: seated && m.phase === 'judge' && b?.victim === viewer && !mine.refuseUsed,
            canVote: seated && !!b && b.victim !== viewer,
            canGuess: m.status === 'play' && (!!mine?.out || (flags.amSpectator && publicWatchers(m).some(w => w.userId === viewer))),
            guess: m.guesses.get(viewer) ?? null,
            radar: scanned && seated ? { row: scanned.row, bombs: scanned.bombs.filter(i => !m.board[i].by) } : null,
        },
        final: m.final,
        players,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null,
        seatsFree: m.status === 'results' ? 0 : freeSeats(m, m.maxPlayers, m.status === 'lobby'),
        serverNow: now, engine: ENGINE, ...flags, myUserId: viewer,
    };
}
export const mineVoiceRights = voiceRights('mine', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=mineService.js.map