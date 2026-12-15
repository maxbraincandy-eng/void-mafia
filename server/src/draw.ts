/**
 * დახაზე & გამოიცანი socket handlers: phased turn timers (choose → draw →
 * turn-end), live stroke relay, and guess handling. UNO socket-module pattern.
 *
 * Watchers sit in the match's socket.io room like the players, so the live
 * strokes reach them; what they are sent of the state is their own version
 * (never the word). Watching, removing, handing over and waking up are the
 * table kit's (lib/tableSockets.ts) — this module gives it the adapter.
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, joinMatch, leaveMatch,
  allMatches, startMatch, chooseWord, autoChoose, guess, endTurn, nextTurn, rematch,
  disconnectSocket, getSafeState, addSeg, clearCanvas, resumeForUser, insiders,
  spectateMatch, leaveSpectator, isSpectator, listWatchable, kickFromTable, transferHost, nudge, tableOf,
  type DrawSeg, type DrawMatch,
} from './services/drawService.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile, type TableAdapter } from './lib/tableSockets.js';
import { trackCompletion, ADAPTERS } from './services/gameProgressService.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const ROOM = (id: string) => `draw:${id}`;
function userId(socket: AppSocket): string { return socket.data.profileId ?? socket.id; }

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  // Progress counts the players only; the watchers are sent the state, never credited.
  trackCompletion(ADAPTERS.draw, m);
  // Resolved by identity so a reconnected player keeps receiving state — see
  // lib/liveSocket. The audience gets the same broadcast, each viewer's own version of it.
  emitToPlayers(io, [...m.players, ...m.spectators], 'draw:state', p => getSafeState(m, p.userId), (p, sid) => {
    p.socketId = sid;
    p.connected = true;
  });
}
function broadcastList(io: AppServer): void { io.emit('draw:list_update' as any, listMatches()); }

const timers = new Map<string, NodeJS.Timeout>();
function clearT(id: string): void { const t = timers.get(id); if (t) { clearTimeout(t); timers.delete(id); } }

/** Schedule the next phase transition off the match's endsAt (token-guarded). Clears the clock of a match not in play. */
function schedule(io: AppServer, matchId: string): void {
  clearT(matchId);
  const m = getMatch(matchId);
  if (!m || (m.status !== 'choosing' && m.status !== 'drawing' && m.status !== 'turnend')) return;
  const token = m.endsAt;
  const phase = m.status;
  const t = setTimeout(() => {
    timers.delete(matchId);
    const cur = getMatch(matchId);
    if (!cur || cur.status !== phase || cur.endsAt !== token) return; // stale
    if (phase === 'choosing') autoChoose(matchId);
    else if (phase === 'drawing') endTurn(matchId);
    else nextTurn(matchId);
    broadcastState(io, matchId);
    if (getMatch(matchId)?.status === 'finished') broadcastList(io);
    schedule(io, matchId);
  }, Math.max(0, token - Date.now()));
  t.unref?.();
  timers.set(matchId, t);
}

/** After anything that changed who is at a table: the clock, everyone's screen, and the open list (its host's name). */
function settle(io: AppServer, matchId: string, m: DrawMatch | null): void {
  if (m) { schedule(io, matchId); broadcastState(io, matchId); } else clearT(matchId);
  broadcastList(io);
}

/** The strokes so far, or a viewer arriving mid-turn would look at an empty canvas. */
function sendCanvas(socket: AppSocket, m: DrawMatch): void {
  if (m.status === 'drawing' && m.segs.length) socket.emit('draw:canvas' as any, m.segs);
}

/**
 * Stand up from a table — a player or a watcher. The table carries on without them (see
 * removePlayer in the service): this is not "close the room", whoever leaves, the host included.
 */
function standUp(io: AppServer, socket: AppSocket, matchId: string): void {
  const cur = getMatch(matchId);
  if (!cur) return;
  const me = userId(socket);
  const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
  socket.leave(ROOM(matchId));
  settle(io, matchId, m);
}

/** One table at a time: sitting down anywhere first stands up from wherever they were. */
function leaveOtherTable(io: AppServer, socket: AppSocket, keepMatchId?: string): void {
  const cur = tableOf(userId(socket));
  if (cur && cur.id !== keepMatchId) standUp(io, socket, cur.id);
}

const adapter: TableAdapter<DrawMatch> = {
  lobby: { all: allMatches, get: getMatch, over: 'finished', lobby: 'waiting', rematch },
  noChat: true,
  prefix: 'draw',
  label: 'Draw',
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
  onWatch: sendCanvas,
};

