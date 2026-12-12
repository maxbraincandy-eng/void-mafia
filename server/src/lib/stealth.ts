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
  return list.filter(w => !invisible.has(w.userId) && !watchHidden.has(w.userId));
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
  return !!profileId && (invisible.has(profileId) || watchHidden.has(profileId));
}
/** Of the sockets watching a table, those the others are allowed to count. */
export function visibleSocketIds(ids: readonly string[]): string[] {
  return ids.filter(id => !isHiddenSocket(id));
}

/** Tests only. */
export function _resetStealthForTests(): void { invisible.clear(); ghost.clear(); watchHidden.clear(); server = null; }
