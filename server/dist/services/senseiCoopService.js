/**
 * სენსეის კუჭები — two at a time: the rooms.
 *
 * Sensei and Yavela go through a level together, each on their own phone. The server does not run the
 * level — each phone does, for its own player, so that nothing a thumb does ever waits for a network —
 * and it keeps only what two phones must agree on: who is in the room, who plays whom, which level it
 * is, and that the round has begun. Everything else it carries from one to the other and does not look
 * at (see senseiCoop.ts), after cutting it down to numbers of a sane size.
 *
 * A room holds two. The one who made it is Sensei, who eats the kuchebi; the one who came in is
 * Yavela, who takes the medals; the host may swap them before the start. Rooms are held in memory,
 * like the other table games: a restart ends the rounds in progress.
 */
import { visibleWatchers } from '../lib/stealth.js';
import { isListed, bornPrivate, gameStarts } from './tablePrivacy.js';
export const MAX_PLAYERS = 2;
/** People who may sit and watch one room. They are not players: no seat, no role, no say in the level. */
export const MAX_SPECTATORS = 20;
export const LEVEL_COUNT = 15;
const GC_MS = 3 * 60 * 60 * 1000;
/** A seat whose phone has been gone for this long is given up: the other player is on their own. */
export const SEAT_GRACE_MS = 90000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const rooms = new Map();
/** The room a person is in. One at a time. */
const userRoom = new Map();
export function _reset() { rooms.clear(); userRoom.clear(); lastRelay.clear(); }
function newCode() {
    for (;;) {
        let c = '';
        for (let i = 0; i < 6; i++)
            c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
        if (![...rooms.values()].some(r => r.code === c))
            return c;
    }
}
const cleanLevel = (v) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < LEVEL_COUNT ? v : null);
/** The room is over: nobody is in it any more, players and watchers alike. */
function closeRoom(r) {
    rooms.delete(r.id);
    for (const p of r.players)
        if (userRoom.get(p.userId) === r.id)
            userRoom.delete(p.userId);
    for (const w of r.spectators)
        if (userRoom.get(w.userId) === r.id)
            userRoom.delete(w.userId);
}
function prune(now) {
    for (const r of rooms.values()) {
        if (now - r.createdAt > GC_MS)
            closeRoom(r);
    }
}
function seat(userId, socketId, nickname, role, who, now) {
    return {
        userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null,
        frame: who.frame ?? null, connected: true, role, lastSeen: now,
    };
}
// ── Rooms ───────────────────────────────────────────────────────────────────────
export function getRoom(id) { return rooms.get(id) ?? null; }
export function getRoomByCode(code) {
    const c = code.trim().toUpperCase();
    for (const r of rooms.values())
        if (r.code === c)
            return r;
    return null;
}
export function roomOf(userId) {
    const id = userRoom.get(userId);
    return id ? rooms.get(id) ?? null : null;
}
export function createRoom(userId, socketId, nickname, who = {}, level = 0, now = Date.now()) {
    prune(now);
    const r = {
        id: `sn_${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`, code: newCode(), ...bornPrivate('sensei', userId), hostId: userId, status: 'lobby',
        players: [seat(userId, socketId, nickname, 'sensei', who, now)], spectators: [], lastFull: {}, level: cleanLevel(level) ?? 0, round: 0, createdAt: now, startedAt: 0,
    };
    rooms.set(r.id, r);
    userRoom.set(userId, r.id);
    return r;
}
/**
 * Sit down in a room that has not started and has a place. Somebody already in it is simply back on a
 * new socket — a phone that reloaded, a network that changed.
 */
export function joinRoom(code, userId, socketId, nickname, who = {}, now = Date.now()) {
    const r = getRoomByCode(code);
    if (!r)
        return null;
    const there = r.players.find(p => p.userId === userId);
    if (there) {
        there.socketId = socketId;
        there.connected = true;
        there.lastSeen = now;
        userRoom.set(userId, r.id);
        return r;
    }
    if (r.status !== 'lobby' || r.players.length >= MAX_PLAYERS)
        return null;
    const taken = new Set(r.players.map(p => p.role));
    // Somebody who was watching and takes the free place is a player now, not both.
    r.spectators = r.spectators.filter(w => w.userId !== userId);
    r.players.push(seat(userId, socketId, nickname, taken.has('yavela') ? 'sensei' : 'yavela', who, now));
    userRoom.set(userId, r.id);
    return r;
}
/**
 * Sit down to watch a room — in its lobby or in the middle of a level, never in one with nobody left in
 * it. A watcher takes no seat: they are not counted when the room is full, nor when it is time to
 * start, and nothing they say reaches the players. Somebody who is already playing here and asks to
 * watch is simply back at their own seat. `isNew` is true when the audience grew.
 */
