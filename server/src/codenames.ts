/**
 * Codenames socket handlers (untimed). UNO socket-module pattern. State is
 * per-viewer: only spymasters see the colour key — never a watcher.
 *
 * What every table has the same way (cn:spectate, cn:watch_list, cn:kick,
 * cn:transfer_host, cn:nudge) is answered by the shared kit (lib/tableSockets).
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, joinMatch, switchTeam, setSpymaster,
  leaveMatch, startMatch, giveClue, guessCard, passTurn, rematch, disconnectSocket, getSafeState,
  resumeForUser, spectateMatch, leaveSpectator, isSpectator, listWatchable, kickFromTable, transferHost, nudge,
  tableOf, type CnMatch, allMatches } from './services/codenamesService.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
import { trackCompletion, ADAPTERS } from './services/gameProgressService.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const ROOM = (id: string) => `cn:${id}`;
function userId(socket: AppSocket): string { return socket.data.profileId ?? socket.id; }

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  // XP is for the players only: the kit's adapter reads m.players, never the watchers.
  trackCompletion(ADAPTERS.codenames, m);
  // Resolved by identity so a reconnected player keeps receiving state — see lib/liveSocket. The audience
  // gets the same broadcast, each viewer their own version of it (a watcher's has no key in it).
  emitToPlayers(io, [...m.players, ...m.spectators], 'cn:state', p => getSafeState(m, p.userId), (p, sid) => {
    p.socketId = sid;
    p.connected = true;
  });
}
function broadcastList(io: AppServer): void { io.emit('cn:list_update' as any, listMatches()); }

/** After anything that changed who is at a table: everyone's screen, and the open list (its host's name). Untimed — no clocks. */
function settle(io: AppServer, matchId: string, m: CnMatch | null): void {
  if (m) broadcastState(io, matchId);
  broadcastList(io);
}

/**
 * Stand up from a table — a player or a watcher. The table carries on without them (see removePlayer in
 * the service): this is not "close the room", whoever leaves, the host included.
 */
function standUp(io: AppServer, socket: AppSocket, matchId: string): void {
  const cur = getMatch(matchId);
  if (!cur) return;
  const me = userId(socket);
  const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
  socket.leave(ROOM(matchId));
  settle(io, matchId, m);
}

/** One table at a time: sitting down anywhere first stands them up from wherever they were. */
function leaveOtherTable(io: AppServer, socket: AppSocket, keepMatchId?: string): void {
  const cur = tableOf(userId(socket));
  if (cur && cur.id !== keepMatchId) standUp(io, socket, cur.id);
}

export function registerCodenamesHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);

  registerTableExtras<CnMatch>(io, socket, {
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

  socket.on('cn:list' as any, (cb: (r: any) => void) => { try { cb(ok(listMatches())); } catch (e: any) { cb(err(e.message)); } });

  socket.on('cn:create' as any, async (data: { nickname?: string; maxPlayers?: number }, cb: (r: any) => void) => {
    try {
      const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
      leaveOtherTable(io, socket);
      const who = await whoIsProfile(socket.data.profileId);
      const m = createMatch(uid(), socket.id, nickname, { maxPlayers: Number(data?.maxPlayers ?? 8) }, who);
      socket.join(ROOM(m.id)); broadcastList(io); cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('cn:join' as any, async (data: { code: string; nickname?: string }, cb: (r: any) => void) => {
    try {
      const code = String(data?.code ?? '').trim().toUpperCase();
      const nickname = String(data?.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
      const m = getMatchByCode(code);
      if (!m) return cb(err('Match not found'));
      leaveOtherTable(io, socket, m.id);
      const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
      if (!result) return cb(err('Cannot join — full or already started'));
      socket.join(ROOM(m.id));
      if (result.isNew) broadcastState(io, m.id);
      broadcastList(io);
      cb(ok(getSafeState(result.match, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  const simple = (event: string, fn: (matchId: string, uid: string) => any, failMsg: string) =>
    socket.on(event as any, (data: { matchId: string }, cb: (r: any) => void) => {
      try { const m = fn(String(data?.matchId), uid()); if (!m) return cb(err(failMsg)); broadcastState(io, m.id); broadcastList(io); cb(ok(null)); }
      catch (e: any) { cb(err(e.message)); }
    });

  simple('cn:switch_team', switchTeam, 'Cannot switch');
  simple('cn:spymaster', setSpymaster, 'Cannot set spymaster');
  simple('cn:start', startMatch, 'Cannot start — each team needs a spymaster + operative');
  simple('cn:pass', passTurn, 'Cannot pass');
  simple('cn:rematch', rematch, 'Cannot rematch');

  /** Back after a drop or a reload — a player or a watcher. See lies.ts for the reasoning. */
  socket.on('cn:resume' as any, (cb: (r: any) => void) => {
    try {
      const m = resumeForUser(uid(), socket.id);
      if (!m) return cb(ok(null));
      socket.join(ROOM(m.id));
      broadcastState(io, m.id);
      cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  /**
   * Leaving never closes the table for the others. Whoever walks out — a player, a watcher, the host — is
   * simply gone, and the game goes on without them while it still can (see removePlayer).
   */
  socket.on('cn:leave' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { standUp(io, socket, String(data?.matchId)); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  socket.on('cn:clue' as any, (data: { matchId: string; word: string; number: number }, cb: (r: any) => void) => {
    try {
      const m = giveClue(String(data?.matchId), uid(), String(data?.word), Number(data?.number));
      if (!m) return cb(err('Cannot give clue'));
      broadcastState(io, m.id); cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('cn:guess' as any, (data: { matchId: string; index: number }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = guessCard(matchId, uid(), Number(data?.index));
      if (!m) return cb(err('Cannot guess'));
      broadcastState(io, matchId);
      if (m.status === 'finished') broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });
}

export function handleCodenamesDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
