/**
 * ტყუილების ოსტატი (Master of Lies) socket handlers + phase timers.
 * Follows the Spyfall/Alias socket-module pattern.
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, joinMatch,
  leaveMatch, startMatch, submitBluff, clearRejected, submitGuess,
  forcePhaseEnd, nextRound, rematch, disconnectSocket, getSafeState, resumeForUser,
  spectateMatch, leaveSpectator, isSpectator, listWatchable, kickFromTable, transferHost, nudge, addBot, removeBot, botsAct, tableOf,
  type LiesMatch, allMatches } from './services/liesService.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
import { trackCompletion, ADAPTERS } from './services/gameProgressService.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const ROOM = (id: string) => `lies:${id}`;
function userId(socket: AppSocket): string { return socket.data.profileId ?? socket.id; }

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  // XP is the players' alone: the adapter reads `m.players`, and a watcher is never in it.
  trackCompletion(ADAPTERS.lies, m);
  // By identity, not by the socket id the player joined with: a reconnected
  // phone has a new socket, and emitting into the old one is how a player ends
  // up frozen mid-round while everyone can still hear them. The audience gets
  // the same broadcast, each viewer their own version of it.
  emitToPlayers(io, [...m.players, ...m.spectators], 'lies:state', p => getSafeState(m, p.userId), (p, sid) => {
    p.socketId = sid;
    p.connected = true;
  });
}
function broadcastList(io: AppServer): void { io.emit('lies:list_update' as any, listMatches()); }

/** 🤖 Bots at a table write and pick on a short pause; looked at a few times a second while any such table is in play. */
const botTimers = new Map<string, Map<string, number>>();
let botLoop: NodeJS.Timeout | null = null;
function ensureBotLoop(io: AppServer): void {
  if (botLoop) return;
  botLoop = setInterval(() => {
    let any = false;
    for (const m of allMatches()) {
      if (!m.players.some(p => p.bot)) { botTimers.delete(m.id); continue; }
      if (m.status !== 'writing' && m.status !== 'guessing') continue;
      any = true;
      const t = botTimers.get(m.id) ?? new Map<string, number>(); botTimers.set(m.id, t);
      if (botsAct(m, Date.now(), t)) { broadcastState(io, m.id); syncTimer(io, m.id); }
    }
    if (!any && botLoop) { clearInterval(botLoop); botLoop = null; }
  }, 300);
  botLoop.unref();
}

const phaseTimers = new Map<string, NodeJS.Timeout>();
function clearPhaseTimer(id: string): void { const t = phaseTimers.get(id); if (t) { clearTimeout(t); phaseTimers.delete(id); } }

/** Keep the writing/guessing deadline timer in step with the current phase. */
function syncTimer(io: AppServer, matchId: string): void {
  clearPhaseTimer(matchId);
  const m = getMatch(matchId);
  if (!m || (m.status !== 'writing' && m.status !== 'guessing')) return;
  if (m.players.some(p => p.bot)) ensureBotLoop(io);
  const token = m.endsAt;
  const t = setTimeout(() => {
    phaseTimers.delete(matchId);
    const cur = getMatch(matchId);
    if (!cur || cur.endsAt !== token) return; // stale
    forcePhaseEnd(matchId);
    broadcastState(io, matchId);
    syncTimer(io, matchId);
  }, Math.max(0, token - Date.now()));
  phaseTimers.set(matchId, t);
}

/** After anything that changed who is at a table: the clock, everyone's screen, and the open list. */
function settle(io: AppServer, matchId: string, m: LiesMatch | null): void {
  syncTimer(io, matchId);
  if (m) broadcastState(io, matchId);
  broadcastList(io);
}