export function spectateRoom(code, userId, socketId, nickname, who = {}) {
    const r = getRoomByCode(code);
    if (!r || !r.players.some(p => p.connected))
        return null;
    const player = r.players.find(p => p.userId === userId);
    if (player) {
        player.socketId = socketId;
        player.connected = true;
        player.lastSeen = Date.now();
        userRoom.set(userId, r.id);
        return { room: r, isNew: false };
    }
    const there = r.spectators.find(w => w.userId === userId);
    if (there) {
        there.socketId = socketId;
        there.nickname = nickname.trim().slice(0, 24) || there.nickname;
        userRoom.set(userId, r.id);
        return { room: r, isNew: false };
    }
    if (r.spectators.length >= MAX_SPECTATORS)
        return null;
    r.spectators.push({
        userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Viewer', avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null, frame: who.frame ?? null,
    });
    userRoom.set(userId, r.id);
    return { room: r, isNew: true };
}
export const isWatcher = (r, userId) => r.spectators.some(w => w.userId === userId);
export const isPlayer = (r, userId) => r.players.some(p => p.userId === userId);
/** Walk out. The one who is left goes on — and is host, if the host was the one who went. */
export function leaveRoom(roomId, userId) {
    const r = rooms.get(roomId);
    if (!r)
        return null;
    if (userRoom.get(userId) === roomId)
        userRoom.delete(userId);
    // A watcher getting up changes nothing about the level.
    if (r.spectators.some(w => w.userId === userId)) {
        r.spectators = r.spectators.filter(w => w.userId !== userId);
        return r;
    }
    r.players = r.players.filter(p => p.userId !== userId);
    // Nobody left to play: the room is over, and anyone still watching it is told by the caller.
    if (r.players.length === 0) {
        closeRoom(r);
        return null;
    }
    if (r.hostId === userId)
        r.hostId = r.players[0].userId;
    // Whoever is left alone is Sensei again: a room of one is the start of a new one.
    if (r.status === 'lobby' && r.players.length === 1)
        r.players[0].role = 'sensei';
    return r;
}
/** Rooms with a free place that have not started: what the front door shows. */
export function listRooms() {
    return [...rooms.values()]
        .filter(r => isListed(r) && r.status === 'lobby' && r.players.length < MAX_PLAYERS)
        .map(r => ({ id: r.id, code: r.code, hostName: r.players.find(p => p.userId === r.hostId)?.nickname ?? '', level: r.level, playerCount: r.players.length, maxPlayers: MAX_PLAYERS }));
}
export function listWatchable() {
    return [...rooms.values()]
        .filter(r => isListed(r) && r.players.some(p => p.connected) && r.spectators.length < MAX_SPECTATORS)
        .map(r => ({
        id: r.id, code: r.code, hostName: r.players.find(p => p.userId === r.hostId)?.nickname ?? '', level: r.level, status: r.status,
        playerCount: r.players.length, maxPlayers: MAX_PLAYERS, spectatorCount: visibleWatchers(r.spectators).length, names: r.players.map(p => p.nickname),
    }));
}
/** The host chooses the level and who is who. Only before the start. */
export function setConfig(roomId, byUserId, cfg) {
    const r = rooms.get(roomId);
    if (!r || r.hostId !== byUserId || r.status !== 'lobby')
        return null;
    const lv = cleanLevel(cfg.level);
    if (lv !== null)
        r.level = lv;
    if (cfg.swap === true && r.players.length === 2)
        for (const p of r.players)
            p.role = p.role === 'sensei' ? 'yavela' : 'sensei';
    return r;
}
/**
 * The host starts a round: from the lobby, or — once the level has been played — straight on to the
 * next. It takes two, both on the line.
 */
export function startRound(roomId, byUserId, cfg = {}, now = Date.now()) {
    const r = rooms.get(roomId);
    if (!r || r.hostId !== byUserId)
        return null;
    if (r.players.length < MAX_PLAYERS || r.players.some(p => !p.connected))
        return null;
    const lv = cleanLevel(cfg.level);
    if (lv !== null)
        r.level = lv;
    r.status = 'playing';
    r.round += 1;
    r.startedAt = now;
    gameStarts(r);
    r.lastFull = {};
    return r;
}
/** The host takes everybody back to the lobby (to choose another level, or to wait for someone). */
export function backToLobby(roomId, byUserId) {
    const r = rooms.get(roomId);
    if (!r || r.hostId !== byUserId)
        return null;
    r.status = 'lobby';
    r.lastFull = {};
    return r;
}
/** The other seat, if there is one. */
export function peerOf(roomId, userId) {
    const r = rooms.get(roomId);
    return r?.players.find(p => p.userId !== userId) ?? null;
}
/** Back on a new socket after a drop or a reload: the same seat. */
export function resumeForUser(userId, socketId, now = Date.now()) {
    const r = roomOf(userId);
    // A watcher who dropped is not held a place (see disconnectSocket): they sit down again by the code.
    const p = r?.players.find(x => x.userId === userId);
    if (!r || !p) {
        userRoom.delete(userId);
        return null;
    }
    p.socketId = socketId;
    p.connected = true;
    p.lastSeen = now;
    return r;
}
/**
 * A connection went. In the lobby that is the same as leaving; in a round the seat is kept, for a
 * while, so that a phone that lost its network can come back to the very same level.
 */
