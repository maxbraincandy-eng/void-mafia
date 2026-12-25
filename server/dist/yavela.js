/**
 * ყაველას თავგადასავალი — socket handlers and the clock that closes a round.
 *
 * The rules and the checking are in services/yavelaService.ts; what is kept is in
 * services/yavelaStats.ts. This file only hears a request, asks them, and tells the room.
 *
 * A room is one socket.io room. Everyone in it is sent the same thing — there is nothing here that
 * one player may see and another may not, once the round has begun — so a broadcast is enough. Its
 * watchers are another (`yavela:<id>:w`): they are sent the same, and in a round the position of each
 * player's thumb as well, which no player is sent.
 */
import { trackCompletion } from './services/gameProgressService.js';
import { KING_ADAPTERS } from './services/kingAdapters.js';
import { ok, err, } from './types/index.js';
import { createMatch, joinMatch, spectateMatch, leaveMatch, getMatch, getMatchByCode, listMatches, listWatchable, startMatch, report, relayPos, finalize, rematch, allFinished, closesAt, live, sweepStale, resumeForUser, disconnectSocket, publicView, soloStart, soloFinish, tableOf, } from './services/yavelaService.js';
import { recordRound, getMine, getBoard } from './services/yavelaStats.js';
import { pointsOf } from './services/yavelaSchedule.js';
import { getPlayer } from './services/playerService.js';
import { lightAvatar } from './lib/avatarUrl.js';
import { registerPrivacy } from './lib/tablePrivacySockets.js';
import { awardRun } from './services/gameXp.js';
const YAVELA_XP_MIN_MS = 30000;
const ROOM = (id) => `yavela:${id}`;
/** The watchers' own socket room: they hear the room's news and where the players' thumbs are, and no player hears them. */
const WROOM = (id) => `yavela:${id}:w`;
const userId = (s) => s.data.profileId ?? s.id;
/**
 * A handler may be called with a payload and an acknowledgement, or with the acknowledgement alone
 * (a client with nothing to say). Either way it gets both.
 */
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
const closers = new Map();
const liveTimers = new Map();
/** While a round is on: every few seconds, count out whoever has gone quiet. */
const sweepers = new Map();
const SWEEP_EVERY_MS = 3000;
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    trackCompletion(KING_ADAPTERS.yavela, m, { flat: false });
    const view = publicView(m);
    io.to(ROOM(matchId)).emit('yavela:state', view);
    io.to(WROOM(matchId)).emit('yavela:state', view);
}
/** After somebody has gone: the room carries on for whoever is left, or is over for anybody still watching. */
function afterLeave(io, matchId) {
    if (getMatch(matchId)) {
        broadcastState(io, matchId);
        maybeFinish(io, matchId);
    }
    else {
        clearTimers(matchId);
        io.to(WROOM(matchId)).emit('yavela:gone', { id: matchId });
    }
    broadcastList(io);
}
function broadcastList(io) { io.emit('yavela:list_update', listMatches()); }
/** The strip of scores along the top of everyone's screen: at most four times a second. */
function queueLive(io, matchId) {
    if (liveTimers.has(matchId))
        return;
    liveTimers.set(matchId, setTimeout(() => {
        liveTimers.delete(matchId);
        const m = getMatch(matchId);
        if (m && m.status === 'round') {
            const rows = live(m);
            io.to(ROOM(matchId)).emit('yavela:live', { id: matchId, rows });
            io.to(WROOM(matchId)).emit('yavela:live', { id: matchId, rows });
        }
    }, 250));
}
function clearTimers(matchId) {
    const c = closers.get(matchId);
    if (c) {
        clearTimeout(c);
        closers.delete(matchId);
    }
    const l = liveTimers.get(matchId);
    if (l) {
        clearTimeout(l);
        liveTimers.delete(matchId);
    }
    const w = sweepers.get(matchId);
    if (w) {
        clearInterval(w);
        sweepers.delete(matchId);
    }
}
/**
 * Close the round — once — and write down what was won *before* anyone is told, so that the first
 * thing a player does with the result (ask what they hold now) finds it already there.
 */
async function finishRound(io, matchId) {
    clearTimers(matchId);
    const done = finalize(matchId);
    if (!done)
        return;
    const results = await Promise.allSettled(done.awards.map(a => recordRound(a)));
    results.forEach(r => { if (r.status === 'rejected')
        console.warn('[yavela] could not save a round:', r.reason?.message ?? r.reason); });
    broadcastState(io, matchId);
    broadcastList(io);
}
/**
 * Make sure the round will be closed whatever the phones do. A round ends when everyone has finished;
 * this is for the ones who never will — a phone that went quiet is counted out after a while, and a
 * round that has gone on for a very long time is closed.
 */
