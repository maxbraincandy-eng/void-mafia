import type { Table } from './tableKit.js';
export declare const REACTIONS: readonly ["👏", "🔥", "😮", "😂", "❤️", "🎉"];
export declare const REACT_GAP_MS = 800;
export declare const DROP_WAIT_SEC = 15;
/** The reaction to broadcast, or why not: 'bad' (not on the list), 'slow', 'hidden' (an unseen watcher), null (not at this table). */
export declare function reactSay(m: Table, userId: string, e: unknown, now?: number): {
    u: string;
    e: string;
    name: string;
    at: number;
} | 'bad' | 'slow' | 'hidden' | null;
/**
 * Tells the table once that a seated player dropped, and once that he is back (or the wait is over).
 * `check()` says whether the seat is still disconnected; `say(text|null)` shows / clears the notice.
 */
export declare class DropNotices {
    private waitMs;
    private pollMs;
    private open;
    constructor(waitMs?: number, pollMs?: number);
    has(key: string): boolean;
    /** Returns false when this drop is already being reported. */
    drop(key: string, name: string, stillGone: () => boolean, say: (text: string | null) => void): boolean;
}
//# sourceMappingURL=tableFx.d.ts.map