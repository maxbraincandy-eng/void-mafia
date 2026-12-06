import { ok, err, } from '../types/index.js';
import { socketForUser } from './liveSocket.js';
import { getPlayer } from '../services/playerService.js';
import { lightAvatar } from './avatarUrl.js';
import { canDo, logKick } from '../services/moderationService.js';
/**
 * How somebody looks at a table, and whether they are staff — from their profile. A guest has no profile, so a
 * table shows them by name alone and they have no powers beyond a player's.
 */
export async function whoIsProfile(profileId) {
    if (!profileId)
        return {};
    try {
        const p = await getPlayer(profileId);
        if (!p)
            return {};
        return { avatar: p.avatar, avatarUrl: lightAvatar(p.id, p.avatarUrl), frame: p.cosmetics?.equippedFrame ?? null, staff: canDo(p, 'kick') };
    }
    catch {
        return {};
    }
}
const userId = (s) => s.data.profileId ?? s.id;
/**
 * Watching a table, removing somebody from it, handing it over, and waking somebody up — the events every table
 * game answers the same way (`<prefix>:spectate`, `:watch_list`, `:kick`, `:transfer_host`, `:nudge`). The game
 * still answers its own (create, join, leave, start, …) and sends its own states.
 */
export function registerTableExtras(io, socket, a) {
    const uid = () => userId(socket);
    const on = (event, handler) => socket.on(`${a.prefix}:${event}`, (data, cb) => {
        // A client with nothing to say sends the acknowledgement alone.
        const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
        const reply = typeof ack === 'function' ? ack : () => { };
        try {
            const r = handler(payload, reply);
            if (r && typeof r.catch === 'function')
                r.catch(e => reply(err(e?.message ?? 'error')));
        }
        catch (e) {
            reply(err(e?.message ?? 'error'));
        }
    });
    /** Tables that can be watched — asked for when the watch screen opens, not pushed to everyone. */
    on('watch_list', (_data, cb) => cb(ok(a.listWatchable())));
    /**
     * Sit down to watch. The same code as joining, but nobody takes a seat: the watcher gets the screen and (through
     * the voice room) the sound, and the players are told someone is looking.
     */
    on('spectate', async (data, cb) => {
        const code = String(data?.code ?? '').trim().toUpperCase();
        const nickname = String(data?.nickname ?? 'Viewer').trim().slice(0, 24) || 'Viewer';
        const m = a.getMatchByCode(code);
        if (!m)
            return cb(err('Match not found'));
        a.leaveOther(io, socket, m.id);
        const res = a.spectate(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
        if (!res)
            return cb(err('Cannot watch this table'));
        socket.join(a.room(m.id));
        if (res.isNew)
            a.broadcast(io, m.id);
        a.onWatch?.(socket, res.match);
        cb(ok(a.stateFor(res.match, uid())));
    });
    /** Remove someone from the table: the host may, and so may staff (a moderator or admin at the table). */
    on('kick', (data, cb) => {
        const matchId = String(data?.matchId);
        const before = a.getMatch(matchId);
        const asHost = before?.hostId === uid();
        const actorName = before?.players.find(p => p.userId === uid())?.nickname ?? before?.spectators.find(s => s.userId === uid())?.nickname ?? 'Staff';
        const res = a.kick(matchId, uid(), String(data?.targetUserId));
        if (!res)
            return cb(err('Cannot remove them'));
        const gone = socketForUser(io, res.target.userId, res.target.socketId);
        gone?.emit(`${a.prefix}:kicked`, { by: asHost ? 'host' : 'staff' });
        gone?.leave(a.room(matchId));
        // Staff acting on a table they do not run leave a trace in the moderation log, like a kick anywhere else.
        if (!asHost)
            void logKick(uid(), actorName, res.target.userId, res.target.nickname, matchId, `${a.label} — removed from the table`).catch(() => { });
        a.settle(io, matchId, res.match);
        cb(ok(null));
    });
    /** The host hands the table to another player. The open list shows the new host's name from then on. */
    on('transfer_host', (data, cb) => {
        const m = a.transferHost(String(data?.matchId), uid(), String(data?.targetUserId));
        if (!m)
            return cb(err('Cannot hand over the table'));
        a.settle(io, m.id, m);
        cb(ok(null));
    });
    /** "Wake up": a sound and a buzz on another player's phone. Rate-limited per pair. */
    on('nudge', (data, cb) => {
        const r = a.nudge(String(data?.matchId), uid(), String(data?.targetUserId));
        if (r === null)
            return cb(err('Cannot wake them'));
        if (r === 'cooldown')
            return cb(err('cooldown'));
        socketForUser(io, r.to.userId, r.to.socketId)?.emit(`${a.prefix}:nudged`, { from: r.from });
        cb(ok(null));
    });
}
//# sourceMappingURL=tableSockets.js.map