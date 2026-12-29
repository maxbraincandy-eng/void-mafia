import { isHiddenSocket } from './lib/stealth.js';
import { getAllRooms } from './services/roomService.js';
/** The prefixes of the games' socket rooms (see each game's ROOM helper). */
export const GAME_ROOM_PREFIXES = [
    'alias', 'auc', 'blackout', 'bx', 'ck', 'cn', 'deathrun', 'draw', 'gal', 'guess', 'ice', 'identity', 'jk', 'lies', 'lk', 'ld', 'one', 'gsp', 'mfn', 'bnk', 'court', 'ag', 'decode', 'ring', 'mine',
    'sensei', 'spyfall', 'vor', 'xm', 'tel', 'toko', 'trust', 'uno', 'wp', 'whosaid', 'www', 'yavela',
];
/**
 * Georgian titles for the prefixes (as in the Games hub / INVITABLE_GAMES). Prefixes of one game share a title
 * (`lk` and `ld` are both Ludo) and are merged where titles are shown.
 */
export const GAME_TITLES = {
    mafia: { title: 'მაფია', emoji: '🎭' }, alias: { title: 'ალიასი', emoji: '🗣' }, vor: { title: 'ვოროვსკოი ალიასი', emoji: '✯' }, auc: { title: 'მაფიის აუქციონი', emoji: '💰' },
    blackout: { title: 'ბლექაუთი', emoji: '🌑' }, bx: { title: 'ბალისტიქსი', emoji: '⚽' }, ck: { title: 'შაშკი', emoji: '⚪' },
    cn: { title: 'Codenames', emoji: '🔤' }, deathrun: { title: 'დეზრანი', emoji: '🏃' }, draw: { title: 'დახაზე & გამოიცანი', emoji: '🎨' },
    gal: { title: 'გალერეა', emoji: '🖼' }, guess: { title: 'გამოიცანი მოთამაშე', emoji: '🕵️' }, ice: { title: 'ყინულის ბიძგი', emoji: '🧊' },
    jk: { title: 'ჯოკერი', emoji: '🃏' }, lies: { title: 'ტყუილების ოსტატი', emoji: '🎭' }, lk: { title: 'ლუდო', emoji: '🎲' },
    ld: { title: 'ლუდო', emoji: '🎲' }, sensei: { title: 'სენსეის კუჭები', emoji: '🥟' }, spyfall: { title: 'ჯაშუში', emoji: '🕵️' },
    xm: { title: 'მაფია ჰოსტით', emoji: '🎬' }, tel: { title: 'გატეხილი ტელეფონი', emoji: '📞' }, toko: { title: 'თოკო და ქაშაყუნები', emoji: '🎣' },
    identity: { title: 'ვინ ვარ მე?', emoji: '🪪' },
    decode: { title: 'გაშიფრე', emoji: '🧩' },
    ring: { title: 'ბეჭედი', emoji: '💍' },
    mine: { title: 'ნაღმი', emoji: '💣' },
    trust: { title: 'ნდობა თუ ღალატი', emoji: '🤝' }, one: { title: 'აზაზელი', emoji: '😈' }, gsp: { title: 'ჭორიანი სოფელი', emoji: '🗣️' }, mfn: { title: 'მაფიის ღამე', emoji: '🌙' }, bnk: { title: 'ბუნკერი', emoji: '☢️' }, court: { title: 'სასამართლო', emoji: '⚖️' }, ag: { title: 'არისტოკრატები და გლეხები', emoji: '🌾' }, uno: { title: 'UNO', emoji: '🎴' }, wp: { title: 'ერთად ყურება', emoji: '📺' },
    whosaid: { title: 'ვინ თქვა?', emoji: '💬' }, www: { title: 'ვინ იქნება მილიონერი', emoji: '❓' }, yavela: { title: 'ყაველას თავგადასავალი', emoji: '🏆' },
};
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
/** A game's list event name -> the prefix its socket rooms (and the hub tile) use, where they differ. */
const LIST_PREFIX = { spy: 'spyfall', ws: 'whosaid', joker: 'jk', ludo: 'ld', checkers: 'ck' };
const openByPrefix = new Map();
/**
 * Every game broadcasts its PUBLIC list (`<prefix>:list_update`: private tables are never in it). The hub's "open tables" are
 * the rooms in the latest such list that are still gathering players and have somebody at them.
 */
export function noteList(event, payload) {
    if (!event.endsWith(':list_update'))
        return;
    const ev = event.slice(0, -':list_update'.length);
    const prefix = LIST_PREFIX[ev] ?? ev;
    const open = Array.isArray(payload) ? payload.filter((r) => r && (r.status === undefined || r.status === 'lobby' || r.status === 'waiting')) : [];
    const set = (p, n) => { if (n > 0)
        openByPrefix.set(p, n);
    else
        openByPrefix.delete(p); };
    // ვოროვსკოი ალიასი shares ალიასი's list but has its own tile.
    if (prefix === 'alias') {
        const vor = open.filter((r) => r.pack === 'vor').length;
        set('vor', vor);
        set('alias', open.length - vor);
    }
    else
        set(prefix, open.length);
    cache = null;
}
let cache = null;
/** The counts, cached 4 s: the Games hub and every moderator panel ask. */
export function getLiveCounts(io) {
    const now = Date.now();
    if (!cache || now - cache.at > 4000) {
        const data = countLive(io.sockets.adapter.rooms, isHiddenSocket);
        data.open = Object.fromEntries(openByPrefix);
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
    return cache.data;
}
/** Rows for the moderators' "alive now" tab: one per game (Ludo's two prefixes merged), busiest first, empty ones left out. */
export function liveRows(c) {
    const byTitle = new Map();
    for (const prefix of Object.keys({ ...c.people, ...c.tables })) {
        const people = c.people[prefix] ?? 0;
        const tables = c.tables[prefix] ?? 0;
        if (people <= 0 && tables <= 0)
            continue;
        const meta = GAME_TITLES[prefix] ?? { title: prefix, emoji: '🎮' };
        const row = byTitle.get(meta.title);
        if (row) {
            row.people += people;
            row.tables += tables;
        }
        else
            byTitle.set(meta.title, { prefix, title: meta.title, emoji: meta.emoji, people, tables });
    }
    return [...byTitle.values()].sort((a, b) => b.people - a.people || b.tables - a.tables || a.title.localeCompare(b.title));
}
export function registerGamesLive(io, socket) {
    socket.on('games:live', (cb) => {
        const reply = typeof cb === 'function' ? cb : () => { };
        reply({ ok: true, data: getLiveCounts(io) });
    });
}
//# sourceMappingURL=gamesLive.js.map