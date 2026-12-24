/** New Year over sockets: the calendar's boxes, and the server's clock for the countdown to midnight. */
import { calendarState, openBox } from './services/newYearCalendar.js';
export function registerNewYearHandlers(socket, deps) {
    const me = () => (socket.data?.profileId ? String(socket.data.profileId) : null);
    const reply = async (cb, fn) => {
        if (typeof cb !== 'function')
            return;
        try {
            cb(deps.ok(await fn()));
        }
        catch (e) {
            cb(deps.err(e?.message ?? 'შეცდომა'));
        }
    };
    // the server's time: a phone's own clock may be minutes off, and midnight is one moment for everybody
    socket.on('ny:time', (cb) => { void reply(cb, async () => ({ now: Date.now() })); });
    socket.on('ny:calendar', (cb) => { void reply(cb, () => calendarState(me())); });
    socket.on('ny:open', (data, cb) => {
        void reply(cb, async () => {
            const id = me();
            if (!id)
                throw new Error('Not authenticated.');
            const r = await openBox(id, data?.day);
            if (!r.already)
                socket.emit('coins:updated', { coins: r.balance });
            return r;
        });
    });
}
//# sourceMappingURL=newYearSocket.js.map