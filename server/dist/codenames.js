import { ok, err, } from './types/index.js';
import { createMatch, getMatch, getMatchByCode, listMatches, joinMatch, switchTeam, setSpymaster, leaveMatch, startMatch, giveClue, guessCard, passTurn, rematch, disconnectSocket, getSafeState, resumeForUser, spectateMatch, leaveSpectator, isSpectator, listWatchable, kickFromTable, transferHost, nudge, tableOf, allMatches } from './services/codenamesService.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
import { trackCompletion, ADAPTERS } from './services/gameProgressService.js';
const ROOM = (id) => `cn:${id}`;
function userId(socket) { return socket.data.profileId ?? socket.id; }
function broadcastState(io, matchId) {
    const m = getMatch(matchId);
    if (!m)
        return;
    // XP is for the players only: the kit's adapter reads m.players, never the watchers.
    trackCompletion(ADAPTERS.codenames, m);
    // Resolved by identity so a reconnected player keeps receiving state — see lib/liveSocket. The audience
    // gets the same broadcast, each viewer their own version of it (a watcher's has no key in it).
    emitToPlayers(io, [...m.players, ...m.spectators], 'cn:state', p => getSafeState(m, p.userId), (p, sid) => {
        p.socketId = sid;
        p.connected = true;
    });
}
function broadcastList(io) { io.emit('cn:list_update', listMatches()); }
/** After anything that changed who is at a table: everyone's screen, and the open list (its host's name). Untimed — no clocks. */
function settle(io, matchId, m) {
    if (m)
        broadcastState(io, matchId);
    broadcastList(io);
}
/**
 * Stand up from a table — a player or a watcher. The table carries on without them (see removePlayer in
 * the service): this is not "close the room", whoever leaves, the host included.
 */
function standUp(io, socket, matchId) {
    const cur = getMatch(matchId);
    if (!cur)
        return;
    const me = userId(socket);
    const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
    socket.leave(ROOM(matchId));
    settle(io, matchId, m);
}
/** One table at a time: sitting down anywhere first stands them up from wherever they were. */
function leaveOtherTable(io, socket, keepMatchId) {
    const cur = tableOf(userId(socket));
    if (cur && cur.id !== keepMatchId)
        standUp(io, socket, cur.id);
}
export function registerCodenamesHandlers(io, socket) {
    const uid = () => userId(socket);
    registerTableExtras(io, socket, {
        lobby: { all: allMatches, get: getMatch, over: 'finished', lobby: 'waiting', rematch: rematch },
        prefix: 'cn',
        label: 'Codenames',
        room: ROOM,
        getMatch,
        getMatchByCode,
        spectate: spectateMatch,
        kick: kickFromTable,
        transferHost,
        nudge,
        listWatchable,
        stateFor: getSafeState,
        broadcast: broadcastState,
        settle,
        leaveOther: leaveOtherTable,
    });
    socket.on('cn:list', (cb) => { try {
        cb(ok(listMatches()));
    }
    catch (e) {
        cb(err(e.message));
    } });
    socket.on('cn:create', async (data, cb) => {
        try {
            const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
            leaveOtherTable(io, socket);
            const who = await whoIsProfile(socket.data.profileId);
            const m = createMatch(uid(), socket.id, nickname, { maxPlayers: Number(data?.maxPlayers ?? 8) }, who);
            socket.join(ROOM(m.id));
            broadcastList(io);
            cb(ok(getSafeState(m, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('cn:join', async (data, cb) => {
        try {
            const code = String(data?.code ?? '').trim().toUpperCase();
            const nickname = String(data?.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
            const m = getMatchByCode(code);
            if (!m)
                return cb(err('Match not found'));
            leaveOtherTable(io, socket, m.id);
            const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
            if (!result)
                return cb(err('Cannot join — full or already started'));
            socket.join(ROOM(m.id));
            if (result.isNew)
                broadcastState(io, m.id);
            broadcastList(io);
            cb(ok(getSafeState(result.match, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    const simple = (event, fn, failMsg) => socket.on(event, (data, cb) => {
        try {
            const m = fn(String(data?.matchId), uid());
            if (!m)
                return cb(err(failMsg));
            broadcastState(io, m.id);
            broadcastList(io);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    simple('cn:switch_team', switchTeam, 'Cannot switch');
    simple('cn:spymaster', setSpymaster, 'Cannot set spymaster');
    simple('cn:start', startMatch, 'Cannot start — each team needs a spymaster + operative');
    simple('cn:pass', passTurn, 'Cannot pass');
    simple('cn:rematch', rematch, 'Cannot rematch');
    /** Back after a drop or a reload — a player or a watcher. See lies.ts for the reasoning. */
    socket.on('cn:resume', (cb) => {
        try {
            const m = resumeForUser(uid(), socket.id);
            if (!m)
                return cb(ok(null));
            socket.join(ROOM(m.id));
            broadcastState(io, m.id);
            cb(ok(getSafeState(m, uid())));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    /**
     * Leaving never closes the table for the others. Whoever walks out — a player, a watcher, the host — is
     * simply gone, and the game goes on without them while it still can (see removePlayer).
     */
    socket.on('cn:leave', (data, cb) => {
        try {
            standUp(io, socket, String(data?.matchId));
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('cn:clue', (data, cb) => {
        try {
            const m = giveClue(String(data?.matchId), uid(), String(data?.word), Number(data?.number));
            if (!m)
                return cb(err('Cannot give clue'));
            broadcastState(io, m.id);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
    socket.on('cn:guess', (data, cb) => {
        try {
            const matchId = String(data?.matchId);
            const m = guessCard(matchId, uid(), Number(data?.index));
            if (!m)
                return cb(err('Cannot guess'));
            broadcastState(io, matchId);
            if (m.status === 'finished')
                broadcastList(io);
            cb(ok(null));
        }
        catch (e) {
            cb(err(e.message));
        }
    });
}
export function handleCodenamesDisconnect(io, socketId) {
    const matchId = disconnectSocket(socketId);
    if (!matchId)
        return;
    settle(io, matchId, getMatch(matchId));
}
//# sourceMappingURL=codenames.js.map