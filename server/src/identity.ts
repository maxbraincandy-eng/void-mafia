/**
 * «IDENTITY — ვინ ვარ მე?»: socket handlers and the clock. The rules and what each viewer may see are in
 * services/identityService.ts; a state is always made per viewer (never broadcast to the socket room as one).
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err } from './types/index.js';
import {
  setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, advance, setSettings, setReady, switchTeam, ask, answer, pass, guess, takeHint, endNow, searchNames, spoils, E_SPOIL,
  rematch, resumeForUser, disconnectSocket, sweepIdle, activeMatches, allMatches, dropForbiddenWatchers, stateFor, tableOf, ENGINE, RESULTS_RETURN_MS, type IdentityMatch,
} from './services/identityService.js';
import { kingRecord } from './services/kingStats.js';
import { loadPool } from './services/aucStats.js';
import { emitToPlayers, socketForUser } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
import { allowSearch } from './services/playerSearch.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `identity:${id}`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;
const E_WATCH = 'ვერ შეხვალ საყურებლად (პირად ოთახში უხილავად შესვლა არ შეიძლება).';

setMatchRecorder(r => { void kingRecord('identity', r); });

function unpack(a: unknown, b: unknown): [any, Ack] {
  if (typeof a === 'function') return [{}, a as Ack];
  return [a ?? {}, typeof b === 'function' ? (b as Ack) : () => {}];
}

/** Somebody who may not be here unseen is put out before anybody is sent anything. */
function enforcePrivacy(io: AppServer, m: IdentityMatch): void {
  for (const s of dropForbiddenWatchers(m)) {
    const sock = socketForUser(io, s.userId, s.socketId);
    sock?.emit('identity:gone' as any, { id: m.id });
    sock?.leave(ROOM(m.id));
  }
}

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  enforcePrivacy(io, m);
  emitToPlayers(io, [...m.players.filter(p => !p.left), ...m.spectators], 'identity:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('identity:list_update' as any, listMatches()); }

let loop: NodeJS.Timeout | null = null;
let lastSweep = 0;
function tick(io: AppServer): void {
  const now = Date.now();
  for (const m of activeMatches()) {
    let out: ReturnType<typeof advance> = null;
    try { out = advance(m, now); } catch (e) { console.warn('[identity] a room could not be moved on:', (e as Error)?.message ?? e); continue; }
    if (!out) continue;
    broadcastState(io, m.id);
    if (m.status !== 'play') broadcastList(io);
  }
  if (now - lastSweep > 1000) {
    lastSweep = now;
    for (const id of sweepIdle(now)) { io.to(ROOM(id)).emit('identity:gone' as any, { id }); broadcastList(io); }
  }
  if (activeMatches().length === 0 && loop) { clearInterval(loop); loop = null; }
}
function ensureLoop(io: AppServer): void {
  if (loop) return;
  loop = setInterval(() => tick(io), 250);
  loop.unref();
}

function settle(io: AppServer, matchId: string, m: IdentityMatch | null): void {
  if (m) broadcastState(io, matchId);
  else io.to(ROOM(matchId)).emit('identity:gone' as any, { id: matchId });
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

export function registerIdentityHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<IdentityMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch, returnMs: RESULTS_RETURN_MS },
    prefix: 'identity', label: 'ვინ ვარ მე?', room: ROOM, getMatch, getMatchByCode, spectate: spectateMatch, kick: kickFromTable, transferHost, nudge,
    listWatchable, stateFor, broadcast: broadcastState, settle, leaveOther: leaveOtherTable,
    onPrivacy: m => enforcePrivacy(io, m),
    // A watcher sees every name: while the game is on they neither write nor react, so nothing of it reaches the players.
    reactGate: (m, id) => (m.status === 'play' && !m.seats.includes(id) ? 'თამაშის დროს მაყურებელი ვერ ერევა.' : null),
    chatGate: (m, id, text) => (m.status !== 'play' ? null : !m.seats.includes(id) ? 'თამაშის დროს მაყურებელი ვერ წერს.' : spoils(m, id, text) ? E_SPOIL : null),
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`identity:${event}` as any, (a: unknown, b: unknown) => {
      const [data, ack] = unpack(a, b);
      try { const r = handler(data, ack); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(e => ack(err(e?.message ?? 'error'))); }
      catch (e: any) { ack(err(e?.message ?? 'error')); }
    });

  on('list', (_d, ack) => ack(ok(listMatches())));

  on('create', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
    leaveOtherTable(io, socket);
    const m = createMatch(uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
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
    if (m.status === 'play') ensureLoop(io);
    if (result.isNew) broadcastState(io, m.id);
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  const act = (fn: (id: string, d: any) => { ok: boolean; error?: string; correct?: boolean }) => (d: any, ack: Ack) => {
    const id = String(d.matchId ?? '');
    const r = fn(id, d);
    if (!r.ok) return ack(err(r.error ?? 'error'));
    const m = getMatch(id);
    if (m?.status === 'play') { advance(m); ensureLoop(io); }
    broadcastState(io, id);
    ack(ok(r.correct === undefined ? null : { correct: r.correct }));
    if (m?.status === 'results') broadcastList(io);
  };
  on('settings', act((id, d) => setSettings(id, uid(), d.settings)));
  on('ready', act((id, d) => setReady(id, uid(), d.ready)));
  on('team', act(id => switchTeam(id, uid())));
  on('start', async (d, ack) => {
    const pool = await loadPool().catch(() => []);
    act(id => startMatch(id, uid(), pool))(d, ack);
    broadcastList(io);
  });
  on('ask', act((id, d) => ask(id, uid(), d.turn, d.text)));
  on('answer', act((id, d) => answer(id, uid(), d.turn, d.a)));
  on('pass', act((id, d) => pass(id, uid(), d.turn)));
  on('guess', act((id, d) => guess(id, uid(), d.turn, d.name)));
  on('hint', act(id => takeHint(id, uid())));
  on('end', act(id => endNow(id, uid())));
  on('rematch', (d, ack) => { act(id => rematch(id, uid()))(d, ack); broadcastList(io); });

  /** «გამოცნობა»: names of the list, nothing else, for somebody playing. */
  on('search', (d, ack) => {
    const m = getMatch(String(d.matchId ?? ''));
    if (!m || m.status !== 'play' || !m.players.some(p => p.userId === uid() && !p.left)) return ack(err('ახლა ვერ მოძებნი.'));
    if (!allowSearch(uid())) return ack(err('ცოტა ნელა.'));
    ack(ok(searchNames(m, d.q)));
  });

  on('resume', (_d, ack) => {
    const m = resumeForUser(uid(), socket.id);
    if (!m) return ack(ok(null));
    socket.join(ROOM(m.id));
    ensureLoop(io);
    broadcastState(io, m.id);
    ack(ok(isMember(m, uid()) ? stateFor(m, uid()) : null));
  });
}
const isMember = (m: IdentityMatch, id: string): boolean => m.players.some(p => p.userId === id) || m.spectators.some(s => s.userId === id);

export function handleIdentityDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
