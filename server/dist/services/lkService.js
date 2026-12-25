/**
 * ლუდო — the rooms, the turns and the clock. The rules are in lkCore.ts; this file is the table: who sits where, whose
 * turn it is, what the server does when somebody is slow, and what each screen is told.
 *
 * Two to four seats (people, or bots the host adds). The dice are rolled HERE. A person who is slow has the dice rolled
 * and the best move played for them; three times in a row puts them on autopilot until they take the seat back. A person
 * who walks out of a game in progress leaves a seat that plays on by itself, so the table does not fall apart.
 */
import { randomBytes } from 'crypto';
import { ENGINE, DEFAULT_SETTINGS, SEAT_ORDER, COLORS, WIN, cleanSettings, newGame, rollDice, legalMoves, applyMove, passTurn, chooseMove, finishByProgress, unfinished, } from './lkCore.js';
import { isListed, bornPrivate, countsForRewards, gameStarts } from './tablePrivacy.js';
import { person, hasSomeoneIn, addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, lookOf, publicWatchers, watcherCount, viewerFlags, voiceRights, isWatcher, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, } from './tableKit.js';
export { MAX_SPECTATORS, NUDGE_COOLDOWN_MS, ENGINE };
export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;
export const IDLE_CLOSE_MS = 60000;
const GC_MS = 3 * 60 * 60 * 1000;
export const EMOTES = ['😂', '🔥', '👏', '😍', '😎', '😡', '😭', '🤡'];
export const EMOTE_GAP_MS = 1200;
/** The dice tumble on the screens this long before the result counts. */
export const TUMBLE_MS = 750;
/** One lone legal move is played for the player after this. */
export const AUTO_SINGLE_MS = 1100;
/** A roll with nothing to move (or a forfeit) is shown this long, then the turn passes. */
export const PASS_MS = 1500;
export const INTRO_MS = 2200;
export const STRIKES_FOR_AUTO = 3;
export const BOT_NAMES = ['ბექა', 'ნინო', 'გიო', 'მარი', 'დათო', 'ლიკა', 'ზაზა', 'თამუნა', 'ლუკა', 'ანა'];
let recorder = null;
export function setMatchRecorder(fn) { recorder = fn; }
let rng = Math.random;
export function _setRng(fn) { rng = fn; }
/** For tests: the dice come from here. */
let diceFn = null;
export function _setDice(fn) { diceFn = fn; }
const rollOne = () => (diceFn ? diceFn() : 1 + Math.floor(rng() * 6));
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
export const isBot = (p) => p.bot;
const humans = (m) => m.players.filter(p => !p.bot && !p.left);
const nameOf = (m, userId) => m.players.find(p => p.userId === userId)?.nickname ?? '?';
const seatByColor = (m, c) => m.players.find(p => p.color === c);
/** Plays itself: a bot, a seat somebody walked out of, an autopilot, or a person whose phone is off. */
export const drives = (p) => p.bot || p.left || p.auto || !p.connected;
function freeColor(m) {
    return SEAT_ORDER.find(c => !m.players.some(p => p.color === c)) ?? null;
}
function seatOf(userId, socketId, nickname, who, color) {
    return { userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', connected: true, ...person(who), color, bot: false, level: 'normal', left: false, auto: false, strikes: 0 };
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
        id, code: code6(), status: 'lobby', hostId, settings: { ...DEFAULT_SETTINGS }, game: null, phase: 'roll', dead: false,
        actAt: null, deadline: 0, turnTotal: 0, rollSeq: 0, evSeq: 0, last: null, createdAt: now, emoteAt: new Map(), idleSince: null, results: null,
        players: [], spectators: [], kicked: new Set(), ...bornPrivate('lk', hostId), nudgedAt: new Map(),
    };
    m.players.push(seatOf(hostId, socketId, nickname, who, SEAT_ORDER[0]));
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
        // somebody who walked out of a game still in progress may take the seat back
        if (there.left && m.status !== 'play')
            return null;
        there.left = false;
        there.auto = false;
        there.strikes = 0;
        there.socketId = socketId;
        there.connected = true;
        playerMatch.set(userId, matchId);
        m.idleSince = null;
        return { match: m, isNew: false };
    }
    const color = freeColor(m);
    if (m.status !== 'lobby' || color === null)
        return null;
    dropWatcher(m, userId);
    m.players.push(seatOf(userId, socketId, nickname, who, color));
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
 * A person walks out, or is taken out. In the lobby (and the results) the seat goes. In a game in progress the seat
 * stays and plays on by itself, so the others are not left with a broken table.
 */
