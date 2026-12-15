/**
 * Two small things every table has the same way: 😊 reactions (an emoji floating over the screen) and the
 * "somebody dropped" notice. Pure of sockets, so they can be tested; lib/tableSockets.ts wires them.
 */
import { visibleWatchers } from '../lib/stealth.js';
import type { Table } from './tableKit.js';

export const REACTIONS = ['👏', '🔥', '😮', '😂', '❤️', '🎉'] as const;
export const REACT_GAP_MS = 800;
export const DROP_WAIT_SEC = 15;

const lastAt = new WeakMap<object, Map<string, number>>();

/** The reaction to broadcast, or why not: 'bad' (not on the list), 'slow', 'hidden' (an unseen watcher), null (not at this table). */
export function reactSay(m: Table, userId: string, e: unknown, now: number = Date.now()): { u: string; e: string; name: string; at: number } | 'bad' | 'slow' | 'hidden' | null {
  const player = m.players.find(p => p.userId === userId);
  const watcher = m.spectators.find(s => s.userId === userId);
  if (!player && !watcher) return null;
  if (!player && visibleWatchers([watcher!]).length === 0) return 'hidden';
  if (typeof e !== 'string' || !(REACTIONS as readonly string[]).includes(e)) return 'bad';
  let g = lastAt.get(m); if (!g) { g = new Map(); lastAt.set(m, g); }
  const last = g.get(userId);
  if (last !== undefined && now - last < REACT_GAP_MS) return 'slow';
  g.set(userId, now);
  return { u: userId, e, name: (player ?? watcher)!.nickname, at: now };
}

/**
 * Tells the table once that a seated player dropped, and once that he is back (or the wait is over).
 * `check()` says whether the seat is still disconnected; `say(text|null)` shows / clears the notice.
 */
export class DropNotices {
  private open = new Map<string, ReturnType<typeof setInterval>>();
  constructor(private waitMs = DROP_WAIT_SEC * 1000, private pollMs = 1000) {}
  has(key: string): boolean { return this.open.has(key); }
  /** Returns false when this drop is already being reported. */
  drop(key: string, name: string, stillGone: () => boolean, say: (text: string | null) => void): boolean {
    if (this.open.has(key)) return false;
    say(`${name} გაითიშა — ველოდებით ${DROP_WAIT_SEC} წმ`);
    const t0 = Date.now();
    const iv = setInterval(() => {
      if (!stillGone() || Date.now() - t0 >= this.waitMs) { clearInterval(iv); this.open.delete(key); say(null); }
    }, this.pollMs);
    iv.unref?.();
    this.open.set(key, iv);
    return true;
  }
}
