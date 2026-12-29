import { ok, err, } from '../types/index.js';
import { socketForUser } from './liveSocket.js';
import { getPlayer } from '../services/playerService.js';
import { lightAvatar } from './avatarUrl.js';
import { canDo, logKick } from '../services/moderationService.js';
import { chatSay, chatMute, chatHistory, CHAT_KEEP } from '../services/tableChat.js';
import { STAFF_PANEL } from '../services/tableKit.js';
import { reactSay, DropNotices } from '../services/tableFx.js';
import { registerPrivacy } from './tablePrivacySockets.js';
import { terminateToLobby, returnToLobby, sweepFinished } from '../services/tableLobby.js';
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
const drops = new DropNotices();
const sweeping = new Set();
/** Every few seconds: tables that have been over for a while go back to the lobby, for everybody at them. */
function startSweeper(io, a) {
    if (!a.lobby || sweeping.has(a.prefix))
        return;
    sweeping.add(a.prefix);
    const since = new Map();
    setInterval(() => {
        try {
            for (const r of sweepFinished(a.lobby, since))
                a.settle(io, r.id, a.getMatch(r.id));
        }
        catch { /* the next pass tries again */ }
    }, 5000).unref?.();
}
const userId = (s) => s.data.profileId ?? s.id;
const seatsByGame = new Map();
export const tableSeats = (prefix) => seatsByGame.get(prefix) ?? null;
export const registerSeats = (prefix, s) => { seatsByGame.set(prefix, s); };
function kitSeats(a) {
    const remove = (matchId, targetUserId) => {
        const res = a.kick(matchId, STAFF_PANEL, targetUserId);
        if (!res)
            throw new Error('ვერ მოხერხდა.');
        return res;
    };
    return {
        kick(io, matchId, targetUserId) {
            const res = remove(matchId, targetUserId);
            const gone = socketForUser(io, res.target.userId, res.target.socketId);
            gone?.emit(`${a.prefix}:kicked`, { by: 'staff' });
            gone?.leave(a.room(matchId));
            a.settle(io, matchId, res.match);
        },
        async spectate(io, matchId, targetUserId, socketId, nickname) {
            const m = a.getMatch(matchId);
            if (!m || m.hostId === targetUserId)
                throw new Error('ჰოსტი მაყურებლებში ვერ გადავა.');
            const who = await whoIsProfile(targetUserId);
            remove(matchId, targetUserId);
            const res = a.spectate(matchId, targetUserId, socketId, nickname, who);
            const sock = io.sockets.sockets.get(socketId);
            if (!res) {
                sock?.emit(`${a.prefix}:kicked`, { by: 'staff' });
                sock?.leave(a.room(matchId));
            }
            else {
                sock?.join(a.room(matchId));
                if (sock)
                    a.onWatch?.(sock, res.match);
            }
            a.settle(io, matchId, a.getMatch(matchId));
        },
    };
}
/**
 * Watching a table, removing somebody from it, handing it over, and waking somebody up — the events every table
 * game answers the same way (`<prefix>:spectate`, `:watch_list`, `:kick`, `:transfer_host`, `:nudge`). The game
 * still answers its own (create, join, leave, start, …) and sends its own states.
 */
