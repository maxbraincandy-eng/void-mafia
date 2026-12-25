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
export const SEAT_GRACE_MS = 90_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type Role = 'sensei' | 'yavela';
export type Status = 'lobby' | 'playing';

/** How someone looks. A guest has no profile, so nothing to show but a name. */
export interface Who { avatar?: string; avatarUrl?: string | null; frame?: string | null }

export interface Seat {
  userId: string;
  socketId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
  connected: boolean;
  role: Role;
  /** When this seat last had a phone on the line (for giving up a seat that was never taken back). */
  lastSeen: number;
}

/**
 * Somebody watching. Nothing about them is held for later: a phone that drops is simply not watching
 * any more, and walks back in through the front door if it wants to.
 */
export interface Watcher {
  userId: string;
  socketId: string;
  nickname: string;
  avatar: string;
  avatarUrl: string | null;
  frame: string | null;
}

export interface Room {
  id: string;
  code: string;
  /** პირადი ოთახი (services/tablePrivacy.ts). */
  isPrivate?: boolean;
  allowWatch?: boolean;
  hostId: string;
  status: Status;
  players: Seat[];
  /** Whoever is watching, in the order they sat down. */
  spectators: Watcher[];
  /**
   * The last whole list of what each player has done, as they said it. A watcher who sits down in the
   * middle of a level is given these at once, instead of seeing everything already eaten still there
   * until the next whole list comes round.
   */
  lastFull: Partial<Record<Role, Sync>>;
  /** 0 for 1-1 … 14 for 5-3. */
  level: number;
  /** Counts up with every start, so a phone can tell a new round from the one it is already in. */
  round: number;
  createdAt: number;
  startedAt: number;
}

const rooms = new Map<string, Room>();
/** The room a person is in. One at a time. */
const userRoom = new Map<string, string>();

export function _reset(): void { rooms.clear(); userRoom.clear(); lastRelay.clear(); }

function newCode(): string {
  for (;;) {
    let c = '';
    for (let i = 0; i < 6; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (![...rooms.values()].some(r => r.code === c)) return c;
  }
}

const cleanLevel = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < LEVEL_COUNT ? v : null);

/** The room is over: nobody is in it any more, players and watchers alike. */
function closeRoom(r: Room): void {
  rooms.delete(r.id);
  for (const p of r.players) if (userRoom.get(p.userId) === r.id) userRoom.delete(p.userId);
  for (const w of r.spectators) if (userRoom.get(w.userId) === r.id) userRoom.delete(w.userId);
}

function prune(now: number): void {
  for (const r of rooms.values()) {
    if (now - r.createdAt > GC_MS) closeRoom(r);
  }
}

function seat(userId: string, socketId: string, nickname: string, role: Role, who: Who, now: number): Seat {
  return {
    userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Player', avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null,
    frame: who.frame ?? null, connected: true, role, lastSeen: now,
  };
}

// ── Rooms ───────────────────────────────────────────────────────────────────────

export function getRoom(id: string): Room | null { return rooms.get(id) ?? null; }
export function getRoomByCode(code: string): Room | null {
  const c = code.trim().toUpperCase();
  for (const r of rooms.values()) if (r.code === c) return r;
  return null;
}
export function roomOf(userId: string): Room | null {
  const id = userRoom.get(userId);
  return id ? rooms.get(id) ?? null : null;
}

