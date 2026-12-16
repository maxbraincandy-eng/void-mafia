import { ok, err, } from './types/index.js';
import { setMatchRecorder, setChangeHook, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch, kickFromTable, transferHost, nudge, startMatch, advance, act, ready, vote, setSettings, rematch, again, resumeForUser, disconnectSocket, sweepIdle, activeMatches, stateFor, tableOf, ENGINE, RESULTS_MS, addBot, removeBot, setBotChatHook, say, audience, history, chatMute, setPrivacy, reactGate, allMatches } from './services/gspService.js';
import { E } from './services/gspStrings.js';
import { kingRecord } from './services/kingStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
const ROOM = (id) => `gsp:${id}`;
const userId = (s) => s.data.profileId ?? s.id;
setMatchRecorder(r => { void kingRecord('gsp', r); });
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    emitToPlayers(io, [...m.players, ...m.spectators], 'gsp:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io) { io.emit('gsp:list_update', listMatches()); }
/** A line of the table chat goes to everybody, or (a ghost's) to the expelled and the watchers only. */
function sendLine(io, m, line, ghost) {
    emitToPlayers(io, audience(m, ghost), 'gsp:tchat', () => ({ id: m.id, ...line }));
}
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
            console.warn('[gsp] a room could not be moved on:', e?.message ?? e);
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
            io.to(ROOM(id)).emit('gsp:gone', { id });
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
        io.to(ROOM(matchId)).emit('gsp:gone', { id: matchId });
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
export function registerGspHandlers(io, socket) {
    const uid = () => userId(socket);
    const engineOk = (d) => d.engine === undefined || d.engine === ENGINE;
    setChangeHook(m => broadcastState(io, m.id));
    setBotChatHook((m, line) => sendLine(io, m, line, false));
    registerTableExtras(io, socket, {
        lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch, returnMs: RESULTS_MS },
        prefix: 'gsp', bots: { add: addBot, remove: removeBot }, label: 'ჭორიანი სოფელი', room: ROOM, getMatch, getMatchByCode, spectate: spectateMatch, kick: kickFromTable, transferHost, nudge,
        listWatchable, stateFor, broadcast: broadcastState, settle, leaveOther: leaveOtherTable, onWatch: () => { }, noChat: true, reactGate,
    });
    const on = (event, handler) => socket.on(`gsp:${event}`, (a, b) => {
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
    on('create', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(E.stale));
        const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
        leaveOtherTable(io, socket);
        const m = createMatch(uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
        socket.join(ROOM(m.id));
        broadcastList(io);
        ack(ok(stateFor(m, uid())));
    });
    on('join', async (d, ack) => {
        if (!engineOk(d))
            return ack(err(E.stale));
        const code = String(d.code ?? '').trim().toUpperCase();
        const nickname = String(d.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
        const m = getMatchByCode(code);
        if (!m)
            return ack(err(E.noRoom));
        leaveOtherTable(io, socket, m.id);
        const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
        if (!result)
            return ack(err(E.cannotJoin));
        socket.join(ROOM(m.id));
        if (result.isNew)
            broadcastState(io, m.id);
        broadcastList(io);
        ack(ok(stateFor(result.match, uid())));
    });
    on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });
    const run = (fn, kick = false) => (d, ack) => {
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
    on('settings', run((id, d) => setSettings(id, uid(), d.settings)));
    on('start', run(id => startMatch(id, uid()), true));
    /** A Gossiper's choice for the night (target and / or rumor): only he is answered, and the room is told nothing of it. */
    on('act', run((id, d) => act(id, uid(), d.action)));
    /** "🙈 არ მინდა ჩემზე ჭორები": the person's own switch, in the lobby. */
    on('privacy', run((id, d) => setPrivacy(id, uid(), d.on === true)));
    on('ready', run((id, d) => ready(id, uid(), d.on !== false), true));
    on('vote', run((id, d) => vote(id, uid(), d.target), true));
    on('rematch', (d, ack) => { run(id => rematch(id, uid()))(d, ack); broadcastList(io); });
    on('again', (d, ack) => { run(id => again(id, uid()), true)(d, ack); broadcastList(io); });
    on('resume', (_d, ack) => {
        const m = resumeForUser(uid(), socket.id);
        if (!m)
            return ack(ok(null));
        socket.join(ROOM(m.id));
        ensureLoop(io);
        broadcastState(io, m.id);
        ack(ok(stateFor(m, uid())));
    });
    // The table chat, with two channels while the game is on (see services/gspService.ts): the living (silent at night, and the silenced never); the ghosts.
    on('tchat', (d, ack) => {
        const m = getMatch(String(d.matchId));
        if (!m)
            return ack(err('Match not found'));
        const r = say(m, uid(), d.text);
        if (r === null)
            return ack(err('Cannot write'));
        if (typeof r === 'string')
            return ack(err(r));
        sendLine(io, m, r.line, r.ghost);
        ack(ok(null));
    });
    on('tchat_hist', (d, ack) => {
        const m = getMatch(String(d.matchId));
        ack(m && (m.players.some(p => p.userId === uid()) || m.spectators.some(s => s.userId === uid())) ? ok(history(m, uid())) : err('Match not found'));
    });
    on('tchat_mute', (d, ack) => {
        const m = getMatch(String(d.matchId));
        ack(m && chatMute(m, uid(), String(d.targetUserId), d.on !== false) ? ok(null) : err('Cannot silence them'));
    });
}
export function handleGspDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, getMatch(matchId));
}
//# sourceMappingURL=gsp.js.map