function removePlayer(m, userId, now = Date.now()) {
    if (playerMatch.get(userId) === m.id)
        playerMatch.delete(userId);
    const p = m.players.find(x => x.userId === userId);
    if (!p)
        return m;
    if (m.status === 'play') {
        p.left = true;
        p.connected = false;
    }
    else
        m.players = m.players.filter(x => x.userId !== userId);
    if (humans(m).length === 0) {
        closeMatch(m);
        return null;
    }
    if (m.hostId === userId)
        m.hostId = nextHost(humans(m)) ?? m.hostId;
    if (m.status === 'play')
        settleEarly(m, now);
    return m;
}
export function leaveMatch(matchId, userId, now) { const m = matches.get(matchId); return m ? removePlayer(m, userId, now) : null; }
export function kickFromTable(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    if (!m)
        return null;
    const t = m.players.find(p => p.userId === targetUserId);
    if (t?.bot)
        return null;
    const target = kickTarget(m, byUserId, targetUserId);
    if (!target)
        return null;
    const wasPlayer = m.players.some(p => p.userId === targetUserId);
    return { match: wasPlayer ? removePlayer(m, targetUserId) : leaveSpectator(matchId, targetUserId), target };
}
export function transferHost(matchId, byUserId, targetUserId) {
    const m = matches.get(matchId);
    const t = m?.players.find(p => p.userId === targetUserId);
    if (!m || !t || t.bot || t.left)
        return null;
    return handOver(m, byUserId, targetUserId) ? m : null;
}
export function nudge(matchId, byUserId, targetUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.players.some(p => p.userId === targetUserId && p.bot))
        return null;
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
        const p = m.players.find(x => !x.bot && x.socketId === socketId);
        if (!p)
            continue;
        if (m.status === 'play') {
            p.connected = false;
            if (!humans(m).some(h => h.connected))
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
    playerCount: m.players.filter(p => !p.left).length, maxPlayers: MAX_PLAYERS, status: m.status,
});
export const listMatches = () => [...matches.values()].filter(m => isListed(m) && m.status === 'lobby' && hasSomeoneIn(humans(m)) && m.players.length < MAX_PLAYERS).map(listItem);
export const listWatchable = () => [...matches.values()].filter(m => isListed(m) && hasSomeoneIn(humans(m))).map(m => ({ ...listItem(m), spectatorCount: watcherCount(m) }));
const no = (error) => ({ ok: false, error });
export function startBlock(m) {
    if (m.players.length < MIN_PLAYERS)
        return 'მინიმუმ 2 მოთამაშე უნდა იყოს — დაამატე ბოტი ან მოიწვიე მეგობარი.';
    if (!humans(m).some(p => p.connected))
        return 'ხაზზე არავინ არის.';
    return null;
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
export function addBot(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('ბოტს მხოლოდ ჰოსტი ამატებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    const color = freeColor(m);
    if (color === null)
        return no('ყველა ადგილი დაკავებულია.');
    const used = new Set(m.players.filter(p => p.bot).map(p => p.nickname));
    const free = BOT_NAMES.filter(n => !used.has(`ბოტი · ${n}`));
    const name = `ბოტი · ${(free.length ? free : BOT_NAMES)[Math.floor(rng() * (free.length || BOT_NAMES.length))]}`;
    m.players.push({
        userId: `bot:${randomBytes(4).toString('hex')}`, socketId: '', nickname: name, connected: true, ...person(), color, bot: true,
        level: m.settings.botLevel, left: false, auto: false, strikes: 0,
    });
    return { ok: true, match: m };
}
export function removeBot(matchId, byUserId, botId) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('ბოტს მხოლოდ ჰოსტი აშორებს.');
    if (m.status !== 'lobby')
        return no('თამაში უკვე დაიწყო.');
    if (!m.players.some(p => p.userId === botId && p.bot))
        return no('ბოტი ვერ ვიპოვე.');
    m.players = m.players.filter(p => p.userId !== botId);
    return { ok: true, match: m };
}
function resetToLobby(m) {
    for (const p of m.players.filter(x => !x.bot && (x.left || !x.connected)))
        if (playerMatch.get(p.userId) === m.id)
            playerMatch.delete(p.userId);
    m.players = m.players.filter(p => p.bot || (p.connected && !p.left));
    for (const p of m.players) {
        p.auto = false;
        p.strikes = 0;
        p.left = false;
    }
    if (!m.players.some(p => p.userId === m.hostId && !p.bot)) {
        const h = nextHost(humans(m));
        if (h)
            m.hostId = h;
    }
    m.status = 'lobby';
    m.game = null;
    m.phase = 'roll';
    m.dead = false;
    m.actAt = null;
    m.last = null;
    m.results = null;
    m.rollSeq = 0;
    m.evSeq = 0;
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
    for (const p of m.players) {
        p.left = false;
        p.auto = false;
        p.strikes = 0;
    }
    const colors = m.players.map(p => p.color);
    const first = colors[Math.floor(rng() * colors.length)];
    m.game = newGame(colors, first);
    m.status = 'play';
    m.results = null;
    m.last = null;
    m.rollSeq = 0;
    m.evSeq = 0;
    beginRoll(m, now, INTRO_MS);
    return { ok: true, match: m };
}
/** The host ends the game: everybody is back in the lobby, the seats as they were (those who had left are gone). */
export function terminate(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId)
        return no('თამაშს მხოლოდ ჰოსტი ასრულებს.');
    if (m.status !== 'play')
        return no('თამაში არ მიდის.');
    resetToLobby(m);
    return { ok: true, match: m };
}
/** After a game: back to the lobby (seats kept) — the host's "stay in the room". */
export function backToLobby(matchId, byUserId) {
    const m = matches.get(matchId);
    if (!m || m.hostId !== byUserId || m.status !== 'results')
        return no('ახლა ვერ დაბრუნდები ოთახში.');
    resetToLobby(m);
    return { ok: true, match: m };
}
/** Another game with the same table: straight in if it can start. */
export function rematch(matchId, byUserId, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || m.status !== 'results' || m.hostId !== byUserId)
        return no('ახალი თამაში ვერ დაიწყება.');
    resetToLobby(m);
    if (humans(m).length === 0) {
        closeMatch(m);
        return no('ოთახი დაიხურა.');
    }
    if (startBlock(m))
        return { ok: true, match: m, started: false };
    const r = startMatch(matchId, m.hostId, now);
    return r.ok ? { ok: true, match: m, started: true } : r;
}
// ── The turns ───────────────────────────────────────────────────────────────────
const botDelay = () => 700 + Math.floor(rng() * 700);
const autoDelay = () => 450 + Math.floor(rng() * 350);
const turnSeat = (m) => (m.game ? seatByColor(m, m.game.turn) : undefined);
const moves = (m) => (m.game && m.game.dice !== null && !m.dead ? legalMoves(m.game, m.game.turn, m.game.dice, m.settings) : []);
const delayFor = (p) => (p?.bot ? botDelay() : autoDelay());
/** The turn starts (or goes on after a 6): the dice wait to be rolled. `lag` is what the screens still need to show. */
function beginRoll(m, now, lag) {
    m.phase = 'roll';
    m.dead = false;
    const seat = turnSeat(m);
    m.turnTotal = m.settings.turnTime * 1000;
    m.deadline = now + lag + m.turnTotal;
    m.actAt = seat && drives(seat) ? now + lag + delayFor(seat) : null;
}
function note(m, kind, extra = {}) {
    m.evSeq++;
    m.last = { seq: m.evSeq, kind, color: m.game.turn, dice: m.game.dice, piece: null, from: null, to: null, captured: [], home: false, extra: false, place: null, ...extra };
}
/** The server rolls. */
function doRoll(m, now) {
    const g = m.game;
    const r = rollDice(g, rollOne(), m.settings);
    m.rollSeq++;
    m.phase = 'move';
    m.dead = r.forfeit || r.legal.length === 0;
    note(m, r.forfeit ? 'forfeit' : 'roll');
    const seat = turnSeat(m);
    m.turnTotal = m.settings.turnTime * 1000;
    m.deadline = now + TUMBLE_MS + m.turnTotal;
    if (m.dead)
        m.actAt = now + TUMBLE_MS + PASS_MS;
    else if (seat && drives(seat))
        m.actAt = now + TUMBLE_MS + delayFor(seat);
    else
        m.actAt = r.legal.length === 1 ? now + TUMBLE_MS + AUTO_SINGLE_MS - 400 : null;
}
function doPass(m, now) {
    const g = m.game;
    note(m, 'pass');
    passTurn(g);
    beginRoll(m, now, 300);
}
function doMove(m, piece, now) {
    const g = m.game;
    const r = applyMove(g, piece, m.settings);
    const steps = r.from === -1 ? 1 : Math.min(6, r.to - r.from);
    note(m, 'move', { color: r.color, piece, from: r.from, to: r.to, captured: r.captured, home: r.home, extra: r.extra, place: r.place });
    if (r.over) {
        finish(m, now);
        return;
    }
    if (settleEarly(m, now))
        return;
    const lag = steps * 140 + 450 + (r.captured.length ? 500 : 0) + (r.home ? 400 : 0);
    beginRoll(m, now, lag);
}
/** Nobody left who could still be playing (everybody who is human has finished or gone): the rest are placed by how far they got. */
function settleEarly(m, now) {
    const g = m.game;
    if (!g || m.status !== 'play')
        return false;
    const alive = unfinished(g).some(c => { const s = seatByColor(m, c); return !!s && !s.bot && !s.left; });
    if (alive)
        return false;
    finishByProgress(g);
    finish(m, now);
    return true;
}
function finish(m, now) {
    const g = m.game;
    m.status = 'results';
    m.actAt = null;
    m.results = g.ranks.map((c, i) => {
        const s = seatByColor(m, c);
        const t = g.tally[c];
        return { userId: s.userId, nickname: s.nickname, color: c, place: i + 1, captures: t.captures, home: g.pos[c].filter(p => p === WIN).length, lost: t.lost, sixes: t.sixes, bot: s.bot, left: s.left };
    });
    if (recorder && countsForRewards(m)) {
        try {
            recorder(recordOf(m, now));
        }
        catch { /* the board is not worth a game */ }
    }
}
function recordOf(m, now) {
    const rows = m.results;
    const hu = rows.filter(r => !r.bot);
    return {
        at: now,
        players: hu.map(r => ({ userId: r.userId, nickname: r.nickname, won: r.place === 1, place: r.place, captures: r.captures, home: r.home })),
        winners: rows.filter(r => r.place === 1).map(r => r.nickname),
        rows: rows.map(r => ({ name: r.nickname, place: r.place, color: COLORS[r.color], captures: r.captures })),
    };
}
/** What the server does by itself at `actAt`: a roll, the best move, or the pass. */
function actFor(m, now, timedOut) {
    const g = m.game;
    const seat = turnSeat(m);
    if (m.phase === 'roll') {
        doRoll(m, now);
        return;
    }
    const legal = moves(m);
    if (m.dead || legal.length === 0) {
        doPass(m, now);
        return;
    }
    const level = seat?.bot ? seat.level : 'normal';
    const piece = legal.length === 1 ? legal[0] : chooseMove(g, g.turn, g.dice, legal, m.settings, timedOut ? 'normal' : level, rng);
    doMove(m, piece, now);
}
export function advance(m, now = Date.now()) {
    if (m.status !== 'play' || !m.game)
        return null;
    const seat = turnSeat(m);
    if (m.actAt === null && seat && drives(seat) && !m.dead)
        m.actAt = now + delayFor(seat);
    if (m.actAt !== null && now >= m.actAt) {
        actFor(m, now, false);
        return { changed: true };
    }
    if (m.actAt === null && now >= m.deadline) {
        if (seat && !seat.bot) {
            seat.strikes++;
            if (seat.strikes >= STRIKES_FOR_AUTO)
                seat.auto = true;
        }
        actFor(m, now, true);
        return { changed: true };
    }
    return null;
}
// ── What a person does ──────────────────────────────────────────────────────────
function mine(m, userId) {
    if (!m || m.status !== 'play' || !m.game)
        return null;
    const seat = m.players.find(p => p.userId === userId && !p.bot && !p.left);
    if (!seat || seat.color !== m.game.turn)
        return null;
    return { m, seat };
}
export function rollAction(matchId, userId, now = Date.now()) {
    const x = mine(matches.get(matchId), userId);
    if (!x || x.m.phase !== 'roll')
        return no('ახლა შენი გაგორების რიგი არ არის.');
    x.seat.strikes = 0;
    x.seat.auto = false;
    doRoll(x.m, now);
    return { ok: true, match: x.m };
}
export function moveAction(matchId, userId, piece, now = Date.now()) {
    const x = mine(matches.get(matchId), userId);
    if (!x || x.m.phase !== 'move' || x.m.dead)
        return no('ახლა სვლის რიგი არ არის.');
    if (typeof piece !== 'number' || !moves(x.m).includes(piece))
        return no('ამ ფიგურით ვერ გახვალ.');
    x.seat.strikes = 0;
    x.seat.auto = false;
    doMove(x.m, piece, now);
    return { ok: true, match: x.m };
}
/** Autopilot on or off for oneself. */
export function setAuto(matchId, userId, on) {
    const m = matches.get(matchId);
    const seat = m?.players.find(p => p.userId === userId && !p.bot && !p.left);
    if (!m || !seat || m.status !== 'play')
        return no('ახლა ვერ ჩართავ.');
    seat.auto = !!on;
    seat.strikes = 0;
    return { ok: true, match: m };
}
export const activeMatches = () => [...matches.values()].filter(m => m.status === 'play');
export function stateFor(m, viewerUserId, now = Date.now()) {
    const g = m.game;
    const seats = [...m.players].sort((a, b) => a.color - b.color).map((p) => {
        const rank = g ? g.ranks.indexOf(p.color) : -1;
        const t = g?.tally[p.color];
        return {
            userId: p.userId, nickname: p.nickname, color: p.color, bot: p.bot, level: p.level, left: p.left, auto: p.auto, connected: p.connected, ...lookOf(p),
            pieces: g && m.status !== 'lobby' ? [...g.pos[p.color]] : [-1, -1, -1, -1],
            place: m.status === 'results' && rank >= 0 ? rank + 1 : (g && g.ranks.includes(p.color) ? rank + 1 : null),
            home: g ? g.pos[p.color].filter(x => x === WIN).length : 0, captures: t?.captures ?? 0, lost: t?.lost ?? 0,
        };
    });
    const seat = turnSeat(m);
    const me = m.players.find(p => p.userId === viewerUserId);
    return {
        id: m.id, code: m.code, status: m.status, hostId: m.hostId, maxPlayers: MAX_PLAYERS, settings: { ...m.settings }, seats,
        game: g && m.status !== 'lobby' ? {
            turn: g.turn, phase: m.phase, dice: g.dice, rollSeq: m.rollSeq, legal: m.status === 'play' ? moves(m) : [], dead: m.dead, sixes: g.sixes,
            left: m.status === 'play' && m.actAt === null ? Math.max(0, m.deadline - now) : 0, total: m.turnTotal,
            server: !!seat && (drives(seat) || m.actAt !== null), last: m.last,
        } : null,
        results: m.status === 'results' ? m.results : null,
        spectators: publicWatchers(m),
        startBlock: m.status === 'lobby' ? startBlock(m) : null, seatsFree: m.status === 'lobby' ? Math.max(0, MAX_PLAYERS - m.players.length) : 0,
        serverNow: now, engine: ENGINE, ...viewerFlags(m, viewerUserId), myUserId: viewerUserId, myColor: me && !me.left ? me.color : null,
    };
}
export function emote(matchId, userId, e, now = Date.now()) {
    const m = matches.get(matchId);
    if (!m || !m.players.some(p => p.userId === userId && !p.bot && !p.left))
        return null;
    if (typeof e !== 'string' || !EMOTES.includes(e))
        return null;
    if (now - (m.emoteAt.get(userId) ?? 0) < EMOTE_GAP_MS)
        return null;
    m.emoteAt.set(userId, now);
    return { u: userId, e };
}
export const lkVoiceRoom = (matchId) => `lk_${matchId}`;
export const lkVoiceRights = voiceRights('lk', id => matches.get(id) ?? null);
export function _reset() { matches.clear(); playerMatch.clear(); }
/** Every table, for the sweeper that brings finished games back to the lobby. */
export const allMatches = () => [...matches.values()];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const m = matches.get(id); if (m)
    closeMatch(m); }
//# sourceMappingURL=lkService.js.map