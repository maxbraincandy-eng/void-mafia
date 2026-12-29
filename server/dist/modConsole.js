import { sql } from './db.js';
import { canDo, logVisibility } from './services/moderationService.js';
import { getOnlineProfileIds, isOnlineRaw, getPlayerStatus } from './services/friendService.js';
import { getAllRooms, isPrivateRoom } from './services/roomService.js';
import { listMatchesForMod } from './services/sxvaMafiaService.js';
import { GAME_ROOM_PREFIXES, GAME_TITLES } from './gamesLive.js';
import { privateSocketRooms } from './ownerRooms.js';
import { hiddenOnlineFrom, hiddenAtTableFrom } from './lib/stealth.js';
import { cleanText } from './services/modQuickCore.js';
const PREFIXES = new Set([...GAME_ROOM_PREFIXES, 'poker']);
PREFIXES.delete('xm'); // hosted mafia comes from its own service, with seats
function tables(io, viewerId, owner) {
    const hidden = (pid) => !!pid && hiddenAtTableFrom(pid, viewerId);
    const out = [];
    const push = (t) => { if (t.people.length)
        out.push({ ...t, count: t.people.filter(p => !p.watching).length }); };
    // Closed rooms are the owner's alone: nobody else is shown them at all.
    for (const room of getAllRooms()) {
        if (!owner && isPrivateRoom(room))
            continue;
        push({
            key: `mafia:${room.id}`, kind: 'classic', game: 'mafia', ...GAME_TITLES.mafia,
            roomId: room.id, code: room.code, phase: room.phase, paused: !!room.isPaused, private: isPrivateRoom(room), day: room.day,
            host: [...room.players.values()].find(p => p.id === room.hostId && !hidden(p.profileId))?.name ?? null,
            people: [...room.players.values()].filter(p => !hidden(p.profileId)).map(p => ({
                profileId: p.profileId ?? null, name: p.name, seat: p.isSpectator ? null : p.seat ?? null, watching: !!p.isSpectator, connected: p.isConnected,
            })),
        });
    }
    for (const h of listMatchesForMod()) {
        if (!owner && h.isPrivate)
            continue;
        push({
            key: `xm:${h.id}`, kind: 'hosted', game: 'xm', ...GAME_TITLES.xm,
            roomId: h.id, code: h.code, phase: h.phase, paused: false, private: h.isPrivate, day: h.round,
            host: h.players.some(p => p.name === h.hostName && hidden(p.profileId)) ? null : h.hostName,
            people: h.players.filter(p => !hidden(p.profileId)).map(p => ({ profileId: p.profileId, name: p.name, seat: p.seat, watching: false, connected: p.isConnected })),
        });
    }
    // Every other game: its table is a socket.io room `<game>:<id>` (watchers in `<game>:<id>:w`).
    const priv = privateSocketRooms(io);
    const found = new Map();
    for (const [name, sids] of io.sockets.adapter.rooms) {
        const m = /^([a-z]+):([^:]+)(:.*)?$/.exec(name);
        if (!m || !PREFIXES.has(m[1]))
            continue;
        const base = `${m[1]}:${m[2]}`;
        let t = found.get(base);
        if (!t)
            found.set(base, t = { prefix: m[1], isPrivate: priv.has(base), people: new Map() });
        for (const sid of sids) {
            const pid = io.sockets.sockets.get(sid)?.data?.profileId;
            if (!pid || hidden(pid))
                continue;
            const watching = m[3] === ':w';
            const before = t.people.get(pid);
            t.people.set(pid, { profileId: pid, name: '', seat: null, watching: before ? before.watching && watching : watching, connected: true });
        }
    }
    for (const [base, t] of found) {
        const meta = GAME_TITLES[t.prefix] ?? (t.prefix === 'poker' ? { title: 'პოკერი', emoji: '♠️' } : { title: t.prefix, emoji: '🎮' });
        const people = [...t.people.values()];
        if (!people.length || (t.isPrivate && !owner))
            continue;
        out.push({
            key: base, kind: 'table', game: t.prefix, ...meta, roomId: null, code: null, phase: null, paused: false, private: t.isPrivate,
            count: people.filter(p => !p.watching).length, people,
        });
    }
    return out;
}
/** Where each listed person is, in words ("მაფია · AB12CD", "ჯოკერი", "პირად მაგიდაზე"). */
function whereOf(list, all) {
    const where = new Map();
    for (const t of list) {
        const label = t.code ? `${t.title} · ${t.code}` : t.title;
        for (const p of t.people)
            if (p.profileId)
                where.set(p.profileId, p.watching ? `${label} (უყურებს)` : label);
    }
    for (const [pid, rooms] of all)
        if (!where.has(pid) && rooms.length)
            where.set(pid, 'პირად მაგიდაზე');
    return where;
}
/** People at private tables whose names are withheld: they still read as "at a private table". */
function atPrivate(io, viewerId, owner) {
    const out = new Map();
    if (owner)
        return out;
    for (const base of privateSocketRooms(io)) {
        for (const suffix of ['', ':w']) {
            for (const sid of io.sockets.adapter.rooms.get(base + suffix) ?? []) {
                const pid = io.sockets.sockets.get(sid)?.data?.profileId;
                if (pid && !hiddenAtTableFrom(pid, viewerId))
                    out.set(pid, [base]);
            }
        }
    }
    return out;
}
export async function liveBoard(io, me) {
    const owner = me.moderatorLevel === 'owner';
    const list = tables(io, me.id, owner);
    const onlineIds = new Set(getOnlineProfileIds()); // already leaves hidden people out
    if (isOnlineRaw(me.id))
        onlineIds.add(me.id);
    const seatIds = list.flatMap(t => t.people.flatMap(p => (p.profileId ? [p.profileId] : [])));
    const ids = [...new Set([...onlineIds, ...seatIds])].slice(0, 600);
    const rows = ids.length ? await sql `SELECT id, username, public_id, level, avatar_url, moderator_level FROM players WHERE id IN ${sql(ids)}` : [];
    const byId = new Map(rows.map(r => [String(r.id), r]));
    for (const t of list)
        for (const p of t.people)
            if (!p.name)
                p.name = String(byId.get(p.profileId)?.username ?? 'სტუმარი');
    const where = whereOf(list, atPrivate(io, me.id, owner));
    const online = rows.filter(r => onlineIds.has(String(r.id))).map(r => {
        const id = String(r.id);
        return {
            id, username: String(r.username), publicId: r.public_id != null ? Number(r.public_id) : null, level: Number(r.level ?? 1),
            avatarUrl: r.avatar_url ?? null, modLevel: r.moderator_level ?? null,
            where: where.get(id) ?? (getPlayerStatus(id) === 'in_lounge' ? 'სივრცეში' : null),
        };
    }).sort((a, b) => Number(!!b.where) - Number(!!a.where) || a.username.localeCompare(b.username)).slice(0, 200);
    list.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
    return { online, onlineTotal: onlineIds.size, tables: list.slice(0, 100) };
}
export async function playerCard(io, me, targetId) {
    const owner = me.moderatorLevel === 'owner';
    const online = isOnlineRaw(targetId) && !hiddenOnlineFrom(targetId, me.id);
    let where = null;
    let roomKey = null;
    if (online) {
        const list = tables(io, me.id, owner);
        roomKey = list.find(t => t.people.some(p => p.profileId === targetId))?.key ?? null;
        where = whereOf(list, atPrivate(io, me.id, owner)).get(targetId)
            ?? (getPlayerStatus(targetId) === 'in_lounge' ? 'სივრცეში' : null);
    }
    const [reports, history] = await Promise.all([
        sql `SELECT id, reporter_name, reason, details, status, created_at FROM reports
        WHERE reported_id = ${targetId} ORDER BY created_at DESC LIMIT 15`,
        // The log itself is admin+ (view_logs): a lower level does not get it through the card either.
        canDo(me, 'view_logs')
            ? sql `SELECT id, action_type, moderator_name, reason, duration, created_at FROM mod_logs
            WHERE target_player_id = ${targetId} AND ${logVisibility(owner)} ORDER BY created_at DESC LIMIT 40`
            : Promise.resolve(null),
    ]);
    return {
        online, where, roomKey,
        reports: reports.map(r => ({ id: String(r.id), reporterName: String(r.reporter_name), reason: String(r.reason), details: cleanText(r.details, 200), status: String(r.status), at: Number(r.created_at) })),
        history: history && history.map(r => ({ id: String(r.id), action: String(r.action_type), by: String(r.moderator_name), reason: cleanText(r.reason, 160), duration: r.duration != null ? Number(r.duration) : null, at: Number(r.created_at) })),
    };
}
//# sourceMappingURL=modConsole.js.map