export function createRoom(userId: string, socketId: string, nickname: string, who: Who = {}, level: unknown = 0, now: number = Date.now()): Room {
  prune(now);
  const r: Room = {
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
export function joinRoom(code: string, userId: string, socketId: string, nickname: string, who: Who = {}, now: number = Date.now()): Room | null {
  const r = getRoomByCode(code);
  if (!r) return null;
  const there = r.players.find(p => p.userId === userId);
  if (there) { there.socketId = socketId; there.connected = true; there.lastSeen = now; userRoom.set(userId, r.id); return r; }
  if (r.status !== 'lobby' || r.players.length >= MAX_PLAYERS) return null;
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
export function spectateRoom(code: string, userId: string, socketId: string, nickname: string, who: Who = {}): { room: Room; isNew: boolean } | null {
  const r = getRoomByCode(code);
  if (!r || !r.players.some(p => p.connected)) return null;
  const player = r.players.find(p => p.userId === userId);
  if (player) { player.socketId = socketId; player.connected = true; player.lastSeen = Date.now(); userRoom.set(userId, r.id); return { room: r, isNew: false }; }
  const there = r.spectators.find(w => w.userId === userId);
  if (there) { there.socketId = socketId; there.nickname = nickname.trim().slice(0, 24) || there.nickname; userRoom.set(userId, r.id); return { room: r, isNew: false }; }
  if (r.spectators.length >= MAX_SPECTATORS) return null;
  r.spectators.push({
    userId, socketId, nickname: nickname.trim().slice(0, 24) || 'Viewer', avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null, frame: who.frame ?? null,
  });
  userRoom.set(userId, r.id);
  return { room: r, isNew: true };
}

export const isWatcher = (r: Room, userId: string): boolean => r.spectators.some(w => w.userId === userId);
export const isPlayer = (r: Room, userId: string): boolean => r.players.some(p => p.userId === userId);

/** Walk out. The one who is left goes on — and is host, if the host was the one who went. */
export function leaveRoom(roomId: string, userId: string): Room | null {
  const r = rooms.get(roomId);
  if (!r) return null;
  if (userRoom.get(userId) === roomId) userRoom.delete(userId);
  // A watcher getting up changes nothing about the level.
  if (r.spectators.some(w => w.userId === userId)) { r.spectators = r.spectators.filter(w => w.userId !== userId); return r; }
  r.players = r.players.filter(p => p.userId !== userId);
  // Nobody left to play: the room is over, and anyone still watching it is told by the caller.
  if (r.players.length === 0) { closeRoom(r); return null; }
  if (r.hostId === userId) r.hostId = r.players[0]!.userId;
  // Whoever is left alone is Sensei again: a room of one is the start of a new one.
  if (r.status === 'lobby' && r.players.length === 1) r.players[0]!.role = 'sensei';
  return r;
}

/** Rooms with a free place that have not started: what the front door shows. */
export function listRooms(): Array<{ id: string; code: string; hostName: string; level: number; playerCount: number; maxPlayers: number }> {
  return [...rooms.values()]
    .filter(r => isListed(r) && r.status === 'lobby' && r.players.length < MAX_PLAYERS)
    .map(r => ({ id: r.id, code: r.code, hostName: r.players.find(p => p.userId === r.hostId)?.nickname ?? '', level: r.level, playerCount: r.players.length, maxPlayers: MAX_PLAYERS }));
}

/** Rooms somebody can sit down to watch: any with a player still on the line, in the lobby or in a level. */
export interface WatchItem { id: string; code: string; hostName: string; level: number; status: Status; playerCount: number; maxPlayers: number; spectatorCount: number; names: string[] }
export function listWatchable(): WatchItem[] {
  return [...rooms.values()]
    .filter(r => isListed(r) && r.players.some(p => p.connected) && r.spectators.length < MAX_SPECTATORS)
    .map(r => ({
      id: r.id, code: r.code, hostName: r.players.find(p => p.userId === r.hostId)?.nickname ?? '', level: r.level, status: r.status,
      playerCount: r.players.length, maxPlayers: MAX_PLAYERS, spectatorCount: visibleWatchers(r.spectators).length, names: r.players.map(p => p.nickname),
    }));
}

/** The host chooses the level and who is who. Only before the start. */
export function setConfig(roomId: string, byUserId: string, cfg: { level?: unknown; swap?: unknown }): Room | null {
  const r = rooms.get(roomId);
  if (!r || r.hostId !== byUserId || r.status !== 'lobby') return null;
  const lv = cleanLevel(cfg.level);
  if (lv !== null) r.level = lv;
  if (cfg.swap === true && r.players.length === 2) for (const p of r.players) p.role = p.role === 'sensei' ? 'yavela' : 'sensei';
  return r;
}

/**
 * The host starts a round: from the lobby, or — once the level has been played — straight on to the
 * next. It takes two, both on the line.
 */
export function startRound(roomId: string, byUserId: string, cfg: { level?: unknown } = {}, now: number = Date.now()): Room | null {
  const r = rooms.get(roomId);
  if (!r || r.hostId !== byUserId) return null;
  if (r.players.length < MAX_PLAYERS || r.players.some(p => !p.connected)) return null;
  const lv = cleanLevel(cfg.level);
  if (lv !== null) r.level = lv;
  r.status = 'playing';
  r.round += 1;
  r.startedAt = now;
  gameStarts(r);
  r.lastFull = {};
  return r;
}

/** The host takes everybody back to the lobby (to choose another level, or to wait for someone). */
export function backToLobby(roomId: string, byUserId: string): Room | null {
  const r = rooms.get(roomId);
  if (!r || r.hostId !== byUserId) return null;
  r.status = 'lobby';
  r.lastFull = {};
  return r;
}

/** The other seat, if there is one. */
export function peerOf(roomId: string, userId: string): Seat | null {
  const r = rooms.get(roomId);
  return r?.players.find(p => p.userId !== userId) ?? null;
}

/** Back on a new socket after a drop or a reload: the same seat. */
export function resumeForUser(userId: string, socketId: string, now: number = Date.now()): Room | null {
  const r = roomOf(userId);
  // A watcher who dropped is not held a place (see disconnectSocket): they sit down again by the code.
  const p = r?.players.find(x => x.userId === userId);
  if (!r || !p) { userRoom.delete(userId); return null; }
  p.socketId = socketId;
  p.connected = true;
  p.lastSeen = now;
  return r;
}

/**
 * A connection went. In the lobby that is the same as leaving; in a round the seat is kept, for a
 * while, so that a phone that lost its network can come back to the very same level.
 */
export function disconnectSocket(socketId: string, now: number = Date.now()): { roomId: string; room: Room | null } | null {
  for (const r of rooms.values()) {
    // Somebody watching whose phone went is simply not watching any more.
    const w = r.spectators.find(x => x.socketId === socketId);
    if (w) return { roomId: r.id, room: leaveRoom(r.id, w.userId) };
    const p = r.players.find(x => x.socketId === socketId);
    if (!p) continue;
    if (r.status === 'lobby') return { roomId: r.id, room: leaveRoom(r.id, p.userId) };
    p.connected = false;
    p.lastSeen = now;
    return { roomId: r.id, room: r };
  }
  return null;
}

/** Give up the seats whose phones have been gone for too long. Returns the rooms that changed. */
export function sweepSeats(now: number = Date.now()): string[] {
  const changed: string[] = [];
  for (const r of [...rooms.values()]) {
    const gone = r.players.filter(p => !p.connected && now - p.lastSeen > SEAT_GRACE_MS);
    if (!gone.length) continue;
    for (const p of gone) leaveRoom(r.id, p.userId);
    changed.push(r.id);
  }
  return changed;
}

// ── What a phone may say to the other ───────────────────────────────────────────

const lastRelay = new Map<string, number>();
/** A phone is not heard more often than `gapMs` for each kind of thing it says. */
export function allowRelay(userId: string, kind: string, gapMs: number, now: number = Date.now()): boolean {
  const key = `${userId}|${kind}`;
  const last = lastRelay.get(key) ?? 0;
  if (now - last < gapMs) return false;
  lastRelay.set(key, now);
  if (lastRelay.size > 400) for (const [k, t] of lastRelay) if (now - t > 60_000) lastRelay.delete(k);
  return true;
}

/** What a player last said in full: kept for whoever sits down to watch later. Only a whole list is kept. */
export function rememberFull(roomId: string, role: Role, sync: Sync): void {
  const r = rooms.get(roomId);
  if (r && sync.full) r.lastFull[role] = sync;
}

/** The voice room of a Sensei room is named after it — the client and the token route both rely on this. */
export const senseiVoiceRoom = (roomId: string): string => `sensei_${roomId}`;

/**
 * Who may be HEARD in a room's voice room: the two players. Somebody watching, or a stranger who knows
 * the room's id, gets a token that can only listen. Decided here, from who is actually in the room —
 * never from anything the asker says. Null for a room that is not a Sensei one.
 */
export function senseiVoiceRights(room: string, identity: string): { canPublish: boolean } | null {
  const prefix = senseiVoiceRoom('');
  if (!room.startsWith(prefix)) return null;
  const r = rooms.get(room.slice(prefix.length));
  return { canPublish: !!r && r.players.some(p => p.userId === identity) };
}

const num = (v: unknown, lo: number, hi: number): number | null => (typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : null);
const ints = (v: unknown, max: number): number[] => (Array.isArray(v) ? v.slice(0, max).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < 1_000_000) : []);

/** Where he is and what he is doing, as a short list of numbers. Anything else is refused. */
export function cleanState(raw: unknown): number[] | null {
  if (!Array.isArray(raw) || raw.length < 4 || raw.length > 12) return null;
  const out: number[] = [];
  for (const v of raw) { const n = num(v, -1e6, 1e6); if (n === null) return null; out.push(Math.round(n * 100) / 100); }
  return out;
}

export interface Tally { items: number; gold: number; secrets: number; deaths: number; time: number; capKept: boolean; legendary: boolean; role: Role }
export interface Sync {
  taken: number[]; killed: number[]; broken: number[]; flags: number[]; zones: number[];
  boss: number | null; done: Tally | null; full: boolean;
}

/**
 * What one phone knows about the level, for the other: what was eaten, who was beaten, which blocks
 * are broken, which flags are up, the boss's strength, and — at the end — what it all came to. Every
 * list only ever grows, so the other phone can take it in any order, twice, or late.
 */
export function cleanSync(raw: unknown): Sync | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const d = m.done && typeof m.done === 'object' ? (m.done as Record<string, unknown>) : null;
  const done: Tally | null = d
    ? {
        items: num(d.items, 0, 99999) ?? 0, gold: num(d.gold, 0, 99999) ?? 0, secrets: num(d.secrets, 0, 999) ?? 0, deaths: num(d.deaths, 0, 99999) ?? 0,
        time: num(d.time, 0, 1e6) ?? 0, capKept: d.capKept === true, legendary: d.legendary === true, role: d.role === 'yavela' ? 'yavela' : 'sensei',
      }
    : null;
  return {
    taken: ints(m.taken, 700), killed: ints(m.killed, 300), broken: ints(m.broken, 400), flags: ints(m.flags, 100), zones: ints(m.zones, 100),
    boss: num(m.boss, 0, 99) === null ? null : Math.floor(num(m.boss, 0, 99)!), done, full: m.full === true,
  };
}

// ── What is sent to the screens ─────────────────────────────────────────────────

export interface RoomView {
  id: string; code: string; status: Status; hostId: string; level: number; round: number;
  players: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; connected: boolean; role: Role }>;
  /** Everybody is shown who is watching, the players above all. */
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  serverNow: number;
}

export function publicView(r: Room, now: number = Date.now()): RoomView {
  return {
    id: r.id, code: r.code, status: r.status, hostId: r.hostId, level: r.level, round: r.round, serverNow: now,
    players: r.players.map(p => ({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, connected: p.connected, role: p.role })),
    // The owner who watches in stealth is not listed, nor counted anywhere (lib/stealth.ts) — they still get this state.
    spectators: visibleWatchers(r.spectators).map(w => ({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame })),
  };
}

/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export function removeMatch(id: string): void { const r = rooms.get(id); if (r) closeRoom(r); }
