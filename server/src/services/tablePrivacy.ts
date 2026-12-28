/**
 * Private rooms, the same in every table game (პირადი ოთახი).
 *
 * A table is public or private. A private table is never in a public list (open rooms, the watch list, quick join)
 * and nobody can watch it without the host letting them (`allowWatch`); it is joined with its code, with a friend's
 * invite (which carries the code) or with a direct link (which carries it too). The host may switch a table either
 * way at any time. A game's service only has to leave private tables out of the lists it makes (`isListed`) and
 * to make a table private from the start when its host asked for it (`bornPrivate`); the events and the guessing
 * guard are the kit's (lib/tablePrivacySockets.ts).
 *
 * A PRIVATE TABLE PAYS NOTHING: no XP, no King points or other ranking, no statistics, medals, records or play log,
 * no coins. Every award path asks `countsForRewards(table)`; privateRewards.test.ts fails for one that does not.
 *
 * Nothing here knows about sockets. Rooms are in memory only, so nothing here is stored.
 */

// ── The switch ──────────────────────────────────────────────────────────────────
// Private (closed) rooms are OFF in every game for now (owner's decision): whatever a phone asks, a room is made open
// and listed, without an error. To bring them back turn this on, and `PRIVATE_ROOMS_ENABLED` in client/src/lib/tablePrivacy.ts.

let privateRooms = false;
export const privateRoomsAllowed = (): boolean => privateRooms;
/** For the tests of private rooms. */
export function setPrivateRoomsAllowed(on: boolean): void { privateRooms = on; }

export interface PrivacyFields {
  /** Not in any public list; joined by code / invite / link only. */
  isPrivate?: boolean;
  /** A private table that may be watched by whoever has the code (never listed). */
  allowWatch?: boolean;
  /** Private at some moment since the game being played began — that game does not count (see `gameStarts`). */
  wasPrivate?: boolean;
}

/** The part of a table this needs: who runs it and who is at it (players as a list or by id, watchers as a list). */
export interface PrivacyTable extends PrivacyFields {
  id: string;
  hostId: string;
  code?: string;
  players?: unknown;
  spectators?: unknown;
  /** A watch party's people. */
  members?: unknown;
}

// ── What a private table pays: nothing ──────────────────────────────────────────

/** Where each kind of table keeps "closed": the kit's flag, mafia's and ჯოკერი's settings, poker's config (a password closes a room too). */
interface AnyTable extends PrivacyFields {
  settings?: unknown;
  config?: unknown;
}

/** Is this table closed right now? */
export function isClosed(table: object): boolean {
  const m = table as AnyTable;
  const s = m.settings as { isPrivate?: unknown; privateTable?: unknown; password?: unknown } | undefined;
  const c = m.config as { isPrivate?: unknown; password?: unknown } | undefined;
  return !!(m.isPrivate || s?.isPrivate || s?.privateTable || s?.password || c?.isPrivate || c?.password);
}

/** A new game starts at this table: from here on, what the table is (and becomes) decides whether it counts. */
export function gameStarts(table: object): void { (table as PrivacyFields).wasPrivate = isClosed(table); }

/**
 * THE check, for every award path: may the game at this table pay anything? Not if the table is closed, and not if it
 * was closed at any moment of this game — opening it just before the end changes nothing.
 */
export const countsForRewards = (table: object): boolean => !(table as PrivacyFields).wasPrivate && !isClosed(table);

/** Does this table belong in a public list — open rooms, the watch list, quick join, a hub feed? */
export const isListed = (m: PrivacyFields): boolean => !m.isPrivate;

const hasUser = (list: unknown, userId: string): boolean =>
  Array.isArray(list) ? list.some(p => p?.userId === userId) : !!list && typeof list === 'object' && !!(list as Record<string, unknown>)[userId];

/** Somebody at the table, as a player or a watcher. */
export const isMember = (m: PrivacyTable, userId: string): boolean => hasUser(m.players, userId) || hasUser(m.spectators, userId) || hasUser(m.members, userId);

/** May this person sit down to watch by the code? Anybody at a public table; at a private one, members and, if the host allows it, whoever has the code. */
export const mayWatchByCode = (m: PrivacyTable, userId: string): boolean => !m.isPrivate || !!m.allowWatch || isMember(m, userId);

