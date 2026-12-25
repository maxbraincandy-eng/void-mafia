/**
 * სენსეის კუჭები, ორნი — socket handlers.
 *
 * The rules of a room are in services/senseiCoopService.ts. This file hears a request, asks them, and
 * tells the room; and it carries what the two phones say to each other — where each of them is, and
 * what each has eaten, beaten, broken or reached — from one to the other. It reads none of it: it
 * cuts it down to numbers of a sane size, refuses it faster than a thumb could produce it, and hands
 * it on to the other seat and to nobody else.
 *
 * A room is one socket.io room, and its watchers are another (`sensei:<id>:w`): they are told the room's
 * news, and what each of the two players says — tagged with who said it, since a watcher has no "other
 * player" to assume — and what they say themselves goes nowhere. The level itself runs on the phones.
 */
import { ok, err } from './types/index.js';
import { createRoom, joinRoom, leaveRoom, getRoom, getRoomByCode, listRooms, listWatchable, spectateRoom, setConfig, startRound, backToLobby, roomOf, resumeForUser, disconnectSocket, sweepSeats, publicView, allowRelay, cleanState, cleanSync, rememberFull, } from './services/senseiCoopService.js';
import { getPlayer } from './services/playerService.js';
import { lightAvatar } from './lib/avatarUrl.js';
import { registerPrivacy } from './lib/tablePrivacySockets.js';
import { countsForRewards } from './services/tablePrivacy.js';
import { awardRun } from './services/gameXp.js';
const ROOM = (id) => `sensei:${id}`;
/** The watchers' own socket room: they hear the room's news and both players, and no player hears them. */
const WROOM = (id) => `sensei:${id}:w`;
const userId = (s) => s.data.profileId ?? s.id;
/** A handler may be called with a payload and an acknowledgement, or with the acknowledgement alone. */
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
/** A phone says where it is about this often, and what it has done a little less often. */
const STATE_GAP_MS = 30;
const SYNC_GAP_MS = 60;
/*
 * XP. The phones run the level, so the server believes what they say only when it is plausible: a round long enough to
 * have been played, at an open table, once per round, and within the hourly limit of phone-reported games (gameXp).
 */
