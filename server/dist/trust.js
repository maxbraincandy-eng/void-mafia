import { ok, err, } from './types/index.js';
import { setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch, kickFromTable, transferHost, nudge, addBot, removeBot, startMatch, advance, choose, setSettings, rematch, emote, resumeForUser, disconnectSocket, sweepIdle, activeMatches, stateFor, tableOf, ENGINE, allMatches } from './services/trustService.js';
import { kingRecord } from './services/kingStats.js';
import { recordMatch, getBoard } from './services/trustStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
const ROOM = (id) => `trust:${id}`;
const userId = (s) => s.data.profileId ?? s.id;
setMatchRecorder(r => { void kingRecord('trust', r); void recordMatch(r).catch(e => console.warn('[trust] a game could not be kept:', e?.message ?? e)); });
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    emitToPlayers(io, [...m.players, ...m.spectators], 'trust:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io) { io.emit('trust:list_update', listMatches()); }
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
            console.warn('[trust] a room could not be moved on:', e?.message ?? e);
            continue;
        }
        if (!out)
            continue;
        broadcastState(io, m.id);
        if (m.status !== 'play')
            broadcastList(io);
    }
    if (now - lastSweep > 1000) {
        lastSweep = now;
        for (const id of sweepIdle(now)) {
            io.to(ROOM(id)).emit('trust:gone', { id });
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
        io.to(ROOM(matchId)).emit('trust:gone', { id: matchId });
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
export function registerTrustHandlers(io, socket) {
    const uid = () => userId(socket);
    const engineOk = (d) => d.engine === undefined || d.engine === ENGINE;
    const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';
    registerTableExtras(io, socket, {
        lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch: rematch },
        prefix: 'trust', label: 'ნდობა თუ ღალატი', room: ROOM, getMatch, getMatchByCode, spectate: spectateMatch, kick: kickFromTable, transferHost, nudge,
        listWatchable, stateFor, broadcast: broadcastState,
        bots: { add: (id, by) => addBot(id, by), remove: removeBot }, settle, leaveOther: leaveOtherTable, onWatch: () => { },
    });
    const on = (event, handler) => socket.on(`trust:${event}`, (a, b) => {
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
    on('list', (_d, ack) => ack(ok(listMatches())));
    on('board', async (d, ack) => ack(ok(await getBoard(d.scope === 'season' ? 'season' : 'all', socket.data.profileId ?? null))));
    on('create', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(STALE));
        const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
        leaveOtherTable(io, socket);
        const m = createMatch(uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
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
    const act = (fn, kick = false) => (d, ack) => {
        const id = String(d.matchId ?? '');
        const r = fn(id, d);
        if (!r.ok)
            return ack(err(r.error ?? 'error'));
        if (kick) {
            const m = getMatch(id);
            if (m)
                advance(m);
            ensureLoop(io);
        }
        broadcastState(io, id);
        ack(ok(null));
    };
    on('settings', act((id, d) => setSettings(id, uid(), d.settings)));
    on('start', act((id) => startMatch(id, uid()), true));
    /** A secret choice: 🤝 split or 🗡 steal. Only "chosen" is told to the room. */
    on('choose', act((id, d) => choose(id, uid(), d.choice), true));
    on('rematch', (d, ack) => { act((id) => rematch(id, uid()))(d, ack); broadcastList(io); });
    on('emote', (d, ack) => {
        const id = String(d.matchId ?? '');
        const e = emote(id, uid(), d.e);
        if (e)
            io.to(ROOM(id)).emit('trust:emote', { id, ...e });
        ack(ok(null));
    });
    on('resume', (_d, ack) => {
        const m = resumeForUser(uid(), socket.id);
        if (!m)
            return ack(ok(null));
        socket.join(ROOM(m.id));
        ensureLoop(io);
        broadcastState(io, m.id);
        ack(ok(stateFor(m, uid())));
    });
}
export function handleTrustDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, getMatch(matchId));
}
//# sourceMappingURL=trust.js.map