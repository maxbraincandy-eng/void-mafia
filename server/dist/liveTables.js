import { ok, err } from './types/index.js';
import { sql } from './db.js';
import { getPlayer } from './services/playerService.js';
import { addModLog } from './services/moderationService.js';
import { appearsOffline, isUnseen } from './lib/stealth.js';
import { GAME_TITLES } from './gamesLive.js';
import { getAllRooms, getRoom } from './services/roomService.js';
import { listLive, endLive, roomFor } from './services/liveService.js';
import { pokerService } from './poker/poker.js';
import * as alias from './services/aliasService.js';
import * as auc from './services/aucService.js';
import * as blackout from './services/blackoutService.js';
import * as bx from './services/bxService.js';
import * as checkers from './services/checkersService.js';
import * as cn from './services/codenamesService.js';
import * as deathrun from './services/deathrunService.js';
import * as draw from './services/drawService.js';
import * as gal from './services/galService.js';
import * as guess from './services/guessService.js';
import * as ice from './services/iceService.js';
import * as identity from './services/identityService.js';
import * as decode from './services/decodeService.js';
import * as ring from './services/ringService.js';
import * as mine from './services/mineService.js';
import * as joker from './services/jokerService.js';
import * as lies from './services/liesService.js';
import * as lk from './services/lkService.js';
import * as ludo from './services/ludoService.js';
import * as one from './services/oneService.js';
import * as gsp from './services/gspService.js';
import * as mfn from './services/mfnService.js';
import * as bnk from './services/bnkService.js';
import * as court from './services/courtService.js';
import * as ag from './services/agService.js';
import * as sensei from './services/senseiCoopService.js';
import * as spyfall from './services/spyfallService.js';
import * as xm from './services/sxvaMafiaService.js';
import * as tel from './services/telService.js';
import * as toko from './services/tokoService.js';
import * as trust from './services/trustService.js';
import * as uno from './services/unoService.js';
import * as wp from './services/watchPartyService.js';
import * as whosaid from './services/whoSaidService.js';
import * as www from './services/wwwService.js';
import * as yavela from './services/yavelaService.js';
import { toListItem as jokerListItem } from './joker.js';
import { broadcastHostedState, broadcastHostedList } from './sxvaMafia.js';
export const CLOSED_TEXT = 'ადმინისტრაციამ მაგიდა დახურა';
/**
 * The shared shape: the players' screens are told they are out (`<game>:kicked` / `:gone`, which each store already
 * answers by leaving the table), the match is deleted, the open list is sent again. Games with no such event are
 * left by the client on `owner:table_closed`.
 */
