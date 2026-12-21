import { ok, err, } from './types/index.js';
import { setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch, kickFromTable, transferHost, nudge, startMatch, advance, act, vote, setSettings, rematch, again, resumeForUser, disconnectSocket, sweepIdle, activeMatches, stateFor, tableOf, ENGINE, RESULTS_MS, addBot, removeBot, setBotChatHook, say, audience, history, chatMute, nominate, claim, endMyTurn, splitPick, setTestHooks, skipDiscussion, reactGate, voiceReady, voiceStall, voiceTick, allMatches } from './services/mfnService.js';
import { E } from './services/mfnStrings.js';
import { kingRecord } from './services/kingStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
const ROOM = (id) => `mfn:${id}`;
const userId = (s) => s.data.profileId ?? s.id;
setMatchRecorder(r => { void kingRecord('mfn', r); });
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    emitToPlayers(io, [...m.players, ...m.spectators], 'mfn:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io) { io.emit('mfn:list_update', listMatches()); }
/** A line of the table chat goes to everybody, or (a ghost's) to the expelled and the watchers only. */
function sendLine(io, m, line, ghost) {
    emitToPlayers(io, audience(m, ghost), 'mfn:tchat', () => ({ id: m.id, ...line }));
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
            console.warn('[mfn] a room could not be moved on:', e?.message ?? e);
            continue;
        }
        if (!out)
            continue;
        broadcastState(io, m.id);
        if (m.status !== 'play')
            broadcastList(io);
    }
    // the speaker's voice line (relay rooms: the server sees his packets): told to rebuild it, or the table gets a banner
    for (const m of activeMatches()) {
        const v = voiceTick(m, now);
        if (v.rebuild)
            sendVoiceRebuild(io, m, v.rebuild);
        if (v.changed || v.rebuild)
            broadcastState(io, m.id);
    }
    if (now - lastSweep > 1000) {
        lastSweep = now;
        for (const id of sweepIdle(now)) {
            io.to(ROOM(id)).emit('mfn:gone', { id });
            broadcastList(io);
        }
    }
    if (activeMatches().length === 0 && loop) {
        clearInterval(loop);
        loop = null;
    }
}
/** Tell the speaker's own phone to make its voice line again (only his: the others' lines are healthy). */
function sendVoiceRebuild(io, m, id) {
    const p = m.players.find(x => x.userId === id);
    if (p)
        emitToPlayers(io, [p], 'mfn:voice_rebuild', () => ({ id: m.id }));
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
        io.to(ROOM(matchId)).emit('mfn:gone', { id: matchId });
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
export function registerMfnHandlers(io, socket) {
    const uid = () => userId(socket);
    const engineOk = (d) => d.engine === undefined || d.engine === ENGINE;
    setBotChatHook((m, line) => sendLine(io, m, line, false));
    registerTableExtras(io, socket, {
        lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch, returnMs: RESULTS_MS },
        prefix: 'mfn', bots: { add: addBot, remove: removeBot }, label: 'მაფიის ღამე', room: ROOM, getMatch, getMatchByCode, spectate: spectateMatch, kick: kickFromTable, transferHost, nudge,
        listWatchable, stateFor, broadcast: broadcastState, settle, leaveOther: leaveOtherTable, onWatch: () => { }, noChat: true, reactGate, onPrivacy: m => { m.settings.isPrivate = !!m.isPrivate; },
    });
    const on = (event, handler) => socket.on(`mfn:${event}`, (a, b) => {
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
        const m = createMatch(uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId), { name: d.name, maxPlayers: d.maxPlayers, isPrivate: d.isPrivate === true });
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
    /** A night choice `{ kind, target }`: only he is answered, and the room is told nothing of it. */
    on('act', run((id, d) => act(id, uid(), d.action)));
    on('nominate', run((id, d) => nominate(id, uid(), d.target ?? null), true));
    on('claim', run((id, d) => claim(id, uid(), d.role)));
    on('split', run((id, d) => splitPick(id, uid(), d.ids), true));
    on('test_hooks', run((id, d) => setTestHooks(id, uid(), d)));
    on('end_turn', run(id => endMyTurn(id, uid()), true));
    on('skip', run((id, d) => skipDiscussion(id, uid(), d.on !== false), true));
    on('vote', run((id, d) => vote(id, uid(), d.target ?? ''), true));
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
    // The voice line of a one-person turn: a phone says it is ready (the next speaker, and the speaker at the start of his turn), or a listener hears nothing.
    on('voice_ready', (d, ack) => {
        const m = getMatch(String(d.matchId ?? ''));
        const r = m ? voiceReady(m.id, uid(), d.ok !== false, d.why) : null;
        if (m && r?.role === 'now')
            broadcastState(io, m.id);
        ack(r ? ok(r) : err('not now'));
    });
    on('voice_stall', (d, ack) => {
        const m = getMatch(String(d.matchId ?? ''));
        if (!m)
            return ack(err('not now'));
        const r = voiceStall(m.id, uid());
        if (r.act === 'rebuild' && r.speaker)
            sendVoiceRebuild(io, m, r.speaker);
        if (r.act === 'banner')
            broadcastState(io, m.id);
        ack(ok({ act: r.act }));
    });
    // The table chat, with two channels while the game is on (see services/mfnService.ts): the living (only in the discussion and their own turn); the ghosts.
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
export function handleMfnDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, getMatch(matchId));
}
//# sourceMappingURL=mfn.js.map