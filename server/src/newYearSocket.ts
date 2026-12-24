/** New Year over sockets: the calendar's boxes, and the server's clock for the countdown to midnight. */
import { calendarState, openBox } from './services/newYearCalendar.js';

type Sock = { on: (event: any, fn: (...a: any[]) => void) => void; emit: (event: any, ...a: any[]) => void; data: any };

export function registerNewYearHandlers(socket: Sock, deps: { ok: (data: unknown) => unknown; err: (message: string) => unknown }): void {
  const me = () => (socket.data?.profileId ? String(socket.data.profileId) : null);
  const reply = async (cb: unknown, fn: () => Promise<unknown>) => {
    if (typeof cb !== 'function') return;
    try { cb(deps.ok(await fn())); } catch (e: any) { cb(deps.err(e?.message ?? 'შეცდომა')); }
  };
  // the server's time: a phone's own clock may be minutes off, and midnight is one moment for everybody
  socket.on('ny:time', (cb: unknown) => { void reply(cb, async () => ({ now: Date.now() })); });
  socket.on('ny:calendar', (cb: unknown) => { void reply(cb, () => calendarState(me())); });
  socket.on('ny:open', (data: any, cb: unknown) => {
    void reply(cb, async () => {
      const id = me();
      if (!id) throw new Error('Not authenticated.');
      const r = await openBox(id, data?.day);
      if (!r.already) socket.emit('coins:updated', { coins: r.balance });
      return r;
    });
  });
}