/** What the host changes. A field left out stays. */
export interface PrivacyPatch { isPrivate?: unknown; allowWatch?: unknown }

/** The host (and only the host) switches the table. Whether anything was accepted. */
export function setPrivacy(m: PrivacyTable, byUserId: string, patch: PrivacyPatch): boolean {
  if (m.hostId !== byUserId) return false;
  // Remembered on both sides of the change: switching to public during a game does not bring the game back.
  if (isClosed(m)) m.wasPrivate = true;
  if (typeof patch?.isPrivate === 'boolean' && (privateRooms || !patch.isPrivate)) m.isPrivate = patch.isPrivate;
  if (typeof patch?.allowWatch === 'boolean') m.allowWatch = patch.allowWatch;
  if (!m.isPrivate) m.allowWatch = false;
  else m.wasPrivate = true;
  return true;
}

/** What a member is told about the table's privacy (the code goes to members only). */
export const privacyView = (m: PrivacyTable): { id: string; isPrivate: boolean; allowWatch: boolean; code: string | null } =>
  ({ id: m.id, isPrivate: !!m.isPrivate, allowWatch: !!m.isPrivate && !!m.allowWatch, code: m.code ?? null });

// ── A table made private from the start ─────────────────────────────────────────────

const PENDING_MS = 10_000;
const pending = new Map<string, number>();

/** The create event arrived (kit middleware): remember that this person's next table of this game is private (or not). */
export function markCreatePrivate(prefix: string, userId: string, on: boolean, now: number = Date.now()): void {
  const key = `${prefix}:${userId}`;
  if (on && privateRooms) pending.set(key, now + PENDING_MS); else pending.delete(key);
  if (pending.size > 500) for (const [k, t] of pending) if (t < now) pending.delete(k);
}

/** A game's createMatch spreads this into the new table: `{ isPrivate: true }` when its host asked for a private one. */
export function bornPrivate(prefix: string, hostId: string, now: number = Date.now()): { isPrivate?: true } {
  const key = `${prefix}:${hostId}`;
  const until = pending.get(key);
  if (until === undefined) return {};
  pending.delete(key);
  return until >= now && privateRooms ? { isPrivate: true } : {};
}

// ── Guessing codes ──────────────────────────────────────────────────────────────

export const CODE_TRIES = 5;
export const CODE_WINDOW_MS = 60_000;

/**
 * A code is six characters; somebody who tries many has to be slowed down. A *miss* (a code no table has) is counted
 * against whoever asked; after CODE_TRIES misses within the window they are refused until it has passed.
 */
export class CodeGuard {
  private misses = new Map<string, number[]>();
  constructor(private max: number = CODE_TRIES, private windowMs: number = CODE_WINDOW_MS) {}

  private recent(key: string, now: number): number[] {
    const list = (this.misses.get(key) ?? []).filter(t => now - t < this.windowMs);
    if (list.length) this.misses.set(key, list); else this.misses.delete(key);
    return list;
  }
  /** May this asker try a code now? */
  allowed(key: string, now: number = Date.now()): boolean { return this.recent(key, now).length < this.max; }
  /** They tried a code nobody has. */
  miss(key: string, now: number = Date.now()): void {
    const list = this.recent(key, now); list.push(now); this.misses.set(key, list);
    if (this.misses.size > 2000) for (const k of this.misses.keys()) this.recent(k, now);
  }
  forget(key: string): void { this.misses.delete(key); }
}

/** A code as people type it. */
export const normalizeCode = (raw: unknown): string => String(raw ?? '').trim().toUpperCase();

export const E_WRONG_CODE = 'არასწორი კოდი — ასეთი ოთახი ვერ მოიძებნა';
export const E_TOO_MANY = 'ძალიან ბევრი მცდელობა — სცადე ერთ წუთში';
export const E_NO_WATCH = 'ეს ოთახი პირადია — ყურება ჰოსტის ნებართვით შეიძლება';
export const E_HOST_ONLY = 'ამას მხოლოდ ჰოსტი ცვლის';