function scheduleClose(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    const c = closers.get(matchId);
    if (c)
        clearTimeout(c);
    closers.set(matchId, setTimeout(() => { void finishRound(io, matchId); }, Math.max(0, closesAt(m) - Date.now())));
    const old = sweepers.get(matchId);
    if (old)
        clearInterval(old);
    sweepers.set(matchId, setInterval(() => {
        const cur = getMatch(matchId);
        if (!cur || cur.status !== 'round') {
            clearTimers(matchId);
            return;
        }
        if (sweepStale(matchId)) {
            broadcastState(io, matchId);
            maybeFinish(io, matchId);
        }
    }, SWEEP_EVERY_MS));
}
/** Close early when nobody left in the room has anything more to do. */
function maybeFinish(io, matchId) {
    const m = getMatch(matchId);
    if (m && m.status === 'round' && allFinished(m))
        void finishRound(io, matchId);
}
/** How someone looks, whether their medals can be kept, and how many hands they have played. */
async function whoIs(profileId) {
    if (!profileId)
        return {};
    try {
        const [p, mine] = await Promise.all([getPlayer(profileId), getMine(profileId).catch(() => null)]);
        if (!p)
            return { saved: true };
        return { name: p.username, avatar: p.avatar, avatarUrl: lightAvatar(p.id, p.avatarUrl), frame: p.cosmetics?.equippedFrame ?? null, saved: true, rounds: mine?.all.rounds ?? 0 };
    }
    catch {
        return { saved: true };
    }
}
export function registerYavelaHandlers(io, socket) {
    registerPrivacy(io, socket, { prefix: 'yavela', getMatch: getMatch, getMatchByCode: getMatchByCode, room: ROOM, settle: (i, id) => { broadcastState(i, id); broadcastList(i); } });
    const uid = () => userId(socket);
    const saved = () => !!socket.data.profileId;
    const ackOf = (cb) => (typeof cb === 'function' ? cb : () => { });
    /** One room at a time: sitting down anywhere first gets up from wherever they were. */
    function leaveOtherRoom(except) {
        const cur = tableOf(uid());
        if (!cur || cur.id === except)
            return;
        leaveMatch(cur.id, uid());
        socket.leave(ROOM(cur.id));
        socket.leave(WROOM(cur.id));
        afterLeave(io, cur.id);
    }
    socket.on('yavela:me', async (cb) => {
        const ack = ackOf(cb);
        try {
            ack(ok({ saved: saved(), stats: saved() ? await getMine(uid()) : null }));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('yavela:board', async (a, b) => {
        const [data, ack] = unpack(a, b);
        const scope = data.scope === 'all' ? 'all' : data.scope === 'season' ? 'season' : 'top';
        try {
            ack(ok(await getBoard(scope, saved() ? uid() : null)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    // ── Alone ────────────────────────────────────────────────────────────────────
    socket.on('yavela:solo_start', (cb) => {
        const ack = ackOf(cb);
        try {
            ack(ok(soloStart(uid())));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('yavela:solo_finish', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const res = soloFinish(uid(), String(data.runId ?? ''), { counts: data.counts, hits: data.hits, ms: data.ms });
            if (!res)
                return ack(err('This run is not open any more.'));
            let stats = null;
            const counted = !!res.award;
            // Account XP: a run of half a minute at least (the board keeps shorter ones; XP does not). A medal cup is a win.
            if (saved() && res.award && res.claim.ms >= YAVELA_XP_MIN_MS) {
                await awardRun({ userId: uid(), game: 'yavela', outcome: res.claim.counts.cup > 0 ? 'win' : 'played', ref: `yv:${data.runId}` });
            }
            if (saved()) {
                if (res.award)
                    await recordRound(res.award).catch(e => console.warn('[yavela] could not save a run:', e?.message ?? e));
                stats = await getMine(uid()).catch(() => null);
            }
            ack(ok({ claim: res.claim, points: pointsOf(res.claim.counts), saved: saved(), counted, stats }));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    // ── Rooms ────────────────────────────────────────────────────────────────────
    socket.on('yavela:list', (cb) => { const ack = ackOf(cb); ack(ok(listMatches())); });
    socket.on('yavela:create', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            leaveOtherRoom();
            const who = await whoIs(socket.data.profileId);
            const m = createMatch(uid(), socket.id, who.name ?? String(data.nickname ?? 'Player'), who);
            socket.join(ROOM(m.id));
            broadcastList(io);
            ack(ok(publicView(m)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('yavela:join', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const code = String(data.code ?? '').trim().toUpperCase();
            const there = getMatch(tableOf(uid())?.id ?? '');
            leaveOtherRoom(there && there.code === code ? there.id : undefined);
            const who = await whoIs(socket.data.profileId);
            const m = joinMatch(code, uid(), socket.id, who.name ?? String(data.nickname ?? 'Player'), who);
            if (!m)
                return ack(err('Room not found, full, or already playing.'));
            socket.join(ROOM(m.id));
            broadcastState(io, m.id);
            broadcastList(io);
            ack(ok(publicView(m)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    /** Rooms that can be watched — asked for when the watch screen opens, not pushed to everyone. */
    socket.on('yavela:watch_list', (cb) => { const ack = ackOf(cb); ack(ok(listWatchable())); });
    /**
     * Sit down to watch. The same code as joining, but nobody takes a seat: the watcher gets the screen and,
     * through the voice room, the sound — and the players are told that somebody is looking.
     */
    socket.on('yavela:spectate', async (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const code = String(data.code ?? '').trim().toUpperCase();
            const there = getMatch(tableOf(uid())?.id ?? '');
            leaveOtherRoom(there && there.code === code ? there.id : undefined);
            const who = await whoIs(socket.data.profileId);
            const res = spectateMatch(code, uid(), socket.id, who.name ?? String(data.nickname ?? 'Viewer'), who);
            if (!res)
                return ack(err('Room not found, or nobody is playing in it.'));
            const m = res.match;
            // Somebody who is playing here and asked to watch is back at their own seat, not an extra pair of eyes.
            if (m.players.some(p => p.userId === uid()))
                socket.join(ROOM(m.id));
            else
                socket.join(WROOM(m.id));
            if (res.isNew) {
                broadcastState(io, m.id);
                broadcastList(io);
            }
            ack(ok(publicView(m)));
            // The standings as they are now, so a round joined half way does not start from nothing.
            if (m.status === 'round')
                socket.emit('yavela:live', { id: m.id, rows: live(m) });
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    /**
     * Where a player's thumb is, passed on to the watchers — and to nobody else. It is not asked about, not
     * answered, and not kept: a position that is late is worth nothing.
     */
    socket.on('yavela:pos', (data) => {
        try {
            const id = String(data?.matchId ?? '');
            const x = relayPos(id, uid(), data?.x);
            if (x === null)
                return;
            io.to(WROOM(id)).volatile.emit('yavela:pos', { u: uid(), x });
        }
        catch { /* a bad message is not worth a crash */ }
    });
    socket.on('yavela:leave', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const id = String(data.matchId ?? '');
            leaveMatch(id, uid());
            socket.leave(ROOM(id));
            socket.leave(WROOM(id));
            afterLeave(io, id);
            ack(ok(null));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    socket.on('yavela:start', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const id = String(data.matchId ?? '');
            const m = startMatch(id, uid());
            if (!m)
                return ack(err('Cannot start.'));
            scheduleClose(io, id);
            broadcastState(io, id);
            broadcastList(io);
            ack(ok(null));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    /** A phone's word on how it is going. No answer is wanted, and none is needed. */
    socket.on('yavela:report', (data) => {
        try {
            const id = String(data?.matchId ?? '');
            if (!report(id, uid(), { counts: data?.counts, hits: data?.hits, ms: data?.ms }, Date.now(), data?.final === true))
                return;
            queueLive(io, id);
            maybeFinish(io, id);
        }
        catch { /* a bad report is not worth a crash */ }
    });
    socket.on('yavela:rematch', (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const id = String(data.matchId ?? '');
            const m = rematch(id, uid());
            if (!m)
                return ack(err('Cannot start another.'));
            clearTimers(id);
            broadcastState(io, id);
            broadcastList(io);
            ack(ok(null));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    /** Back after a drop or a reload — the same seat, the same score. */
    socket.on('yavela:resume', (cb) => {
        const ack = ackOf(cb);
        try {
            const m = resumeForUser(uid(), socket.id);
            if (!m)
                return ack(ok(null));
            socket.join(ROOM(m.id));
            broadcastState(io, m.id);
            ack(ok(publicView(m)));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
}
export function handleYavelaDisconnect(io, socketId) {
    const id = disconnectSocket(socketId);
    if (!id)
        return;
    afterLeave(io, id);
}
//# sourceMappingURL=yavela.js.map