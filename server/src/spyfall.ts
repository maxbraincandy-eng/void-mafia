/**
 * ჯაშუში (Spyfall) socket handlers + discussion timer + accusation timer
 * + per-match voice. Follows the UNO/Alias socket-module pattern.
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, joinMatch,
  leaveMatch, startMatch, beginVoting, castVote, spyGuess,
  startAccusation, respondAccusation, forceResolveAccusation,
  nextRound, rematch, disconnectSocket, getSafeState, resumeForUser,
  spectateMatch, leaveSpectator, isSpectator, listWatchable, kickFromTable, transferHost, nudge, tableOf,
  type SpyfallMatch, allMatches } from './services/spyfallService.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
import {
  voiceJoin as spyVoiceJoin,
  voiceLeave as spyVoiceLeave,
  voiceGetMatchId as spyVoiceGetMatchId,
} from './services/spyfallVoiceService.js';
import { buildIceConfig } from './lib/iceConfig.js';
import { trackCompletion, ADAPTERS } from './services/gameProgressService.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const ROOM = (id: string) => `spyfall:${id}`;
function userId(socket: AppSocket): string { return socket.data.profileId ?? socket.id; }

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  trackCompletion(ADAPTERS.spyfall, m);
  // Resolved by identity so a reconnected player keeps receiving state — see
  // lib/liveSocket. The audience gets the same broadcast, each viewer their own
  // version of it (a watcher's has no card in it — see getSafeState).
  emitToPlayers(io, [...m.players, ...m.spectators], 'spy:state', p => getSafeState(m, p.userId), (p, sid) => {
    p.socketId = sid;
    p.connected = true;
  });
}
function broadcastList(io: AppServer): void { io.emit('spy:list_update' as any, listMatches()); }

const discussTimers = new Map<string, NodeJS.Timeout>();
const accuseTimers = new Map<string, NodeJS.Timeout>();
function clearDiscussTimer(id: string): void { const t = discussTimers.get(id); if (t) { clearTimeout(t); discussTimers.delete(id); } }
function clearAccuseTimer(id: string): void { const t = accuseTimers.get(id); if (t) { clearTimeout(t); accuseTimers.delete(id); } }

/** When the discussion clock runs out, the round moves to voting. */
function scheduleDiscussEnd(io: AppServer, matchId: string): void {
  clearDiscussTimer(matchId);
  const m = getMatch(matchId);
  if (!m || m.status !== 'play' || m.accusation) return;
  const token = m.endsAt;
  const t = setTimeout(() => {
    discussTimers.delete(matchId);
    const cur = getMatch(matchId);
    if (!cur || cur.status !== 'play' || cur.accusation || cur.endsAt !== token) return; // stale
    beginVoting(matchId, null);
    broadcastState(io, matchId);
  }, Math.max(0, token - Date.now()));
  discussTimers.set(matchId, t);
}

/** A live accusation lapses after its deadline — silent jurors count as refusals. */
function scheduleAccuseTimeout(io: AppServer, matchId: string): void {
  clearAccuseTimer(matchId);
  const m = getMatch(matchId);
  if (!m || !m.accusation) return;
  const token = m.accusation.deadline;
  const t = setTimeout(() => {
    accuseTimers.delete(matchId);
    const cur = getMatch(matchId);
    if (!cur || !cur.accusation || cur.accusation.deadline !== token) return; // stale
    forceResolveAccusation(matchId);
    broadcastState(io, matchId);
    syncTimers(io, matchId);
  }, Math.max(0, token - Date.now()));
  accuseTimers.set(matchId, t);
}

/** Keep the discussion / accusation timers in step with the current match state. */
function syncTimers(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) { clearDiscussTimer(matchId); clearAccuseTimer(matchId); return; }
  if (m.status === 'play' && m.accusation) {
    clearDiscussTimer(matchId);
    scheduleAccuseTimeout(io, matchId);
  } else if (m.status === 'play') {
    clearAccuseTimer(matchId);
    scheduleDiscussEnd(io, matchId);
  } else {
    clearDiscussTimer(matchId);
    clearAccuseTimer(matchId);
  }
}

/** After anything that changed who is at a table: the clocks, everyone's screen, and the open list (its host's name). */
function settle(io: AppServer, matchId: string, m: SpyfallMatch | null): void {
  syncTimers(io, matchId);
  if (m) broadcastState(io, matchId);
  broadcastList(io);
}

/**
 * A socket that was in the legacy mesh voice of a match and is no longer at its table is taken out of it,
 * so the others' phones drop the connection (somebody removed must not go on being heard there).
 */
