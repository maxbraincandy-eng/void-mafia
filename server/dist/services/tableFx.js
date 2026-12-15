/**
 * Two small things every table has the same way: 😊 reactions (an emoji floating over the screen) and the
 * "somebody dropped" notice. Pure of sockets, so they can be tested; lib/tableSockets.ts wires them.
 */
import { visibleWatchers } from '../lib/stealth.js';
export const REACTIONS = ['👏', '🔥', '😮', '😂', '❤️', '🎉'];
export const REACT_GAP_MS = 800;
export const DROP_WAIT_SEC = 15;
const lastAt = new WeakMap();
/** The reaction to broadcast, or why not: 'bad' (not on the list), 'slow', 'hidden' (an unseen watcher), null (not at this table). */
export function reactSay(m, userId, e, now = Date.now()) {
    const player = m.players.find(p => p.userId === userId);
    const watcher = m.spectators.find(s => s.userId === userId);
    if (!player && !watcher)
        return null;
    if (!player && visibleWatchers([watcher]).length === 0)
        return 'hidden';
    if (typeof e !== 'string' || !REACTIONS.includes(e))
        return 'bad';
    let g = lastAt.get(m);
    if (!g) {
        g = new Map();
        lastAt.set(m, g);
    }
    const last = g.get(userId);
    if (last !== undefined && now - last < REACT_GAP_MS)
        return 'slow';
    g.set(userId, now);
    return { u: userId, e, name: (player ?? watcher).nickname, at: now };
}
/**
 * Tells the table once that a seated player dropped, and once that he is back (or the wait is over).
 * `check()` says whether the seat is still disconnected; `say(text|null)` shows / clears the notice.
 */
export class DropNotices {
    constructor(waitMs = DROP_WAIT_SEC * 1000, pollMs = 1000) {
        this.waitMs = waitMs;
        this.pollMs = pollMs;
        this.open = new Map();
    }
    has(key) { return this.open.has(key); }
    /** Returns false when this drop is already being reported. */
    drop(key, name, stillGone, say) {
        if (this.open.has(key))
            return false;
        say(`${name} გაითიშა — ველოდებით ${DROP_WAIT_SEC} წმ`);
        const t0 = Date.now();
        const iv = setInterval(() => {
            if (!stillGone() || Date.now() - t0 >= this.waitMs) {
                clearInterval(iv);
                this.open.delete(key);
                say(null);
            }
        }, this.pollMs);
        iv.unref?.();
        this.open.set(key, iv);
        return true;
    }
}
//# sourceMappingURL=tableFx.js.map