export function registerDrawHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);

  // draw:spectate, :watch_list, :kick, :transfer_host, :nudge
  registerTableExtras(io, socket, adapter);

  socket.on('draw:list' as any, (cb: (r: any) => void) => { try { cb(ok(listMatches())); } catch (e: any) { cb(err(e.message)); } });

  socket.on('draw:create' as any, async (data: { nickname?: string; maxPlayers?: number; rounds?: number; drawSeconds?: number }, cb: (r: any) => void) => {
    try {
      const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
      leaveOtherTable(io, socket);
      const who = await whoIsProfile(socket.data.profileId);
      const m = createMatch(uid(), socket.id, nickname, { maxPlayers: Number(data?.maxPlayers ?? 8), rounds: Number(data?.rounds ?? 3), drawSeconds: Number(data?.drawSeconds ?? 70) }, who);
      socket.join(ROOM(m.id)); broadcastList(io); cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('draw:join' as any, async (data: { code: string; nickname?: string }, cb: (r: any) => void) => {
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
      // Send the current canvas so a mid-turn joiner sees the drawing so far.
      sendCanvas(socket, result.match);
      cb(ok(getSafeState(result.match, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  /** Back after a drop or a reload — see lies.ts for the reasoning. A watcher too. */
  socket.on('draw:resume' as any, (cb: (r: any) => void) => {
    try {
      const m = resumeForUser(uid(), socket.id);
      if (!m) return cb(ok(null));
      socket.join(ROOM(m.id));
      broadcastState(io, m.id);
      sendCanvas(socket, m);
      cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  /**
   * Leaving never closes the table for the others. Whoever walks out — a player, a watcher, the
   * host, the drawer — is simply gone, and the game goes on without them while two can still play.
   */
  socket.on('draw:leave' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { standUp(io, socket, String(data?.matchId)); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  socket.on('draw:start' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { const m = startMatch(String(data?.matchId), uid()); if (!m) return cb(err('Cannot start — need at least 2 players')); broadcastState(io, m.id); broadcastList(io); schedule(io, m.id); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  socket.on('draw:choose' as any, (data: { matchId: string; word: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = chooseWord(matchId, uid(), String(data?.word));
      if (!m) return cb(err('Cannot choose'));
      broadcastState(io, matchId); schedule(io, matchId); cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('draw:guess' as any, (data: { matchId: string; text: string }) => {
    try {
      const matchId = String(data?.matchId);
      const r = guess(matchId, uid(), String(data?.text ?? ''));
      if (!r) return;
      const ts = Date.now();
      if (r.kind === 'correct') {
        io.to(ROOM(matchId)).emit('draw:chat' as any, { system: true, nickname: r.nickname, text: 'გამოიცნო! ✓', ts });
        if (r.allGuessed) endTurn(matchId);
        broadcastState(io, matchId); // scores updated; guesser now sees the word
        schedule(io, matchId);
      } else if (r.kind === 'insider') {
        // It could give the word away: only to those who already know it, and back to whoever wrote it.
        const m = getMatch(matchId);
        if (!m) return;
        const to = insiders(m);
        if (!to.some(p => p.userId === uid())) socket.emit('draw:chat' as any, { system: false, nickname: r.nickname, text: r.text, ts });
        emitToPlayers(io, to, 'draw:chat', () => ({ system: false, nickname: r.nickname, text: r.text, ts }));
      } else {
        io.to(ROOM(matchId)).emit('draw:chat' as any, { system: false, nickname: r.nickname, text: r.text, ts });
      }
    } catch { /* ignore */ }
  });

  // Live stroke relay — drawer only. Relay to the room (players and watchers), accumulate for late arrivals.
  socket.on('draw:seg' as any, (data: { matchId: string; seg: DrawSeg }) => {
    try {
      const matchId = String(data?.matchId);
      const seg = data?.seg;
      if (!seg) return;
      if (!addSeg(matchId, uid(), seg)) return;
      socket.to(ROOM(matchId)).emit('draw:seg' as any, seg);
    } catch { /* ignore */ }
  });
  socket.on('draw:clear' as any, (data: { matchId: string }) => {
    try { const matchId = String(data?.matchId); if (clearCanvas(matchId, uid())) socket.to(ROOM(matchId)).emit('draw:clear' as any, {}); } catch { /* ignore */ }
  });

  socket.on('draw:rematch' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { const m = rematch(String(data?.matchId), uid()); if (!m) return cb(err('Cannot rematch')); clearT(m.id); broadcastState(io, m.id); broadcastList(io); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });
}

export function handleDrawDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