const CLEAR_MIN_MS = 45000;
const PLAYED_MIN_MS = 90000;
/** The round on the table now, as it can be paid: taken before the host starts another or goes back to the lobby. */
function roundOf(r) {
    if (!r || r.status !== 'playing')
        return null;
    return { ref: `co:${r.id}:${r.round}`, startedAt: r.startedAt, open: countsForRewards(r), players: r.players.filter(p => p.connected).map(p => p.userId) };
}
/** Rounds already sent to be paid (a phone may say „done“ more than once); the ledger's claim is what makes it once. */
const paidRounds = new Set();
function payRound(round, outcome) {
    if (!round || !round.open || Date.now() - round.startedAt < (outcome === 'win' ? CLEAR_MIN_MS : PLAYED_MIN_MS))
        return;
    if (paidRounds.has(round.ref))
        return;
    if (paidRounds.size > 5000)
        paidRounds.clear();
    paidRounds.add(round.ref);
    for (const userId of round.players)
        void awardRun({ userId, game: 'sensei', outcome, ref: round.ref });
}
function broadcastRoom(io, roomId) {
    const r = getRoom(roomId);
    if (!r)
        return;
    const view = publicView(r);
    io.to(ROOM(roomId)).emit('sensei:room', view);
    io.to(WROOM(roomId)).emit('sensei:room', view);
}
/** After somebody has gone: the room carries on for whoever is left, or is over for anybody still watching. */
function afterLeave(io, roomId) {
    if (getRoom(roomId))
        broadcastRoom(io, roomId);
    else
        io.to(WROOM(roomId)).emit('sensei:gone', { id: roomId });
    broadcastList(io);
}
function broadcastList(io) { io.emit('sensei:list_update', listRooms()); }
/** How someone looks, from their profile. A guest is only a name. */
async function whoIs(profileId) {
    if (!profileId)
        return {};
    try {
        const p = await getPlayer(profileId);
        if (!p)
            return {};
        return { name: p.username, avatar: p.avatar, avatarUrl: lightAvatar(p.id, p.avatarUrl), frame: p.cosmetics?.equippedFrame ?? null };
    }
    catch {
        return {};
    }
}
let sweeper = null;
function ensureSweeper(io) {
    if (sweeper)
        return;
    sweeper = setInterval(() => {
        for (const id of sweepSeats())
            afterLeave(io, id);
    }, 10000);
    sweeper.unref?.();
}
export function registerSenseiCoopHandlers(io, socket) {
    registerPrivacy(io, socket, { prefix: 'sensei', getMatch: getRoom, getMatchByCode: getRoomByCode, room: ROOM, settle: (i, id) => { broadcastRoom(i, id); broadcastList(i); } });
    ensureSweeper(io);
    const uid = () => userId(socket);
    const ackOf = (cb) => (typeof cb === 'function' ? cb : () => { });
    /** One room at a time: sitting down anywhere first gets up from wherever they were. */
    function leaveOtherRoom(except) {
        const cur = roomOf(uid());
        if (!cur || cur.id === except)
            return;
        leaveRoom(cur.id, uid());
        socket.leave(ROOM(cur.id));
        socket.leave(WROOM(cur.id));
        afterLeave(io, cur.id);
    }
    socket.on('sensei:list', (cb) => { ackOf(cb)(ok(listRooms())); });
    /** Rooms that can be watched — asked for when the watch screen opens, not pushed to everyone. */
    socket.on('sensei:watch_list', (cb) => { ackOf(cb)(ok(listWatchable())); });
    socket.on('sensei:create', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            leaveOtherRoom();
            const who = await whoIs(socket.data.profileId);
            const r = createRoom(uid(), socket.id, who.name ?? String(data.nickname ?? 'Player'), who, data.level);
            socket.join(ROOM(r.id));
            broadcastList(io);
            ack(ok(publicView(r)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('sensei:join', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const code = String(data.code ?? '').trim().toUpperCase();
            const there = roomOf(uid());
            leaveOtherRoom(there && there.code === code ? there.id : undefined);
            const who = await whoIs(socket.data.profileId);
            const r = joinRoom(code, uid(), socket.id, who.name ?? String(data.nickname ?? 'Player'), who);
            if (!r)
                return ack(err('Room not found, full, or already playing.'));
            socket.join(ROOM(r.id));
            broadcastRoom(io, r.id);
            broadcastList(io);
            ack(ok(publicView(r)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    /**
     * Sit down to watch. The same code as joining, but nobody takes a seat: the watcher gets the screen and,
     * through the voice room, the sound — and the players are told that somebody is looking.
     */
    socket.on('sensei:spectate', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const code = String(data.code ?? '').trim().toUpperCase();
            const there = roomOf(uid());
            leaveOtherRoom(there && there.code === code ? there.id : undefined);
            const who = await whoIs(socket.data.profileId);
            const res = spectateRoom(code, uid(), socket.id, who.name ?? String(data.nickname ?? 'Viewer'), who);
            if (!res)
                return ack(err('Room not found, or nobody is playing in it.'));
            const r = res.room;
            // Somebody who is playing here and asked to watch is back at their own seat, not an extra pair of eyes.
            if (r.players.some(p => p.userId === uid()))
                socket.join(ROOM(r.id));
            else
                socket.join(WROOM(r.id));
            if (res.isNew) {
                broadcastRoom(io, r.id);
                broadcastList(io);
            }
            // What the players have already done, so that a level joined half way does not start from nothing.
            if (r.status === 'playing')
                for (const role of ['sensei', 'yavela']) {
                    const m = r.lastFull[role];
                    if (m)
                        socket.emit('sensei:watch_sync', { r: role, m, rd: r.round });
                }
            ack(ok(publicView(r)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('sensei:leave', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const id = String(data.matchId ?? '');
            leaveRoom(id, uid());
            socket.leave(ROOM(id));
            socket.leave(WROOM(id));
            afterLeave(io, id);
            ack(ok(null));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('sensei:config', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const r = setConfig(String(data.matchId ?? ''), uid(), { level: data.level, swap: data.swap });
            if (!r)
                return ack(err('Cannot change that now.'));
            broadcastRoom(io, r.id);
            broadcastList(io);
            ack(ok(publicView(r)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('sensei:start', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const before = roundOf(getRoom(String(data.matchId ?? '')));
            const r = startRound(String(data.matchId ?? ''), uid(), { level: data.level });
            if (!r)
                return ack(err('Cannot start: it takes two.'));
            payRound(before, 'played'); // a level left unfinished (a cleared one is already paid)
            broadcastRoom(io, r.id);
            broadcastList(io);
            ack(ok(null));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('sensei:lobby', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const before = roundOf(getRoom(String(data.matchId ?? '')));
            const r = backToLobby(String(data.matchId ?? ''), uid());
            if (!r)
                return ack(err('Cannot go back.'));
            payRound(before, 'played');
            broadcastRoom(io, r.id);
            broadcastList(io);
            ack(ok(null));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    /** Where he is, many times a second: dropped if the other phone cannot keep up, and never asked about. */
    socket.on('sensei:state', (data) => {
        try {
            const id = String(data?.matchId ?? '');
            const r = roomOf(uid());
            // Only the two who are playing may say where they are: somebody watching has nothing to say.
            const me = r?.players.find(p => p.userId === uid());
            if (!r || !me || r.id !== id || r.status !== 'playing')
                return;
            if (!allowRelay(uid(), 'state', STATE_GAP_MS))
                return;
            const s = cleanState(data?.s);
            if (!s)
                return;
            socket.to(ROOM(id)).volatile.emit('sensei:peer_state', { s });
            if (r.spectators.length > 0)
                io.to(WROOM(id)).volatile.emit('sensei:watch_state', { r: me.role, s, rd: r.round });
        }
        catch { /* a bad message is not worth a crash */ }
    });
    /** What he has eaten, beaten, broken or reached: it always gets there, and it only ever grows. */
    socket.on('sensei:sync', (data) => {
        try {
            const id = String(data?.matchId ?? '');
            const r = roomOf(uid());
            const me = r?.players.find(p => p.userId === uid());
            if (!r || !me || r.id !== id || r.status !== 'playing')
                return;
            const sync = cleanSync(data?.sync);
            if (!sync)
                return;
            // The last word (a full list, or the end of the level) is never turned away for being quick.
            if (!sync.full && !sync.done && !allowRelay(uid(), 'sync', SYNC_GAP_MS))
                return;
            socket.to(ROOM(id)).emit('sensei:peer_sync', sync);
            rememberFull(id, me.role, sync);
            if (sync.done)
                payRound(roundOf(r), 'win');
            if (r.spectators.length > 0)
                io.to(WROOM(id)).emit('sensei:watch_sync', { r: me.role, m: sync, rd: r.round });
        }
        catch { /* ignore */ }
    });
    /** Back after a drop or a reload — the same seat. */
    socket.on('sensei:resume', (cb) => {
        const ack = ackOf(cb);
        try {
            const r = resumeForUser(uid(), socket.id);
            if (!r)
                return ack(ok(null));
            socket.join(ROOM(r.id));
            broadcastRoom(io, r.id);
            ack(ok(publicView(r)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
}
export function handleSenseiCoopDisconnect(io, socketId) {
    const res = disconnectSocket(socketId);
    if (!res)
        return;
    afterLeave(io, res.roomId);
}
//# sourceMappingURL=senseiCoop.js.map