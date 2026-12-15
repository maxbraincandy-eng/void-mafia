export function coalesceEmit(emit, shouldCoalesce, windowMs = 600, timers = { set: setTimeout, clear: clearTimeout }) {
    const pending = new Map();
    const send = (event) => { const p = pending.get(event); if (!p)
        return; pending.delete(event); emit(event, ...p.args); };
    const fn = ((event, ...args) => {
        if (!shouldCoalesce(event))
            return emit(event, ...args);
        const cur = pending.get(event);
        if (cur) {
            cur.args = args;
            return true;
        }
        const timer = timers.set(() => send(event), windowMs);
        timer?.unref?.();
        pending.set(event, { args, timer });
        return true;
    });
    fn.flushAll = () => { for (const [ev, p] of [...pending]) {
        timers.clear(p.timer);
        send(ev);
    } };
    return fn;
}
export const isListEvent = (event) => event === 'online:count' || event.endsWith(':list_update');
//# sourceMappingURL=emitCoalesce.js.map