function dropFromMeshVoice(io: AppServer, socketId: string): void {
  const matchId = spyVoiceGetMatchId(socketId);
  if (!matchId) return;
  spyVoiceLeave(socketId);
  io.to(ROOM(matchId)).emit('spy:voice-peer-left' as any, { socketId });
  io.to(ROOM(matchId)).emit('spy:ptt-state' as any, { socketId, speaking: false });
}

/**
 * Stand up from a table — a player or a watcher. The table carries on without them (see removePlayer in the
 * service): this is not "close the room", whoever leaves, the host included.
 */
function standUp(io: AppServer, socket: AppSocket, matchId: string): void {
  const cur = getMatch(matchId);
  if (!cur) return;
  const me = userId(socket);
  const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
  dropFromMeshVoice(io, socket.id);
  socket.leave(ROOM(matchId));
  settle(io, matchId, m);
}

/** One table at a time: sitting down anywhere first stands the user up from wherever they were. */
function leaveOtherTable(io: AppServer, socket: AppSocket, keepMatchId?: string): void {
  const cur = tableOf(userId(socket));
  if (cur && cur.id !== keepMatchId) standUp(io, socket, cur.id);
}

export function registerSpyfallHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);

  // Watching, removing, handing over, waking up — answered by the table kit, in this game's terms.
  registerTableExtras<SpyfallMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'finished', lobby: 'waiting', rematch: rematch },
    prefix: 'spy',
    label: 'ჯაშუში',
    room: ROOM,
    getMatch,
    getMatchByCode,
    spectate: (id, u, sid, nick, who) => spectateMatch(id, u, sid, nick, who),
    kick: (id, by, target) => {
      const r = kickFromTable(id, by, target);
      if (r) dropFromMeshVoice(io, r.target.socketId);
      return r;
    },
    transferHost,
    nudge: (id, by, target) => nudge(id, by, target),
    listWatchable,
    stateFor: getSafeState,
    broadcast: broadcastState,
    settle,
    leaveOther: leaveOtherTable,
  });

  socket.on('spy:list' as any, (cb: (r: any) => void) => { try { cb(ok(listMatches())); } catch (e: any) { cb(err(e.message)); } });

  socket.on('spy:create' as any, async (data: { nickname?: string; maxPlayers?: number; rounds?: number; discussSeconds?: number }, cb: (r: any) => void) => {
    try {
      const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
      leaveOtherTable(io, socket);
      const who = await whoIsProfile(socket.data.profileId);
      const m = createMatch(uid(), socket.id, nickname, { maxPlayers: Number(data?.maxPlayers ?? 8), rounds: Number(data?.rounds ?? 3), discussSeconds: Number(data?.discussSeconds ?? 300) }, who);
      socket.join(ROOM(m.id));
      broadcastList(io);
      cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:join' as any, async (data: { code: string; nickname?: string }, cb: (r: any) => void) => {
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

  /** Back after a drop or a reload — see lies.ts for the reasoning. */
  socket.on('spy:resume' as any, (cb: (r: any) => void) => {
    try {
      const m = resumeForUser(uid(), socket.id);
      if (!m) return cb(ok(null));
      socket.join(ROOM(m.id));
      broadcastState(io, m.id);
      cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  /**
   * Stand up. Leaving no longer closes the table for the others — whoever walks out (a player, a watcher, the
   * host) is gone and the game goes on without them when it can; see removePlayer for when it cannot.
   */
  socket.on('spy:leave' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { standUp(io, socket, String(data?.matchId)); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:start' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = startMatch(matchId, uid());
      if (!m) return cb(err('Cannot start — need at least 3 players'));
      broadcastState(io, matchId);
      syncTimers(io, matchId);
      broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:begin_vote' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = beginVoting(matchId, uid());
      if (!m) return cb(err('Cannot start the vote'));
      syncTimers(io, matchId);
      broadcastState(io, matchId);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:vote' as any, (data: { matchId: string; targetId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = castVote(matchId, uid(), String(data?.targetId));
      if (!m) return cb(err('Cannot vote'));
      broadcastState(io, matchId);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── Mid-round accusation ────────────────────────────────────────────────
  socket.on('spy:accuse' as any, (data: { matchId: string; targetId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = startAccusation(matchId, uid(), String(data?.targetId));
      if (!m) return cb(err('Cannot accuse right now'));
      broadcastState(io, matchId);
      syncTimers(io, matchId);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:accuse_respond' as any, (data: { matchId: string; agree: boolean }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = respondAccusation(matchId, uid(), !!data?.agree);
      if (!m) return cb(err('Cannot respond'));
      broadcastState(io, matchId);
      syncTimers(io, matchId);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:guess' as any, (data: { matchId: string; location: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = spyGuess(matchId, uid(), String(data?.location ?? ''));
      if (!m) return cb(err('Cannot guess'));
      broadcastState(io, matchId);
      syncTimers(io, matchId);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:next' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = nextRound(matchId, uid());
      if (!m) return cb(err('Cannot advance'));
      broadcastState(io, matchId);
      syncTimers(io, matchId);
      if (m.status === 'finished') broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('spy:rematch' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { const m = rematch(String(data?.matchId), uid()); if (!m) return cb(err('Cannot rematch')); broadcastState(io, m.id); broadcastList(io); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  // ── voice: join ───────────────────────────────────────────────────────
  socket.on('spy:voice-join' as any, (data: { matchId: string }, cb: (res: any) => void) => {
    try {
      const m = getMatch(String(data?.matchId));
      if (!m) return cb(err('Match not found.'));
      if (m.status === 'finished') return cb(err('Match has ended.'));

      const player = m.players.find(p => p.userId === uid());
      if (!player) return cb(err('Not in this match.'));

      const existingPeers = spyVoiceJoin(m.id, socket.id, player.nickname);
      socket.to(ROOM(m.id)).emit('spy:voice-peer-joined' as any, { socketId: socket.id, name: player.nickname });

      const iceConfig = buildIceConfig();
      cb(ok({
        peers: existingPeers,
        iceServers: iceConfig.iceServers,
        iceTransportPolicy: iceConfig.iceTransportPolicy,
      }));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── voice: leave ──────────────────────────────────────────────────────
  socket.on('spy:voice-leave' as any, (_data: any, cb?: (res: any) => void) => {
    const matchId = spyVoiceLeave(socket.id);
    if (matchId) {
      socket.to(ROOM(matchId)).emit('spy:voice-peer-left' as any, { socketId: socket.id });
    }
    cb?.(ok(null));
  });

  // ── voice: WebRTC signalling relay ────────────────────────────────────
  // Only between two members of the same match's mesh. A phone in the mesh answers any offer it is relayed,
  // so a relay open to anybody would let a watcher (who is refused at spy:voice-join) or a stranger set up a
  // connection to a player and be heard.
  const sameMesh = (to: unknown): to is string => {
    const mine = spyVoiceGetMatchId(socket.id);
    return typeof to === 'string' && !!mine && spyVoiceGetMatchId(to) === mine;
  };
  socket.on('spy:voice-offer' as any, (data: { to: string; sdp: any }) => {
    if (!sameMesh(data?.to)) return;
    io.to(data.to).emit('spy:voice-offer' as any, { from: socket.id, sdp: data.sdp });
  });

  socket.on('spy:voice-answer' as any, (data: { to: string; sdp: any }) => {
    if (!sameMesh(data?.to)) return;
    io.to(data.to).emit('spy:voice-answer' as any, { from: socket.id, sdp: data.sdp });
  });

  socket.on('spy:voice-ice' as any, (data: { to: string; candidate: any }) => {
    if (!sameMesh(data?.to)) return;
    io.to(data.to).emit('spy:voice-ice' as any, { from: socket.id, candidate: data.candidate });
  });

  // ── PTT state ─────────────────────────────────────────────────────────
  socket.on('spy:ptt-start' as any, (data: { matchId: string }) => {
    const matchId = String(data?.matchId ?? '');
    if (spyVoiceGetMatchId(socket.id) !== matchId) return;
    io.to(ROOM(matchId)).emit('spy:ptt-state' as any, { socketId: socket.id, speaking: true });
  });

  socket.on('spy:ptt-stop' as any, (data: { matchId: string }) => {
    const matchId = String(data?.matchId ?? '');
    if (spyVoiceGetMatchId(socket.id) !== matchId) return;
    io.to(ROOM(matchId)).emit('spy:ptt-state' as any, { socketId: socket.id, speaking: false });
  });
}

// ── Disconnect cleanup ────────────────────────────────────────────────────────
export function handleSpyfallDisconnect(io: AppServer, socketId: string): void {
  const voiceMatchId = spyVoiceGetMatchId(socketId);
  if (voiceMatchId) {
    spyVoiceLeave(socketId);
    io.to(ROOM(voiceMatchId)).emit('spy:voice-peer-left' as any, { socketId });
    io.to(ROOM(voiceMatchId)).emit('spy:ptt-state' as any, { socketId, speaking: false });
  }

  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  const m = getMatch(matchId);
  if (m) broadcastState(io, matchId);
  syncTimers(io, matchId);
  broadcastList(io);
}
