import { ok, err, } from './types/index.js';
import { setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch, kickFromTable, transferHost, nudge, startMatch, advance, setOptions, submitDrawing, vote, rematch, emote, resumeForUser, disconnectSocket, sweepIdle, activeMatches, stateFor, drawingsOf, tableOf, ENGINE, allMatches } from './services/galService.js';
import { kingRecord } from './services/kingStats.js';
import { recordMatch, getBoard } from './services/galStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
const ROOM = (id) => `gal:${id}`;
const userId = (s) => s.data.profileId ?? s.id;
setMatchRecorder(r => { void kingRecord('gal', r); void recordMatch(r).catch(e => console.warn('[gal] a match could not be kept:', e?.message ?? e)); });
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    emitToPlayers(io, [...m.players, ...m.spectators], 'gal:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
/** The drawings, to each person (each is told which is their own during the vote). */
function sendDrawings(io, m) {
    if (!drawingsOf(m))
        return;
    emitToPlayers(io, [...m.players, ...m.spectators], 'gal:drawings', p => drawingsOf(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io) { io.emit('gal:list_update', listMatches()); }
const LOOP_MS = 250;
let loop = null;
let lastSweep = 0;
function tick(io) {
    const now = Date.now();
    for (const m of activeMatches()) {
        let out = null;
        try {
            out = advance(m, now);
        }
        catch (e) {
            console.warn('[gal] a room could not be moved on:', e?.message ?? e);
            continue;
        }
        if (!out)
            continue;
        if (out.closed) {
            io.to(ROOM(m.id)).emit('gal:gone', { id: m.id });
            broadcastList(io);
            continue;
        }
        broadcastState(io, m.id);
        if (out.drawings)
            sendDrawings(io, m);
        if (m.status !== 'play') {
            sendDrawings(io, m);
            broadcastList(io);
        }
    }
    if (now - lastSweep > 1000) {
        lastSweep = now;
        for (const id of sweepIdle(now)) {
            io.to(ROOM(id)).emit('gal:gone', { id });
            broadcastList(io);
        }
    }
    if (activeMatches().length === 0 && loop) {
        clearInterval(loop);
        loop = null;
    }
}
function ensureLoop(io) {
    if (loop)
        return;
    loop = setInterval(() => tick(io), LOOP_MS);
    loop.unref();
}
function settle(io, matchId, m) {
    if (m)
        broadcastState(io, matchId);
    else
        io.to(ROOM(matchId)).emit('gal:gone', { id: matchId });
    broadcastList(io);
}
function standUp(io, socket, matchId) {
    const cur = getMatch(matchId);
    if (!cur)
        return;
    const me = userId(socket);
    const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
    socket.leave(ROOM(matchId));
    settle(io, matchId, m);
}
function leaveOtherTable(io, socket, keepMatchId) {
    const cur = tableOf(userId(socket));
    if (cur && cur.id !== keepMatchId)
        standUp(io, socket, cur.id);
}
export function registerGalHandlers(io, socket) {
    const uid = () => userId(socket);
    const engineOk = (d) => d.engine === undefined || d.engine === ENGINE;
    const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';
    registerTableExtras(io, socket, {
        lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch: rematch },
        prefix: 'gal',
        label: 'გალერეა',
        room: ROOM,
        getMatch,
        getMatchByCode,
        spectate: spectateMatch,
        kick: kickFromTable,
        transferHost,
        nudge,
        listWatchable,
        stateFor,
        broadcast: broadcastState,
        settle,
        leaveOther: leaveOtherTable,
        onWatch: (s, m) => { const d = drawingsOf(m, userId(s)); if (d)
            s.emit('gal:drawings', d); },
    });
    const on = (event, handler) => socket.on(`gal:${event}`, (a, b) => {
        const [data, ack] = unpack(a, b);
        try {
            const r = handler(data, ack);
            if (r && typeof r.catch === 'function')
                r.catch(e => ack(err(e?.message ?? 'error')));
        }
        catch (e) {
            ack(err(e?.message ?? 'error'));
        }
    });
    on('time', (_d, ack) => ack(ok({ now: Date.now() })));
    on('list', (_d, ack) => ack(ok(listMatches())));
    on('board', async (d, ack) => ack(ok(await getBoard(d.scope === 'season' ? 'season' : 'all', socket.data.profileId ?? null))));
    on('create', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(STALE));
        const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
        leaveOtherTable(io, socket);
        const who = await whoIsProfile(socket.data.profileId);
        const m = createMatch(uid(), socket.id, nickname, { rounds: d.rounds, time: d.time, twists: d.twists }, who);
        socket.join(ROOM(m.id));
        broadcastList(io);
        ack(ok(stateFor(m, uid())));
    });
    on('join', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(STALE));
        const code = String(d.code ?? '').trim().toUpperCase();
        const nickname = String(d.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
        const m = getMatchByCode(code);
        if (!m)
            return ack(err('ოთახი ვერ ვიპოვე.'));
        leaveOtherTable(io, socket, m.id);
        const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
        if (!result)
            return ack(err('ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო. შეგიძლია მაყურებლად შეხვიდე.'));
        socket.join(ROOM(m.id));
        if (result.isNew)
            broadcastState(io, m.id);
        broadcastList(io);
        ack(ok(stateFor(result.match, uid())));
    });
    on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });
    on('options', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = setOptions(id, uid(), d);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        broadcastList(io);
        ack(ok(null));
    });
    on('start', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = startMatch(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        ensureLoop(io);
        broadcastState(io, id);
        broadcastList(io);
        ack(ok(null));
    });
    /** A drawing, once: the strokes. */
    on('draw', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = submitDrawing(id, uid(), d.strokes);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    /** A vote: up to three drawings by their place in the order shown. */
    on('vote', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = vote(id, uid(), d.ids);
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        ack(ok(null));
    });
    on('rematch', (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = rematch(id, uid());
        if (!r.ok)
            return ack(err(r.error));
        broadcastState(io, id);
        broadcastList(io);
        ack(ok(null));
    });
    on('emote', (d, ack) => {
        const id = String(d.matchId ?? '');
        const e = emote(id, uid(), d.e);
        if (e)
            io.to(ROOM(id)).emit('gal:emote', { id, ...e });
        ack(ok(null));
    });
    /** Back after a drop or a reload — the same seat, the same room, and the drawings if there are any to see. */
    on('resume', (_d, ack) => {
        const m = resumeForUser(uid(), socket.id);
        if (!m)
            return ack(ok(null));
        socket.join(ROOM(m.id));
        ensureLoop(io);
        broadcastState(io, m.id);
        ack(ok(stateFor(m, uid())));
        const dr = drawingsOf(m, uid());
        if (dr)
            socket.emit('gal:drawings', dr);
    });
}
export function handleGalDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, getMatch(matchId));
}
//# sourceMappingURL=gal.js.map