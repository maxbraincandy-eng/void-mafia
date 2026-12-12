import { isHiddenSocket } from './lib/stealth.js';
import { getAllRooms } from './services/roomService.js';
/** The prefixes of the games' socket rooms (see each game's ROOM helper). */
export const GAME_ROOM_PREFIXES = [
    'alias', 'auc', 'blackout', 'bx', 'ck', 'cn', 'deathrun', 'draw', 'gal', 'guess', 'ice', 'jk', 'lies', 'lk', 'ld',
    'sensei', 'spyfall', 'xm', 'tel', 'toko', 'trust', 'uno', 'wp', 'whosaid', 'www', 'yavela',
];
/** Count the sockets in the rooms `prefix:*`. A socket in two rooms of one game counts once. */
export function countLive(rooms, hidden = () => false) {
    const prefixes = new Set(GAME_ROOM_PREFIXES);
    const seen = {};
    const tables = {};
    for (const [name, sids] of rooms) {
        const i = name.indexOf(':');
        if (i <= 0)
            continue;
        const prefix = name.slice(0, i);
        if (!prefixes.has(prefix))
            continue;
        const visible = [...sids].filter(s => !hidden(s));
        if (visible.length === 0)
            continue;
        tables[prefix] = (tables[prefix] ?? 0) + 1;
        const set = (seen[prefix] ?? (seen[prefix] = new Set()));
        for (const s of visible)
            set.add(s);
    }
    const people = {};
    for (const [p, set] of Object.entries(seen))
        people[p] = set.size;
    return { people, tables };
}
let cache = null;
export function registerGamesLive(io, socket) {
    socket.on('games:live', (cb) => {
        const reply = typeof cb === 'function' ? cb : () => { };
        const now = Date.now();
        if (!cache || now - cache.at > 4000) {
            const data = countLive(io.sockets.adapter.rooms, isHiddenSocket);
            // Classic mafia: people sitting in rooms, bots and the empty not counted.
            try {
                const rooms = getAllRooms();
                const live = rooms.map(r => [...r.players.values()].filter(p => !p.isBot && !!p.socketId && !p.isSpectator).length);
                data.people.mafia = live.reduce((a, b) => a + b, 0);
                data.tables.mafia = live.filter(n => n > 0).length;
            }
            catch { /* the count is a nicety */ }
            cache = { at: now, data };
        }
        reply({ ok: true, data: cache.data });
    });
}
//# sourceMappingURL=gamesLive.js.map