/**
 * "What? Where? When?" (რა? სად? როდის?) team quiz game socket handlers.
 *
 * Who is who at the table, and why the host leaving ends the game, is at the top of services/wwwService.ts.
 * Watching, removing, handing over and waking up are answered by the shared table kit (registerTableExtras,
 * `www:spectate|watch_list|kick|transfer_host|nudge`) through the adapter below.
 */
import { trackCompletion } from './services/gameProgressService.js';
import { KING_ADAPTERS } from './services/kingAdapters.js';
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err } from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, listWatchable,
  joinMatch, spectateMatch, leaveMatch, leaveSpectator, isWatching, assignCaptain, setRole, setQuestionCount, startMatch,
  advanceToDiscussion, submitAnswer, judgeAnswer, nextQuestion, sendChat, seesChat,
  disconnectSocket, endIfHostGone, resumeForUser, kickFromTable, transferHost, nudge, tableOf, tableView,
  toPublic, autoAdvanceToJudging, HOST_GRACE_MS, type WWWMatch, type WWWTable,
  allMatches, rematch,
} from './services/wwwService.js';
import { voiceJoin, voiceLeave, voiceGetMatchId } from './services/wwwVoiceService.js';
import { buildIceConfig } from './lib/iceConfig.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile, type TableAdapter } from './lib/tableSockets.js';
import type { Seat } from './services/tableKit.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

const WWW_ROOM = (id: string) => `www:${id}`;
const userIdOf = (s: AppSocket): string => s.data.profileId ?? s.id;

/** Everybody at the table — the participants and the watchers. */
const everyone = (m: WWWMatch): Seat[] => [...Object.values(m.players), ...m.spectators];

/**
 * Everybody at the table — participants AND watchers — is sent their own version of it, so the isolation
 * protocol holds per viewer (see toPublic). Resolved by identity, so somebody back on a new socket keeps
 * receiving it (and is put back in the table's socket.io room, which the voice signalling uses).
 */
function broadcast(io: AppServer, m: WWWMatch): void {
  trackCompletion(KING_ADAPTERS.www, m, { flat: false });
  emitToPlayers(io, everyone(m), 'www:state', p => toPublic(m, p.userId), (p, sid) => {
    p.socketId = sid;
    p.connected = true;
    io.sockets.sockets.get(sid)?.join(WWW_ROOM(m.id));
  });
}

function broadcastList(io: AppServer): void {
  io.emit('www:list_update' as any, listMatches());
}

// One discussion timer per match. Re-arming clears the previous timer, and the
// callback is guarded by the round's `timerEndsAt` token so a leftover timer
// from an earlier round can never cut a new discussion short (the bug where a
// fresh question auto-skipped, or one team's answer was force-judged without
// waiting for the other).
const discussionTimers = new Map<string, ReturnType<typeof setTimeout>>();
function clearDiscussionTimer(matchId: string): void {
  const t = discussionTimers.get(matchId);
  if (t) { clearTimeout(t); discussionTimers.delete(matchId); }
}
function scheduleAutoJudge(io: AppServer, m: WWWMatch): void {
  clearDiscussionTimer(m.id);
  const roundToken = m.timerEndsAt; // identifies THIS discussion round
  if (roundToken == null) return;
  const t = setTimeout(() => {
    discussionTimers.delete(m.id);
    const cur = getMatch(m.id);
    if (!cur || cur.status !== 'discussion' || cur.timerEndsAt !== roundToken) return; // stale / round changed
    const updated = autoAdvanceToJudging(m.id);
    if (updated) broadcast(io, updated);
  }, Math.max(0, roundToken - Date.now()));
  discussionTimers.set(m.id, t);
}

/** A host who dropped has HOST_GRACE_MS to come back; after that the game ends for everybody. */
const hostTimers = new Map<string, ReturnType<typeof setTimeout>>();
function scheduleHostGrace(io: AppServer, matchId: string): void {
  const prev = hostTimers.get(matchId);
  if (prev) clearTimeout(prev);
  const t = setTimeout(() => {
    hostTimers.delete(matchId);
    const m = endIfHostGone(matchId);
    if (m) settle(io, matchId, m);
  }, HOST_GRACE_MS);
  t.unref?.();
  hostTimers.set(matchId, t);
}

