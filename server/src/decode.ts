/**
 * «გაშიფრე»: socket handlers, the clock and the owner's puzzle editor. The rules and what each viewer may see are in
 * services/decodeService.ts; a state is always made per viewer (never broadcast to the socket room as one).
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err } from './types/index.js';
import {
  setMatchRecorder, setSeenRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, advance, setSettings, setReady, switchTeam, submit, openPicture, judge, givePoint, undo, showAnswer, goNext,
  choosePresenter, appeal, vote, endNow, spoils, rematch, resumeForUser, disconnectSocket, sweepIdle, activeMatches, allMatches, dropForbiddenWatchers,
  stateFor, tableOf, ENGINE, RESULTS_RETURN_MS, type DecodeMatch, type Done,
} from './services/decodeService.js';
import * as store from './services/decodeStore.js';
import { kingRecord } from './services/kingStats.js';
import { isOwner } from './services/testBots.js';
import { emitToPlayers, socketForUser } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `decode:${id}`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

setMatchRecorder(r => { void kingRecord('decode', r); });
setSeenRecorder((ids, puzzle) => { void store.markSeen(ids, puzzle).catch(e => console.warn('[decode] seen not kept:', e?.message ?? e)); });

function unpack(a: unknown, b: unknown): [any, Ack] {
  if (typeof a === 'function') return [{}, a as Ack];
  return [a ?? {}, typeof b === 'function' ? (b as Ack) : () => {}];
}

function enforcePrivacy(io: AppServer, m: DecodeMatch): void {
  for (const s of dropForbiddenWatchers(m)) {
    const sock = socketForUser(io, s.userId, s.socketId);
    sock?.emit('decode:gone' as any, { id: m.id });
    sock?.leave(ROOM(m.id));
  }
}

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  enforcePrivacy(io, m);
  emitToPlayers(io, [...m.players.filter(p => !p.left), ...m.spectators], 'decode:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('decode:list_update' as any, listMatches()); }

let loop: NodeJS.Timeout | null = null;
let lastSweep = 0;
function tick(io: AppServer): void {
  const now = Date.now();
  for (const m of activeMatches()) {
    let out: ReturnType<typeof advance> = null;
    try { out = advance(m, now); } catch (e) { console.warn('[decode] a room could not be moved on:', (e as Error)?.message ?? e); continue; }
    if (!out) continue;
    broadcastState(io, m.id);
    if (m.status !== 'play') broadcastList(io);
  }
  if (now - lastSweep > 1000) {
    lastSweep = now;
    for (const id of sweepIdle(now)) { io.to(ROOM(id)).emit('decode:gone' as any, { id }); broadcastList(io); }
  }
  if (activeMatches().length === 0 && loop) { clearInterval(loop); loop = null; }
}
function ensureLoop(io: AppServer): void {
  if (loop) return;
  loop = setInterval(() => tick(io), 250);
  loop.unref();
}

function settle(io: AppServer, matchId: string, m: DecodeMatch | null): void {
  if (m) { if (m.status === 'play') { advance(m); ensureLoop(io); } broadcastState(io, matchId); }
  else io.to(ROOM(matchId)).emit('decode:gone' as any, { id: matchId });
  broadcastList(io);
}

function standUp(io: AppServer, socket: AppSocket, matchId: string): void {
  const cur = getMatch(matchId);
  if (!cur) return;
  const me = userId(socket);
  const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
  socket.leave(ROOM(matchId));
  settle(io, matchId, m);
}
function leaveOtherTable(io: AppServer, socket: AppSocket, keepMatchId?: string): void {
  const cur = tableOf(userId(socket));
  if (cur && cur.id !== keepMatchId) standUp(io, socket, cur.id);
}

export function registerDecodeHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<DecodeMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch, returnMs: RESULTS_RETURN_MS },
    prefix: 'decode', label: 'გაშიფრე', room: ROOM, getMatch, getMatchByCode, spectate: spectateMatch, kick: kickFromTable, transferHost, nudge,
    listWatchable, stateFor, broadcast: broadcastState, settle, leaveOther: leaveOtherTable,
    onPrivacy: m => enforcePrivacy(io, m),
    chatGate: (m, id, text) => (spoils(m, id, text) ? 'პასუხს ნუ დაწერ — ეს საიდუმლოა 🤫' : null),
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`decode:${event}` as any, (a: unknown, b: unknown) => {
      const [data, ack] = unpack(a, b);
      const fail = (e: any) => { console.warn(`[decode] ${event}:`, e?.message ?? e); ack(err('ვერ შესრულდა — სცადე თავიდან.')); };
      try { const r = handler(data, ack); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(fail); }
      catch (e: any) { fail(e); }
    });

  on('list', (_d, ack) => ack(ok(listMatches())));

  on('create', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
    leaveOtherTable(io, socket);
    const who = await whoIsProfile(socket.data.profileId);
    const m = createMatch(uid(), socket.id, nickname, who);
    socket.join(ROOM(m.id));
    broadcastList(io);
    ack(ok(stateFor(m, uid())));
  });

  on('join', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const code = String(d.code ?? '').trim().toUpperCase();
    const nickname = String(d.nickname ?? 'Player').trim().slice(0, 24) || 'Player';
    const m = getMatchByCode(code);
    if (!m) return ack(err('ოთახი ვერ ვიპოვე.'));
    leaveOtherTable(io, socket, m.id);
    const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
    if (!result) return ack(err('ვერ შეხვალ — ოთახი სავსეა. შეგიძლია მაყურებლად შეხვიდე.'));
    socket.join(ROOM(m.id));
    if (m.status === 'play') { advance(m); ensureLoop(io); }
    broadcastState(io, m.id);
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  const act = (fn: (id: string, d: any) => Done & { correct?: boolean | null }) => (d: any, ack: Ack) => {
    const id = String(d.matchId ?? '');
    const r = fn(id, d);
    if (!r.ok) return ack(err(r.error));
    const m = getMatch(id);
    if (m?.status === 'play') { advance(m); ensureLoop(io); }
    broadcastState(io, id);
    ack(ok(r.correct === undefined ? null : { correct: r.correct }));
    if (m?.status === 'results') broadcastList(io);
  };
  on('settings', act((id, d) => setSettings(id, uid(), d.settings)));
  on('ready', act((id, d) => setReady(id, uid(), d.ready)));
  on('team', act(id => switchTeam(id, uid())));
  on('answer', act((id, d) => submit(id, uid(), d.turn, d.text)));
  on('open', act((id, d) => openPicture(id, uid(), d.turn, d.shown)));
  on('judge', act((id, d) => judge(id, uid(), d.turn, d.n, d.ok)));
  on('award', act((id, d) => givePoint(id, uid(), d.turn, d.userId)));
  on('undo', act((id, d) => undo(id, uid(), d.turn)));
  on('show', act((id, d) => showAnswer(id, uid(), d.turn)));
  on('next', act((id, d) => goNext(id, uid(), d.turn)));
  on('presenter', act((id, d) => choosePresenter(id, uid(), d.userId)));
  on('appeal', act((id, d) => appeal(id, uid(), d.turn, d.n)));
  on('vote', act((id, d) => vote(id, uid(), d.turn, d.up)));
  on('end', act(id => endNow(id, uid())));
  on('rematch', (d, ack) => { act(id => rematch(id, uid()))(d, ack); broadcastList(io); });

  on('start', async (d, ack) => {
    const m = getMatch(String(d.matchId ?? ''));
    if (!m || m.hostId !== uid()) return ack(err('მხოლოდ ჰოსტი იწყებს.'));
    const all = await store.playablePuzzles();
    const seen = await store.seenBy([...m.players, ...m.spectators].map(p => p.userId));
    act(id => startMatch(id, uid(), all, seen))(d, ack);
    broadcastList(io);
  });

  /** How many puzzles each category has (nothing about what they are). */
  on('info', async (_d, ack) => {
    const counts: Record<string, number> = {};
    for (const p of await store.playablePuzzles()) counts[p.category] = (counts[p.category] ?? 0) + 1;
    ack(ok({ counts, owner: await isOwner(socket.data.profileId) }));
  });

  // ── The owner's editor ────────────────────────────────────────────────────────
  const owner = (event: string, handler: (data: any) => Promise<unknown>) =>
    on(event, async (d, ack) => {
      if (!(await isOwner(socket.data.profileId))) return ack(err('მხოლოდ ოუნერს შეუძლია.'));
      const r = await handler(d);
      ack(typeof r === 'string' ? err(r) : ok(r ?? null));
    });
  owner('ed_list', () => store.allPuzzles());
  owner('ed_upload', d => store.uploadPicture(d.data));
  owner('ed_save', d => store.savePuzzle(d.puzzle));
  owner('ed_enable', d => store.setEnabled(String(d.id ?? ''), d.on === true));
  owner('ed_delete', d => store.deletePuzzle(String(d.id ?? '')));

  on('resume', (_d, ack) => {
    const m = resumeForUser(uid(), socket.id);
    if (!m) return ack(ok(null));
    socket.join(ROOM(m.id));
    if (m.status === 'play') { advance(m); ensureLoop(io); }
    broadcastState(io, m.id);
    ack(ok([...m.players, ...m.spectators].some(p => p.userId === uid()) ? stateFor(m, uid()) : null));
  });
}

export function handleDecodeDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