function simple(game, svc, opts = {}) {
    const event = opts.event === undefined ? 'kicked' : opts.event;
    return {
        game, get: id => svc.getMatch(id) ?? null, watch: opts.watch !== false,
        close(io, id, to) {
            if (event && to.length)
                io.to(to).emit(`${game}:${event}`, event === 'gone' ? { id } : { by: 'staff' });
            svc.removeMatch(id);
            if (svc.listMatches)
                io.emit(`${game}:list_update`, svc.listMatches());
        },
    };
}
const aliasTable = simple('alias', alias);
/** Keyed by the prefix of the game's socket rooms (`<prefix>:<tableId>`); classic mafia has its own rooms. */
export const TABLE_ADAPTERS = {
    mafia: {
        game: 'mafia', watch: true, get: id => getRoom(id) ?? null,
        close: (_io, id, _to, deps) => deps.closeClassic(id, CLOSED_TEXT),
    },
    alias: aliasTable, vor: aliasTable,
    auc: simple('auc', auc), bx: simple('bx', bx), gal: simple('gal', gal), guess: simple('guess', guess), ice: simple('ice', ice),
    lies: simple('lies', lies), lk: simple('lk', lk), one: simple('one', one), gsp: simple('gsp', gsp), mfn: simple('mfn', mfn),
    bnk: simple('bnk', bnk), court: simple('court', court), ag: simple('ag', ag), tel: simple('tel', tel), toko: simple('toko', toko),
    trust: simple('trust', trust), identity: simple('identity', identity), decode: simple('decode', decode), ring: simple('ring', ring), mine: simple('mine', mine), www: simple('www', www), cn: simple('cn', cn), draw: simple('draw', draw), spyfall: simple('spy', spyfall),
    sensei: simple('sensei', { getMatch: sensei.getRoom, removeMatch: sensei.removeMatch, listMatches: sensei.listRooms }, { event: 'gone' }),
    yavela: simple('yavela', yavela, { event: 'gone' }),
    uno: simple('uno', uno, { event: null }),
    blackout: simple('blackout', blackout, { watch: false, event: null }),
    deathrun: simple('deathrun', deathrun, { watch: false, event: null }),
    whosaid: simple('ws', whosaid, { watch: false, event: null }),
    wp: simple('wp', { getMatch: wp.getMatch, removeMatch: wp.dissolve, listMatches: wp.listMatches }, { watch: false, event: null }),
    // The older Ludo and checkers: the app has no watch screen for them.
    ld: simple('ld', { getMatch: ludo.getMatch, removeMatch: ludo.removeMatch }, { watch: false, event: null }),
    ck: simple('ck', { getMatch: checkers.getMatch, removeMatch: checkers.deleteMatch }, { watch: false, event: null }),
    jk: {
        game: 'joker', watch: true, get: id => joker.getMatch(id) ?? null,
        close(io, id) { joker.deleteMatch(id); io.emit('joker:list_update', joker.getOpenMatches().map(jokerListItem)); },
    },
    xm: {
        game: 'xm', watch: true, get: id => xm.getMatch(id),
        close(io, id) {
            // Hosted mafia has its own "the table is dissolved" screen: send that, then forget the table.
            if (xm.dissolveMatch(id, ''))
                broadcastHostedState(io, id);
            xm.removeMatch(id);
            broadcastHostedList(io);
        },
    },
    poker: {
        game: 'poker', watch: true,
        get: id => { const t = pokerService()?.getTable(id); return t && t.status !== 'closed' ? t : null; },
        close(_io, id) { const s = pokerService(); const t = s?.getTable(id); if (s && t)
            s.closeTable(t, 'closed_by_owner'); },
    },
};
/** Socket rooms where people hang out without a table: listed, but not watched or closed from here. */
export const HANGOUT_ROOMS = {
    lounge: 'ლაუნჯი', space: 'ვირტუალური სივრცე', world: 'სამყარო', backrooms: 'Backrooms', event: 'ღონისძიება',
};
const opened = new Map();
const tracked = new WeakSet();
/** When each socket room appeared, for "how long" (tables that keep no start time of their own). */
export function trackTableAges(io) {
    if (tracked.has(io))
        return;
    tracked.add(io);
    io.of('/').adapter.on('create-room', (room) => { if (room.includes(':'))
        opened.set(room, Date.now()); });
    io.of('/').adapter.on('delete-room', (room) => { opened.delete(room); });
}
const listOf = (v) => Array.isArray(v) ? v : v instanceof Map ? [...v.values()] : v && typeof v === 'object' ? Object.values(v).filter(Boolean) : [];
const LOBBY = new Set(['lobby', 'waiting', 'open']);
const OVER = new Set(['finished', 'results', 'over', 'closed', 'game_over', 'ended']);
export function stateOf(m) {
    const s = String(m?.status ?? m?.phase ?? '');
    return LOBBY.has(s) ? 'lobby' : OVER.has(s) ? 'over' : 'playing';
}
const isPrivate = (m) => !!(m?.isPrivate || m?.settings?.privateTable || m?.settings?.isPrivate || m?.config?.isPrivate || m?.config?.password);
const pidOf = (io, sid) => io.sockets.sockets.get(sid)?.data?.profileId ?? null;
/** Every `<prefix>:<id>` (and `<prefix>:<id>:w`) socket room, one entry per table. */
function socketTables(io) {
    const out = new Map();
    for (const [room, sids] of io.sockets.adapter.rooms) {
        const x = /^([a-z]+):([^:]+)(:.*)?$/.exec(room);
        if (!x)
            continue;
        const key = `${x[1]}:${x[2]}`;
        let t = out.get(key);
        if (!t)
            out.set(key, t = { prefix: x[1], id: x[2], rooms: [], sids: new Set() });
        t.rooms.push(room);
        for (const s of sids)
            t.sids.add(s);
    }
    return out;
}
/** The seats of any game's table, read from whichever shape the game keeps them in. */
function seated(io, prefix, m) {
    const out = [];
    const list = listOf(prefix === 'xm' ? m.seats : m.players ?? m.seats ?? m.members);
    for (const p of list) {
        if (p.isSpectator || p.left)
            continue;
        const id = String(p.userId ?? p.player?.playerId ?? p.profileId ?? p.id ?? p.socketId ?? '');
        const socketId = p.socketId ?? null;
        out.push({
            key: id, profileId: p.profileId ?? p.userId ?? p.player?.playerId ?? null, socketId,
            name: String(p.nickname ?? p.name ?? p.player?.name ?? '—'),
            connected: p.connected ?? p.isConnected ?? (!!socketId && io.sockets.sockets.has(socketId)),
            host: id === m.hostId || !!p.isHost,
            bot: !!(p.bot || p.isBot || p.player?.isBot) || id.startsWith('bot:'),
        });
    }
    // Hosted mafia's host sits apart from the seats.
    if (prefix === 'xm' && m.hostId && !m.hostLeft) {
        out.unshift({ key: m.hostId, profileId: m.hostId, socketId: m.hostSocketId ?? null, name: String(m.hostName ?? '—'), connected: !!m.hostConnected, host: true, bot: false });
    }
    return out;
}
export async function liveTables(io, viewerId) {
    // The person asking, watching unseen, and anybody else who watches unseen are not listed (lib/stealth.ts).
    const hiddenWatcher = (pid) => !!pid && (isUnseen(pid) || (pid !== viewerId && appearsOffline(pid)));
    const found = socketTables(io);
    for (const r of getAllRooms())
        if (!found.has(`mafia:${r.id}`))
            found.set(`mafia:${r.id}`, { prefix: 'mafia', id: r.id, rooms: [], sids: new Set() });
    const tables = [];
    const unnamed = [];
    for (const [key, raw] of found) {
        const adapter = TABLE_ADAPTERS[raw.prefix];
        const m = adapter?.get(raw.id);
        if (!adapter || !m)
            continue;
        const all = seated(io, raw.prefix, m);
        const people = all.filter(p => !p.bot);
        const ids = new Set(people.flatMap(p => [p.key, p.profileId, p.socketId].filter(Boolean)));
        const watchers = [];
        const extra = [];
        const nameIn = new Map(listOf(m.spectators).concat(listOf(m.players).filter(p => p.isSpectator))
            .map(s => [String(s.userId ?? s.profileId ?? s.id), String(s.nickname ?? s.name ?? '')]));
        const seen = new Set();
        const sids = raw.prefix === 'mafia' ? listOf(m.players).filter(p => p.isSpectator && p.socketId).map(p => p.socketId) : [...raw.sids];
        for (const sid of sids) {
            if (!io.sockets.sockets.has(sid))
                continue;
            const pid = pidOf(io, sid) ?? sid;
            if (ids.has(pid) || ids.has(sid) || seen.has(pid) || hiddenWatcher(pid))
                continue;
            seen.add(pid);
            const name = nameIn.get(pid);
            if (name)
                watchers.push(name);
            else
                extra.push(pid);
        }
        if (!people.some(p => p.connected) && !watchers.length && !extra.length)
            continue;
        const meta = GAME_TITLES[raw.prefix] ?? (raw.prefix === 'poker' ? { title: 'პოკერი', emoji: '♠️' } : { title: raw.prefix, emoji: '🎮' });
        const table = {
            prefix: raw.prefix, game: adapter.game, id: raw.id, title: meta.title, emoji: meta.emoji,
            code: m.code ? String(m.code) : null,
            name: (m.config?.name ?? m.title ?? m.name ?? null),
            host: people.find(p => p.host)?.name ?? m.hostName ?? people[0]?.name ?? null,
            players: people.map(p => ({ name: p.name, connected: p.connected, ...(p.host ? { host: true } : {}) })),
            watchers, private: isPrivate(m), state: stateOf(m),
            since: Number(m.createdAt) || opened.get(key) || null,
            watchable: adapter.watch,
        };
        tables.push(table);
        for (const pid of extra)
            unnamed.push({ table, pid });
    }
    // Watchers of games that only keep sockets have no name at the table: it is their account's.
    const hangouts = new Map();
    for (const [key, raw] of found) {
        if (!HANGOUT_ROOMS[raw.prefix])
            continue;
        const pids = new Set();
        for (const sid of raw.sids) {
            const pid = pidOf(io, sid) ?? sid;
            if (!hiddenWatcher(pid))
                pids.add(pid);
        }
        if (pids.size)
            hangouts.set(key, { kind: raw.prefix, id: raw.id, pids, since: opened.get(key) ?? null });
    }
    const wanted = [...new Set([...unnamed.map(u => u.pid), ...[...hangouts.values()].flatMap(h => [...h.pids])])];
    const names = new Map();
    if (wanted.length) {
        for (const r of await sql `SELECT id, username FROM players WHERE id = ANY(${wanted})`)
            names.set(r.id, r.username);
    }
    for (const u of unnamed)
        u.table.watchers.push(names.get(u.pid) ?? 'სტუმარი');
    const others = [...hangouts.values()].map(h => ({
        kind: h.kind, id: h.id, title: HANGOUT_ROOMS[h.kind], name: h.id, closable: false, since: h.since,
        people: [...h.pids].map(p => names.get(p) ?? 'სტუმარი'),
    }));
    // Live broadcasts are kept in the database, not in the server's memory.
    try {
        for (const s of await listLive(50)) {
            others.push({ kind: 'live', id: s.hostId, title: 'ლაივი', name: s.title || s.hostName, closable: true, since: s.startedAt, people: [s.hostName] });
        }
    }
    catch { /* the tables matter more than the broadcasts */ }
    const humans = (t) => t.players.filter(p => p.connected).length;
    const playing = tables.filter(t => t.state === 'playing').reduce((n, t) => n + humans(t), 0);
    const waiting = tables.filter(t => t.state !== 'playing').reduce((n, t) => n + humans(t), 0);
    tables.sort((a, b) => Number(b.state === 'playing') - Number(a.state === 'playing') || humans(b) - humans(a) || a.title.localeCompare(b.title));
    return { playing, waiting, watching: tables.reduce((n, t) => n + t.watchers.length, 0), safe: playing === 0, tables, others, at: Date.now() };
}
// ── Closing ─────────────────────────────────────────────────────────────────
export function closeTable(io, prefix, id, deps) {
    const adapter = TABLE_ADAPTERS[prefix];
    const m = adapter?.get(id);
    if (!adapter || !m)
        throw new Error('მაგიდა ვერ მოიძებნა');
    const rooms = prefix === 'mafia' ? [id] : socketTables(io).get(`${prefix}:${id}`)?.rooms ?? [];
    const code = m.code ? String(m.code) : null;
    // Said first: the screen knows why it is being sent away.
    if (rooms.length && prefix !== 'mafia')
        io.to(rooms).emit('owner:table_closed', { game: adapter.game, id, message: CLOSED_TEXT });
    adapter.close(io, id, rooms, deps);
    if (rooms.length)
        io.socketsLeave(rooms);
    return { game: adapter.game, code };
}
// ── Sockets ─────────────────────────────────────────────────────────────────
async function ownerOf(pid) {
    if (!pid)
        return null;
    try {
        const p = await getPlayer(pid);
        return p?.moderatorLevel === 'owner' ? p : null;
    }
    catch {
        return null;
    }
}
export function registerLiveTables(io, socket, deps) {
    trackTableAges(io);
    const owner = (event, handler) => socket.on(event, async (data, cb) => {
        const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
        const reply = typeof ack === 'function' ? ack : () => { };
        try {
            const me = await ownerOf(socket.data?.profileId);
            if (!me)
                return reply(err('Owner only.'));
            reply(ok(await handler(me, payload)));
        }
        catch (e) {
            reply(err(e?.message ?? 'error'));
        }
    });
    owner('owner:tables', me => liveTables(io, me.id));
    owner('owner:table_close', async (me, data) => {
        const prefix = String(data?.prefix ?? ''), id = String(data?.id ?? '');
        if (prefix === 'live') {
            const summary = await endLive(id);
            if (!summary)
                throw new Error('ლაივი ვერ მოიძებნა');
            io.to(roomFor(summary.id)).emit('live:ended', { sessionId: summary.id, summary });
            io.emit('live:stopped', { hostId: id, sessionId: summary.id });
            io.socketsLeave(roomFor(summary.id));
        }
        else {
            closeTable(io, prefix, id, deps);
        }
        await addModLog('broadcast', me.id, me.username, id, `${prefix} table`, null, `Closed a live table (${prefix})`);
        return null;
    });
}
//# sourceMappingURL=liveTables.js.map