export function registerTableExtras(io, socket, a) {
    registerSeats(a.prefix, kitSeats(a));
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
        if (!asHost && !res.target.bot)
            void logKick(uid(), actorName, res.target.userId, res.target.nickname, matchId, `${a.label} — removed from the table`).catch(() => { });
        a.settle(io, matchId, res.match);
        cb(ok(null));
    });
    if (a.bots) {
        const bots = a.bots;
        on('bot_add', (data, cb) => {
            const id = String(data?.matchId);
            const r = bots.add(id, uid());
            if (!r.ok)
                return cb(err(r.error ?? 'error'));
            a.settle(io, id, a.getMatch(id));
            cb(ok(null));
        });
        on('bot_remove', (data, cb) => {
            const id = String(data?.matchId);
            const r = bots.remove(id, uid(), String(data?.botId ?? ''));
            if (!r.ok)
                return cb(err(r.error ?? 'error'));
            a.settle(io, id, a.getMatch(id));
            cb(ok(null));
        });
    }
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
    registerTableLobbyChat(io, socket, a);
}
/** `<prefix>:terminate`, `:to_lobby` (and the return after a while), `:tchat`, `:tchat_hist`, `:tchat_mute`. */
export function registerTableLobbyChat(io, socket, a) {
    const uid = () => userId(socket);
    const on = (event, handler) => socket.on(`${a.prefix}:${event}`, (data, cb) => {
        const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
        const reply = typeof ack === 'function' ? ack : () => { };
        try {
            handler(payload, reply);
        }
        catch (e) {
            reply(err(e?.message ?? 'error'));
        }
    });
    if (a.lobby)
        startSweeper(io, a);
    if (a.getMatchByCode)
        registerPrivacy(io, socket, { prefix: a.prefix, getMatch: a.getMatch, getMatchByCode: a.getMatchByCode, room: a.room, onPrivacy: a.onPrivacy, settle: (i, id) => a.settle(i, id, a.getMatch(id)) });
    /** ⛔ The host ends the game that is going on: everybody is back in the lobby, seats and host kept. */
    if (a.lobby) {
        const lobby = a.lobby;
        on('terminate', (data, cb) => {
            const id = String(data?.matchId);
            const r = terminateToLobby(lobby, id, uid());
            if (!r)
                return cb(err('Cannot end the game'));
            io.to(a.room(id)).emit(`${a.prefix}:notice`, { id, text: 'ჰოსტმა თამაში დაასრულა — ყველა ლობიში ბრუნდება.' });
            a.settle(io, id, a.getMatch(id));
            cb(ok(null));
        });
        /** After a game, anybody at the table brings everybody back to the lobby. */
        on('to_lobby', (data, cb) => {
            const id = String(data?.matchId);
            const r = returnToLobby(lobby, id, uid());
            if (!r)
                return cb(err('Cannot return to the lobby'));
            a.settle(io, id, a.getMatch(id));
            cb(ok(null));
        });
    }
    /** 😊 A reaction floats over everybody's screen (not from an unseen watcher: it would give them away). */
    on('react', (data, cb) => {
        const m = a.getMatch(String(data?.matchId));
        if (!m)
            return cb(err('Match not found'));
        const why = a.reactGate?.(m, uid());
        if (why)
            return cb(err(why));
        const r = reactSay(m, uid(), data?.e);
        if (r === null || typeof r === 'string')
            return cb(err(r ?? 'Cannot react'));
        io.to(a.room(m.id)).emit(`${a.prefix}:reaction`, { id: m.id, ...r });
        cb(ok(null));
    });
    // Every table game adds a `disconnecting` listener of its own; there are more than node's default ten.
    if (socket.getMaxListeners() < 40)
        socket.setMaxListeners(40);
    /** 📡 A seated player dropped: the table is told once, and told when he is back (or the wait is over). */
    socket.on('disconnecting', () => {
        const bases = a.roomBases ?? [a.room('')];
        const rooms = [...socket.rooms].filter(r => bases.some(b => r.startsWith(b) && r.length > b.length));
        const sid = socket.id;
        setTimeout(() => {
            for (const room of rooms) {
                const id = room.slice(room.indexOf(':') + 1);
                const p = a.getMatch(id)?.players.find(x => x.socketId === sid && !x.connected);
                if (!p)
                    continue;
                drops.drop(`${a.prefix}:${id}:${p.userId}`, p.nickname, () => !!a.getMatch(id)?.players.find(x => x.userId === p.userId && !x.connected), text => io.to(a.room(id)).emit(`${a.prefix}:notice`, text === null ? { id, clear: p.userId } : { id, text, key: p.userId, ms: 15000 }));
            }
        }, 400).unref?.();
    });
    if (a.noChat)
        return;
    /** 💬 Players and visible watchers write; the last lines are kept for whoever comes later. */
    on('tchat', (data, cb) => {
        const m = a.getMatch(String(data?.matchId));
        if (!m)
            return cb(err('Match not found'));
        const why = a.chatGate?.(m, uid(), String(data?.text ?? ''));
        if (why)
            return cb(err(why));
        const r = chatSay(m, uid(), data?.text);
        if (r === null)
            return cb(err('Cannot write'));
        if (typeof r === 'string')
            return cb(err(r));
        io.to(a.room(m.id)).emit(`${a.prefix}:tchat`, { id: m.id, ...r });
        cb(ok(null));
    });
    on('tchat_hist', (data, cb) => {
        const m = a.getMatch(String(data?.matchId));
        cb(m && (m.players.some(p => p.userId === uid()) || m.spectators.some(s => s.userId === uid())) ? ok(chatHistory(m, CHAT_KEEP)) : err('Match not found'));
    });
    /** 🔇 The host or staff silences somebody. */
    on('tchat_mute', (data, cb) => {
        const m = a.getMatch(String(data?.matchId));
        cb(m && chatMute(m, uid(), String(data?.targetUserId), data?.on !== false) ? ok(null) : err('Cannot silence them'));
    });
}
//# sourceMappingURL=tableSockets.js.map