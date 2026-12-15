/**
 * Many "the list changed" / "N people online" messages go to EVERY connected socket, and each join, leave or sign-in
 * sends one. When a restart or a busy evening brings everybody in at once that is N people × N messages — the server
 * and the phones choke, and every page feels stuck. Messages of the same kind that follow each other closely are merged
 * into one (the latest content wins), sent a moment later.
 */
type EmitFn = (event: string, ...args: any[]) => boolean;
export declare function coalesceEmit(emit: EmitFn, shouldCoalesce: (event: string) => boolean, windowMs?: number, timers?: {
    set: typeof setTimeout;
    clear: typeof clearTimeout;
}): EmitFn & {
    flushAll: () => void;
};
export declare const isListEvent: (event: string) => boolean;
export {};
//# sourceMappingURL=emitCoalesce.d.ts.map