export function disconnectSocket(socketId, now = Date.now()) {
    for (const r of rooms.values()) {
        // Somebody watching whose phone went is simply not watching any more.
        const w = r.spectators.find(x => x.socketId === socketId);
        if (w)
            return { roomId: r.id, room: leaveRoom(r.id, w.userId) };
        const p = r.players.find(x => x.socketId === socketId);
        if (!p)
            continue;
        if (r.status === 'lobby')
            return { roomId: r.id, room: leaveRoom(r.id, p.userId) };
        p.connected = false;
        p.lastSeen = now;
        return { roomId: r.id, room: r };
    }
    return null;
}
/** Give up the seats whose phones have been gone for too long. Returns the rooms that changed. */
export function sweepSeats(now = Date.now()) {
    const changed = [];
    for (const r of [...rooms.values()]) {
        const gone = r.players.filter(p => !p.connected && now - p.lastSeen > SEAT_GRACE_MS);
        if (!gone.length)
            continue;
        for (const p of gone)
            leaveRoom(r.id, p.userId);
        changed.push(r.id);
    }
    return changed;
}
// ── What a phone may say to the other ───────────────────────────────────────────
const lastRelay = new Map();
/** A phone is not heard more often than `gapMs` for each kind of thing it says. */
export function allowRelay(userId, kind, gapMs, now = Date.now()) {
    const key = `${userId}|${kind}`;
    const last = lastRelay.get(key) ?? 0;
    if (now - last < gapMs)
        return false;
    lastRelay.set(key, now);
    if (lastRelay.size > 400)
        for (const [k, t] of lastRelay)
            if (now - t > 60000)
                lastRelay.delete(k);
    return true;
}
/** What a player last said in full: kept for whoever sits down to watch later. Only a whole list is kept. */
export function rememberFull(roomId, role, sync) {
    const r = rooms.get(roomId);
    if (r && sync.full)
        r.lastFull[role] = sync;
}
/** The voice room of a Sensei room is named after it — the client and the token route both rely on this. */
export const senseiVoiceRoom = (roomId) => `sensei_${roomId}`;
/**
 * Who may be HEARD in a room's voice room: the two players. Somebody watching, or a stranger who knows
 * the room's id, gets a token that can only listen. Decided here, from who is actually in the room —
 * never from anything the asker says. Null for a room that is not a Sensei one.
 */
export function senseiVoiceRights(room, identity) {
    const prefix = senseiVoiceRoom('');
    if (!room.startsWith(prefix))
        return null;
    const r = rooms.get(room.slice(prefix.length));
    return { canPublish: !!r && r.players.some(p => p.userId === identity) };
}
const num = (v, lo, hi) => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const ints = (v, max) => (Array.isArray(v) ? v.slice(0, max).filter((n) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 1000000) : []);
/** Where he is and what he is doing, as a short list of numbers. Anything else is refused. */
export function cleanState(raw) {
    if (!Array.isArray(raw) || raw.length < 4 || raw.length > 12)
        return null;
    const out = [];
    for (const v of raw) {
        const n = num(v, -1e6, 1e6);
        if (n === null)
            return null;
        out.push(Math.round(n * 100) / 100);
    }
    return out;
}
/**
 * What one phone knows about the level, for the other: what was eaten, who was beaten, which blocks
 * are broken, which flags are up, the boss's strength, and — at the end — what it all came to. Every
 * list only ever grows, so the other phone can take it in any order, twice, or late.
 */
export function cleanSync(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const m = raw;
    const d = m.done && typeof m.done === 'object' ? m.done : null;
    const done = d
        ? {
            items: num(d.items, 0, 99999) ?? 0, gold: num(d.gold, 0, 99999) ?? 0, secrets: num(d.secrets, 0, 999) ?? 0, deaths: num(d.deaths, 0, 99999) ?? 0,
            time: num(d.time, 0, 1e6) ?? 0, capKept: d.capKept === true, legendary: d.legendary === true, role: d.role === 'yavela' ? 'yavela' : 'sensei',
        }
        : null;
    return {
        taken: ints(m.taken, 700), killed: ints(m.killed, 300), broken: ints(m.broken, 400), flags: ints(m.flags, 100), zones: ints(m.zones, 100),
        boss: num(m.boss, 0, 99) === null ? null : Math.floor(num(m.boss, 0, 99)), done, full: m.full === true,
    };
}
export function publicView(r, now = Date.now()) {
    return {
        id: r.id, code: r.code, status: r.status, hostId: r.hostId, level: r.level, round: r.round, serverNow: now,
        players: r.players.map(p => ({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, connected: p.connected, role: p.role })),
        // The owner who watches in stealth is not listed, nor counted anywhere (lib/stealth.ts) — they still get this state.
        spectators: visibleWatchers(r.spectators).map(w => ({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame })),
    };
}
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id) { const r = rooms.get(id); if (r)
    closeRoom(r); }
//# sourceMappingURL=senseiCoopService.js.map