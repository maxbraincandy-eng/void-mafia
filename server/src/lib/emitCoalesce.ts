/**
 * Many "the list changed" / "N people online" messages go to EVERY connected socket, and each join, leave or sign-in
 * sends one. When a restart or a busy evening brings everybody in at once that is N people × N messages — the server
 * and the phones choke, and every page feels stuck. Messages of the same kind that follow each other closely are merged
 * into one (the latest content wins), sent a moment later.
 */
type EmitFn = (event: string, ...args: any[]) => boolean;

export function coalesceEmit(
  emit: EmitFn, shouldCoalesce: (event: string) => boolean, windowMs = 600,
  timers: { set: typeof setTimeout; clear: typeof clearTimeout } = { set: setTimeout, clear: clearTimeout },
): EmitFn & { flushAll: () => void } {
  const pending = new Map<string, { args: any[]; timer: ReturnType<typeof setTimeout> }>();
  const send = (event: string) => { const p = pending.get(event); if (!p) return; pending.delete(event); emit(event, ...p.args); };
  const fn = ((event: string, ...args: any[]) => {
    if (!shouldCoalesce(event)) return emit(event, ...args);
    const cur = pending.get(event);
    if (cur) { cur.args = args; return true; }
    const timer = timers.set(() => send(event), windowMs);
    (timer as any)?.unref?.();
    pending.set(event, { args, timer });
    return true;
  }) as EmitFn & { flushAll: () => void };
  fn.flushAll = () => { for (const [ev, p] of [...pending]) { timers.clear(p.timer); send(ev); } };
  return fn;
}

export const isListEvent = (event: string): boolean => event === 'online:count' || event.endsWith(':list_update');
