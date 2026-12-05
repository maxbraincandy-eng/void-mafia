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

export const MAX_PLAYERS = 2;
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

export interface Room {
  id: string;
  code: string;
  hostId: string;
  status: Status;
  players: Seat[];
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

function prune(now: number): void {
  for (const r of rooms.values()) {
    if (now - r.createdAt > GC_MS) { rooms.delete(r.id); for (const p of r.players) if (userRoom.get(p.userId) === r.id) userRoom.delete(p.userId); }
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
    id: `sn_${now.toString(36)}${Math.random().toString(36).slice(2, 8)}`, code: newCode(), hostId: userId, status: 'lobby',
    players: [seat(userId, socketId, nickname, 'sensei', who, now)], level: cleanLevel(level) ?? 0, round: 0, createdAt: now, startedAt: 0,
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
  r.players.push(seat(userId, socketId, nickname, taken.has('yavela') ? 'sensei' : 'yavela', who, now));
  userRoom.set(userId, r.id);
  return r;
}

/** Walk out. The one who is left goes on — and is host, if the host was the one who went. */
export function leaveRoom(roomId: string, userId: string): Room | null {
  const r = rooms.get(roomId);
  if (!r) return null;
  if (userRoom.get(userId) === roomId) userRoom.delete(userId);
  r.players = r.players.filter(p => p.userId !== userId);
  if (r.players.length === 0) { rooms.delete(roomId); return null; }
  if (r.hostId === userId) r.hostId = r.players[0]!.userId;
  // Whoever is left alone is Sensei again: a room of one is the start of a new one.
  if (r.status === 'lobby' && r.players.length === 1) r.players[0]!.role = 'sensei';
  return r;
}

/** Rooms with a free place that have not started: what the front door shows. */
export function listRooms(): Array<{ id: string; code: string; hostName: string; level: number; playerCount: number; maxPlayers: number }> {
  return [...rooms.values()]
    .filter(r => r.status === 'lobby' && r.players.length < MAX_PLAYERS)
    .map(r => ({ id: r.id, code: r.code, hostName: r.players.find(p => p.userId === r.hostId)?.nickname ?? '', level: r.level, playerCount: r.players.length, maxPlayers: MAX_PLAYERS }));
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
  return r;
}

/** The host takes everybody back to the lobby (to choose another level, or to wait for someone). */
export function backToLobby(roomId: string, byUserId: string): Room | null {
  const r = rooms.get(roomId);
  if (!r || r.hostId !== byUserId) return null;
  r.status = 'lobby';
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
  serverNow: number;
}

export function publicView(r: Room, now: number = Date.now()): RoomView {
  return {
    id: r.id, code: r.code, status: r.status, hostId: r.hostId, level: r.level, round: r.round, serverNow: now,
    players: r.players.map(p => ({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, connected: p.connected, role: p.role })),
  };
}
