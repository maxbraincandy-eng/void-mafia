/**
 * The owner's stealth (Mod Control → Stealth): Invisible Mode and Ghost Mode.
 *
 * It began as "appear offline" — the online count, friends' presence, "currently playing" — and it has to hold
 * wherever else a person shows: a table that lists who is watching, counts them, or announces that somebody sat
 * down to watch. Every such place asks here, so the answer is the same everywhere and one switch covers them all.
 *
 * This file knows nothing else about the app (no database, no sockets of its own), so the games and their tests
 * can ask without pulling the rest in. friendService re-exports the switches for the code that always used them.
 */

const invisible = new Set<string>();
const ghost = new Set<string>();
/** Admins and the owner can choose, each time they sit down to watch a table, whether the others see them there. */
const watchHidden = new Set<string>();

/** The owner's "Offline" status (Mod Control → Stealth): not online anywhere. Stored in players.appear_offline. It hides presence only. */
const offline = new Set<string>();
export function setOffline(profileId: string, on: boolean): void {
  if (on) offline.add(profileId); else offline.delete(profileId);
}
export function isOffline(profileId: string | null | undefined): boolean {
  return !!profileId && offline.has(profileId);
}
/** Not to be shown online, nor offered in any invite picker. */
export const appearsOffline = (profileId: string | null | undefined): boolean => isOffline(profileId) || isInvisible(profileId);

/**
 * The owner watching a private room (see ownerRooms.ts). Such a watcher is always unseen, whatever the switches say.
 * A record lasts as long as its table; it counts only while the person is a watcher there, so it ends when they leave
 * and holds again when they come back.
 */
export interface WatchRecord {
  /** Is this person at the table as a watcher right now? */
  present(): boolean;
  isPrivate(): boolean;
  /** Does the table still exist? */
  exists(): boolean;
  /** Came in while the room was private: stays unseen even if the host makes it public. */
  sticky?: boolean;
}
const records = new Map<string, Map<string, WatchRecord>>();

export function recordWatch(profileId: string, tableKey: string, record: WatchRecord): void {
  let m = records.get(profileId);
  if (!m) records.set(profileId, m = new Map());
  m.set(tableKey, { ...record, sticky: record.sticky || m.get(tableKey)?.sticky });
}
/** Was this person let into this private room to watch? */
export function hasWatchPass(profileId: string, tableKey: string): boolean {
  return !!records.get(profileId)?.get(tableKey)?.sticky;
}
export function isPrivateWatching(profileId: string | null | undefined): boolean {
  const m = profileId ? records.get(profileId) : undefined;
  if (!m) return false;
  let found = false;
  for (const [key, r] of m) {
    if (!r.exists()) { m.delete(key); continue; }
    if (!r.present()) continue;
    if (r.isPrivate()) r.sticky = true;
    if (r.sticky) found = true;
  }
  return found;
}
/** Not to be listed, counted or announced among the people at a table. */
export const isUnseen = (profileId: string | null | undefined): boolean =>
  isInvisible(profileId) || isWatchHidden(profileId) || isPrivateWatching(profileId);
/** May not do anything the players would see or hear: chat, reactions, wake-ups, the microphone. */
export const isSilenced = (profileId: string | null | undefined): boolean => isInvisible(profileId) || isPrivateWatching(profileId);

// ── What staff lists may show ─────────────────────────────────────────────────────────────────────────────────
// Moderators are "others" too: a hidden person is left out of every online list and table list they are shown.
/** Not to appear online to this member of staff (oneself is always shown to oneself). */
export const hiddenOnlineFrom = (profileId: string | null | undefined, viewerId: string): boolean =>
  profileId !== viewerId && appearsOffline(profileId);
/** Not to appear at a table in what this member of staff is shown. */
export const hiddenAtTableFrom = (profileId: string | null | undefined, viewerId: string): boolean =>
  profileId !== viewerId && (appearsOffline(profileId) || isUnseen(profileId));

export function setWatchHidden(profileId: string, on: boolean): void {
  if (on) watchHidden.add(profileId); else watchHidden.delete(profileId);
}
export function isWatchHidden(profileId: string | null | undefined): boolean {
  return !!profileId && watchHidden.has(profileId);
}

export function setInvisible(profileId: string, on: boolean): void {
  if (on) invisible.add(profileId); else invisible.delete(profileId);
}
export function isInvisible(profileId: string | null | undefined): boolean {
  return !!profileId && invisible.has(profileId);
}

/** Ghost Mode extends Invisible: enabling it forces invisible on (turning it off leaves invisible as it was). */
export function setGhost(profileId: string, on: boolean): void {
  if (on) { ghost.add(profileId); invisible.add(profileId); } else ghost.delete(profileId);
}
export function isGhost(profileId: string | null | undefined): boolean {
  return !!profileId && ghost.has(profileId);
}

/**
 * Of the people watching a table, those the others are allowed to see. The one who is watching in stealth is
 * left out of the list, out of the count and out of the "somebody sat down to watch" that follows from the list
 * — while they still get the table's screen and sound like any watcher.
 */
export function visibleWatchers<T extends { userId: string }>(list: readonly T[]): T[] {
  return list.filter(w => !isUnseen(w.userId));
}

// ── Games that keep their watchers as socket ids (UNO, Joker, Checkers, Ludo) ─────────────────────────────────
// They know only which sockets are watching, not whose: the owner of a socket is looked up when it is asked.

interface SocketLike { data?: { profileId?: string | null } }
interface ServerLike { sockets: { sockets: Map<string, SocketLike> } }
let server: ServerLike | null = null;

/** Hand over the socket server once, when it starts, so a socket id can be traced back to a profile. */
export function bindStealthIo(io: unknown): void { server = io as ServerLike; }

export function isHiddenSocket(socketId: string): boolean {
  const profileId = server?.sockets.sockets.get(socketId)?.data?.profileId;
  return isUnseen(profileId);
}
/** Of the sockets watching a table, those the others are allowed to count. */
export function visibleSocketIds(ids: readonly string[]): string[] {
  return ids.filter(id => !isHiddenSocket(id));
}

/** Tests only. */
export function _resetStealthForTests(): void { invisible.clear(); ghost.clear(); watchHidden.clear(); offline.clear(); records.clear(); server = null; }