/** After anything that changed who is at a table: the clocks, everyone's screen, and the open list. */
function settle(io: AppServer, matchId: string, m: WWWMatch | null): void {
  if (m?.status === 'discussion') { if (!discussionTimers.has(matchId)) scheduleAutoJudge(io, m); }
  else clearDiscussionTimer(matchId);
  if (!m || m.status === 'finished') { const h = hostTimers.get(matchId); if (h) { clearTimeout(h); hostTimers.delete(matchId); } }
  if (m) broadcast(io, m);
  broadcastList(io);
}

/**
 * Stand up from a table — a participant or a watcher. A watcher or a team player is simply gone and the game
 * goes on; the host's leaving ends it for everybody (see removePlayer in the service).
 */
function standUp(io: AppServer, socket: AppSocket, matchId: string): void {
  const cur = getMatch(matchId);
  if (!cur) return;
  const me = userIdOf(socket);
  const m = isWatching(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
  socket.leave(WWW_ROOM(matchId));
  // The table's legacy mesh voice, if this socket was on it.
  if (voiceGetMatchId(socket.id) === matchId) {
    voiceLeave(socket.id);
    socket.to(WWW_ROOM(matchId)).emit('www:voice-peer-left' as any, { socketId: socket.id });
  }
  settle(io, matchId, m);
}

/** One table at a time: sitting down anywhere first stands the user up from wherever else they were. */
function leaveOtherTable(io: AppServer, socket: AppSocket, keepMatchId?: string): void {
  const cur = tableOf(userIdOf(socket));
  if (cur && cur.id !== keepMatchId) standUp(io, socket, cur.id);
}

/** What WWW says about itself to the table kit. The kit works on `tableView`s of the match (see the service). */
const view = (m: WWWMatch | null): WWWTable | null => (m ? tableView(m) : null);
const adapter: TableAdapter<WWWTable> = {
  prefix: 'www',
  label: 'რა? სად? როდის?',
  room: WWW_ROOM,
  getMatch: id => view(getMatch(id)),
  getMatchByCode: code => view(getMatchByCode(code)),
  spectate: (id, uid, sid, nickname, who) => {
    const r = spectateMatch(id, uid, sid, nickname, who);
    return r ? { match: tableView(r.match), isNew: r.isNew } : null;
  },
  kick: (id, by, target) => {
    const r = kickFromTable(id, by, target);
    return r ? { match: view(r.match), target: r.target } : null;
  },
  transferHost: (id, by, target) => view(transferHost(id, by, target)),
  nudge: (id, by, target) => nudge(id, by, target),
  listWatchable,
  stateFor: (t, uid) => toPublic(t.match, uid),
  broadcast: (io, id) => { const m = getMatch(id); if (m) broadcast(io, m); },
  settle: (io, id, t) => settle(io, id, t?.match ?? null),
  leaveOther: (io, socket, keep) => leaveOtherTable(io, socket, keep),
  lobby: { all: allMatches, get: getMatch, over: 'finished', lobby: 'waiting', rematch },
  noChat: true,
};

export function registerWWWHandlers(io: AppServer, socket: AppSocket): void {
  const userId = (): string => userIdOf(socket);

  // ── watch / kick / hand over / wake up (the shared table kit) ──────────
  registerTableExtras(io, socket, adapter);

  // ── list ──────────────────────────────────────────────────────────────
  socket.on('www:list' as any, (cb: (r: any) => void) => {
    try { cb(ok(listMatches())); } catch (e: any) { cb(err(e.message)); }
  });

  // ── create ────────────────────────────────────────────────────────────
  socket.on('www:create' as any, async (data: { nickname?: string; opts?: any }, cb: (r: any) => void) => {
    try {
      const nickname = String(data?.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
      leaveOtherTable(io, socket);
      const match = createMatch(userId(), socket.id, nickname, data?.opts ?? {}, await whoIsProfile(socket.data.profileId));
      socket.join(WWW_ROOM(match.id));
      broadcastList(io);
      cb(ok(toPublic(match, userId())));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── join ──────────────────────────────────────────────────────────────
  socket.on('www:join' as any, async (data: { code: string; nickname?: string }, cb: (r: any) => void) => {
    try {
      const code = String(data?.code ?? '').trim().toUpperCase();
      const nickname = String(data?.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
      const m = getMatchByCode(code);
      if (!m) return cb(err('Match not found'));
      leaveOtherTable(io, socket, m.id);
      const result = joinMatch(m.id, userId(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
      if (!result) return cb(err('Cannot join — match already started or full'));
      socket.join(WWW_ROOM(m.id));
      if (result.isNew) broadcast(io, result.match);
      broadcastList(io);
      cb(ok(toPublic(result.match, userId())));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── resume (back after a drop or a reload) ────────────────────────────
  socket.on('www:resume' as any, (cb: (r: any) => void) => {
    try {
      const m = resumeForUser(userId(), socket.id);
      if (!m) return cb(ok(null));
      socket.join(WWW_ROOM(m.id));
      broadcast(io, m);
      cb(ok(toPublic(m, userId())));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── leave: stand up (a watcher, a player, or the host — see standUp) ──
  socket.on('www:leave' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try { standUp(io, socket, String(data?.matchId)); cb(ok(null)); }
    catch (e: any) { cb(err(e.message)); }
  });

  // ── assign captain ────────────────────────────────────────────────────
  socket.on('www:assign_captain' as any, (data: { matchId: string; teamId: string; targetUserId: string }, cb: (r: any) => void) => {
    try {
      const m = assignCaptain(String(data?.matchId), userId(), String(data?.teamId), String(data?.targetUserId));
      if (!m) return cb(err('Cannot assign captain'));
      broadcast(io, m);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── set role (lobby: Team A / Team B / watch) ─────────────────────────
  socket.on('www:set_role' as any, (data: { matchId: string; role: 'team_a' | 'team_b' | 'spectator' }, cb: (r: any) => void) => {
    try {
      const m = setRole(String(data?.matchId), userId(), data?.role);
      if (!m) return cb(err('Cannot change role'));
      broadcast(io, m);
      broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── set question count (lobby: 10 / 15) ───────────────────────────────
  socket.on('www:set_questions' as any, (data: { matchId: string; count: number }, cb: (r: any) => void) => {
    try {
      const m = setQuestionCount(String(data?.matchId), userId(), Number(data?.count));
      if (!m) return cb(err('Cannot set question count'));
      broadcast(io, m);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── start ─────────────────────────────────────────────────────────────
  socket.on('www:start' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const m = startMatch(String(data?.matchId), userId());
      if (!m) return cb(err('Cannot start match'));
      broadcast(io, m);
      broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── advance to discussion ─────────────────────────────────────────────
  socket.on('www:advance_discussion' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const m = advanceToDiscussion(String(data?.matchId), userId());
      if (!m) return cb(err('Cannot advance'));
      broadcast(io, m);
      cb(ok(null));
      // Auto-advance to judging when the timer expires (single guarded timer).
      scheduleAutoJudge(io, m);
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── submit answer ─────────────────────────────────────────────────────
  socket.on('www:submit_answer' as any, (data: { matchId: string; answerText: string }, cb: (r: any) => void) => {
    try {
      const m = submitAnswer(String(data?.matchId), userId(), String(data?.answerText ?? ''));
      if (!m) return cb(err('Cannot submit answer'));
      if (m.status !== 'discussion') clearDiscussionTimer(m.id);
      broadcast(io, m);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── judge answer ──────────────────────────────────────────────────────
  socket.on('www:judge' as any, (data: { matchId: string; teamId: string; isCorrect: boolean }, cb: (r: any) => void) => {
    try {
      const m = judgeAnswer(String(data?.matchId), userId(), String(data?.teamId), !!data?.isCorrect);
      if (!m) return cb(err('Cannot judge'));
      if (m.status !== 'discussion') clearDiscussionTimer(m.id);
      broadcast(io, m);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── next question ─────────────────────────────────────────────────────
  socket.on('www:next_question' as any, (data: { matchId: string }, cb: (r: any) => void) => {
    try {
      const m = nextQuestion(String(data?.matchId), userId());
      if (!m) return cb(err('Cannot advance'));
      broadcast(io, m);
      if (m.status === 'finished') broadcastList(io);
      cb(ok(null));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── chat ──────────────────────────────────────────────────────────────
  socket.on('www:chat' as any, (data: { matchId: string; text: string }, cb?: (r: any) => void) => {
    try {
      const r = sendChat(String(data?.matchId), userId(), String(data?.text ?? ''));
      if (!r) { if (typeof cb === 'function') cb(err('Cannot chat')); return; }
      const { match: m, msg } = r;
      // Per viewer, for isolation: the host every channel, a team its own and the broadcasts, a watcher the broadcasts.
      emitToPlayers(io, everyone(m).filter(p => seesChat(m, p.userId, msg)), 'www:chat', () => msg);
      if (typeof cb === 'function') cb(ok(null));
    } catch { /* ignore */ }
  });

  // ── voice (legacy WebRTC mesh): join ──────────────────────────────────
  socket.on('www:voice-join' as any, (data: { matchId: string }, cb: (res: any) => void) => {
    try {
      const match = getMatch(String(data?.matchId));
      if (!match) return cb(err('Match not found.'));
      if (match.status === 'finished') return cb(err('Match has ended.'));

      // Participants only. A watcher is never heard — and a mesh has no way to let someone listen without
      // being part of it — so a watcher hears the table through LiveKit (listen-only) or not at all.
      const player = match.players[userId()];
      if (!player) return cb(err('Not in this match.'));

      const existingPeers = voiceJoin(match.id, socket.id, player.nickname);
      // CRITICAL: broadcast to existing peers so they initiate WebRTC
      socket.to(WWW_ROOM(match.id)).emit('www:voice-peer-joined' as any, {
        socketId: socket.id,
        name: player.nickname,
      });

      const iceConfig = buildIceConfig();
      cb(ok({
        peers: existingPeers,
        iceServers: iceConfig.iceServers,
        iceTransportPolicy: iceConfig.iceTransportPolicy,
        canSpeak: true,
      }));
    } catch (e: any) { cb(err(e.message)); }
  });

  // ── voice: leave ──────────────────────────────────────────────────────
  socket.on('www:voice-leave' as any, (_data: any, cb?: (res: any) => void) => {
    const matchId = voiceLeave(socket.id);
    if (matchId) {
      socket.to(WWW_ROOM(matchId)).emit('www:voice-peer-left' as any, { socketId: socket.id });
    }
    cb?.(ok(null));
  });

  // ── voice: WebRTC signalling relay ────────────────────────────────────
  socket.on('www:voice-offer' as any, (data: { to: string; sdp: any }) => {
    io.to(data.to).emit('www:voice-offer' as any, { from: socket.id, sdp: data.sdp });
  });

  socket.on('www:voice-answer' as any, (data: { to: string; sdp: any }) => {
    io.to(data.to).emit('www:voice-answer' as any, { from: socket.id, sdp: data.sdp });
  });

  socket.on('www:voice-ice' as any, (data: { to: string; candidate: any }) => {
    io.to(data.to).emit('www:voice-ice' as any, { from: socket.id, candidate: data.candidate });
  });

  // ── voice: Push-to-Talk state ─────────────────────────────────────────
  socket.on('www:ptt-start' as any, (data: { matchId: string }) => {
    const match = getMatch(String(data?.matchId));
    if (!match || !match.players[userId()]) return;
    socket.to(WWW_ROOM(match.id)).emit('www:ptt-state' as any, { socketId: socket.id, speaking: true });
  });

  socket.on('www:ptt-stop' as any, (data: { matchId: string }) => {
    const match = getMatch(String(data?.matchId));
    if (!match) return;
    socket.to(WWW_ROOM(match.id)).emit('www:ptt-state' as any, { socketId: socket.id, speaking: false });
  });
}

export function handleWWWDisconnect(io: AppServer, socketId: string): void {
  // Voice cleanup for disconnected socket
  const voiceMatchId = voiceGetMatchId(socketId);
  if (voiceMatchId) {
    voiceLeave(socketId);
    io.to(WWW_ROOM(voiceMatchId)).emit('www:voice-peer-left' as any, { socketId });
    io.to(WWW_ROOM(voiceMatchId)).emit('www:ptt-state' as any, { socketId, speaking: false });
  }

  const r = disconnectSocket(socketId);
  if (!r) return;
  if (r.hostDropped) scheduleHostGrace(io, r.matchId);
  settle(io, r.matchId, getMatch(r.matchId));
}