/**
 * Stand up from a table — a player or a watcher. The table carries on without them (see
 * liesService.removePlayer): whoever leaves, the host included, this is not "close the room".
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

export function registerLiesHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);

  // Watching, removing, handing over, waking up: lies:spectate | watch_list | kick | transfer_host | nudge.
  registerTableExtras<LiesMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'finished', lobby: 'waiting', rematch: rematch },
    prefix: 'lies',
    label: 'Lies',
    room: ROOM,
    getMatch,
    getMatchByCode,
    spectate: (id, u, sid, nick, who) => spectateMatch(id, u, sid, nick, who),
    kick: kickFromTable,
    transferHost,
    bots: { add: addBot, remove: removeBot },
    nudge: (id, by, to) => nudge(id, by, to),
    listWatchable,
    stateFor: getSafeState,
    broadcast: broadcastState,
    settle,
    leaveOther: leaveOtherTable,
  });

  socket.on('lies:list' as any, (cb: (r: any) => void) => { try { cb(ok(listMatches())); } catch (e: any) { cb(err(e.message)); } });

  socket.on('lies:create' as any, async (data: { nickname?: string; maxPlayers?: number; rounds?: number }, cb: (r: any) => void) => {
    try {
      const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
      leaveOtherTable(io, socket);
      const who = await whoIsProfile(socket.data.profileId);
      const m = createMatch(uid(), socket.id, nickname, { maxPlayers: Number(data?.maxPlayers ?? 8), rounds: Number(data?.rounds ?? 5) }, who);
      socket.join(ROOM(m.id));
      broadcastList(io);
      cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('lies:join' as any, async (data: { code: string; nickname?: string }, cb: (r: any) => void) => {
    try {
      const code = String(data?.code ?? '').trim().toUpperCase();
      const nickname = String(data?.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
      const m = getMatchByCode(code);
      if (!m) return cb(err('თამაში ვერ მოიძებნა'));
      leaveOtherTable(io, socket, m.id);
      const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
      if (!result) return cb(err('ვერ შეუერთდი — სავსეა ან უკვე დაწყებულია'));
      socket.join(ROOM(m.id));
      if (result.isNew) broadcastState(io, m.id);
      broadcastList(io);
      cb(ok(getSafeState(result.match, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  /**
   * "Am I still in a match, and what is happening in it?"
   *
   * Asked after every (re)authentication, so a dropped connection or a full
   * reload lands the player back in the round instead of on a frozen screen.
   * Returns null when there is nothing to come back to — the client then clears
   * whatever stale match it was still showing.
   */
  socket.on('lies:resume' as any, (cb: (r: any) => void) => {
    try {
      const m = resumeForUser(uid(), socket.id);
      if (!m) return cb(ok(null));
      socket.join(ROOM(m.id));
      broadcastState(io, m.id);   // the table sees them present again
      cb(ok(getSafeState(m, uid())));
    } catch (e: any) { cb(err(e.message)); }
  });

  /**
   * Leaving never closes the table for the others. Whoever walks out — a player, a watcher, the host — is simply
   * gone; the host passes on, and the game goes on while at least two players are still there (otherwise it
   * ends as dissolved for the rest, and the watchers are told).
   */
  socket.on('lies:leave' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { standUp(io, socket, String(data?.matchId)); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  socket.on('lies:start' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = startMatch(matchId, uid());
      if (!m) return cb(err('ვერ დაიწყო — საჭიროა მინიმუმ 3 მოთამაშე'));
      broadcastState(io, matchId);
      syncTimer(io, matchId);
      broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('lies:bluff' as any, (data: { matchId: string; text: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const res = submitBluff(matchId, uid(), String(data?.text ?? ''));
      if (!res) return cb(err('ვერ გაიგზავნა'));
      broadcastState(io, matchId);
      syncTimer(io, matchId);
      cb(ok({ result: res.result }));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('lies:clear_rejected' as any, (data: { matchId: string }, cb?: (r: any) => void) => {
    try {
      clearRejected(uid());
      broadcastState(io, String(data?.matchId));
      cb?.(ok(null));
    } catch (e: any) { cb?.(err(e.message)); }
  });

  socket.on('lies:guess' as any, (data: { matchId: string; optionId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = submitGuess(matchId, uid(), String(data?.optionId ?? ''));
      if (!m) return cb(err('ვერ აირჩია'));
      broadcastState(io, matchId);
      syncTimer(io, matchId);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('lies:next' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const matchId = String(data?.matchId);
      const m = nextRound(matchId, uid());
      if (!m) return cb(err('ვერ გაგრძელდა'));
      broadcastState(io, matchId);
      syncTimer(io, matchId);
      if (m.status === 'finished') broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  socket.on('lies:rematch' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { const m = rematch(String(data?.matchId), uid()); if (!m) return cb(err('ვერ დაიწყო ხელახლა')); settle(io, m.id, m); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });
}

// ── Disconnect cleanup ────────────────────────────────────────────────────────
export function handleLiesDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
