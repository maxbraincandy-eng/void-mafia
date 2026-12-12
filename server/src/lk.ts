/**
 * ლუდო — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/lkCore.ts, the room in services/lkService.ts, the board in services/lkStats.ts. This file
 * hears a request, asks them, and tells the room. The clock is looked at a few times a second; every change is sent to
 * everybody at the table (players and watchers), each their own version.
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, advance, setSettings, addBot, removeBot, terminate, backToLobby, rematch, rollAction, moveAction, setAuto,
  emote, resumeForUser, disconnectSocket, sweepIdle, activeMatches, stateFor, tableOf, ENGINE, type LkMatch,
} from './services/lkService.js';
import { recordMatch, getBoard } from './services/lkStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `lk:${id}`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

setMatchRecorder(r => { void recordMatch(r).catch(e => console.warn('[lk] a game could not be kept:', (e as Error)?.message ?? e)); });

function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  emitToPlayers(io, [...m.players.filter(p => !p.bot), ...m.spectators], 'lk:state' as any, p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('lk:list_update' as any, listMatches()); }

const LOOP_MS = 250;
let loop: NodeJS.Timeout | null = null;
let lastSweep = 0;

function tick(io: AppServer): void {
  const now = Date.now();
  for (const m of activeMatches()) {
    let out: ReturnType<typeof advance> = null;
    try { out = advance(m, now); } catch (e) { console.warn('[lk] a room could not be moved on:', (e as Error)?.message ?? e); continue; }
    if (!out) continue;
    broadcastState(io, m.id);
    if (m.status !== 'play') broadcastList(io);
  }
  if (now - lastSweep > 1000) {
    lastSweep = now;
    for (const id of sweepIdle(now)) { io.to(ROOM(id)).emit('lk:gone' as any, { id }); broadcastList(io); }
  }
  if (activeMatches().length === 0 && loop) { clearInterval(loop); loop = null; }
}

function ensureLoop(io: AppServer): void {
  if (loop) return;
  loop = setInterval(() => tick(io), LOOP_MS);
  loop.unref();
}

function settle(io: AppServer, matchId: string, m: LkMatch | null): void {
  if (m) { broadcastState(io, matchId); if (m.status === 'play') ensureLoop(io); }
  else io.to(ROOM(matchId)).emit('lk:gone' as any, { id: matchId });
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

export function registerLkHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<LkMatch>(io, socket, {
    prefix: 'lk', label: 'ლუდო', room: ROOM, getMatch, getMatchByCode, spectate: spectateMatch, kick: kickFromTable, transferHost, nudge,
    listWatchable, stateFor, broadcast: broadcastState, settle, leaveOther: leaveOtherTable, onWatch: () => {},
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`lk:${event}` as any, (a: unknown, b: unknown) => {
      const [data, ack] = unpack<any>(a, b);
      try { const r = handler(data, ack); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(e => ack(err(e?.message ?? 'error'))); }
      catch (e: any) { ack(err(e?.message ?? 'error')); }
    });

  on('list', (_d, ack) => ack(ok(listMatches())));
  on('board', async (d, ack) => ack(ok(await getBoard(d.scope === 'season' ? 'season' : 'all', socket.data.profileId ?? null))));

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
    if (!result) return ack(err('ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო. შეგიძლია მაყურებლად შეხვიდე.'));
    socket.join(ROOM(m.id));
    if (result.isNew || result.match.status === 'play') { broadcastState(io, m.id); ensureLoop(io); }
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  const act = (fn: (id: string, d: any) => { ok: boolean; error?: string }, kick = false) => (d: any, ack: Ack) => {
    const id = String(d.matchId ?? '');
    const r = fn(id, d);
    if (!r.ok) return ack(err(r.error ?? 'error'));
    if (kick) ensureLoop(io);
    broadcastState(io, id);
    ack(ok(null));
  };
  on('settings', act((id, d) => setSettings(id, uid(), d.settings)));
  on('bot_add', (d, ack) => { act((id) => addBot(id, uid()))(d, ack); broadcastList(io); });
  on('bot_remove', (d, ack) => { act((id) => removeBot(id, uid(), String(d.botId ?? '')))(d, ack); broadcastList(io); });
  on('start', (d, ack) => { act((id) => startMatch(id, uid()), true)(d, ack); broadcastList(io); });
  /** The dice are rolled here, never on a phone. */
  on('roll', act((id) => rollAction(id, uid()), true));
  on('move', act((id, d) => moveAction(id, uid(), d.piece), true));
  on('auto', act((id, d) => setAuto(id, uid(), !!d.on), true));
  on('terminate', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = terminate(id, uid());
    if (!r.ok) return ack(err(r.error));
    io.to(ROOM(id)).emit('lk:notice' as any, { id, text: 'ჰოსტმა თამაში დაასრულა — ყველა ოთახში ბრუნდება.' });
    settle(io, id, r.match);
    ack(ok(null));
  });
  on('lobby', (d, ack) => { const id = String(d.matchId ?? ''); const r = backToLobby(id, uid()); if (!r.ok) return ack(err(r.error)); settle(io, id, r.match); ack(ok(null)); });
  on('rematch', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = rematch(id, uid());
    if (!r.ok) return ack(err(r.error));
    settle(io, id, r.match);
    ack(ok(null));
  });

  on('emote', (d, ack) => {
    const id = String(d.matchId ?? '');
    const e = emote(id, uid(), d.e);
    if (e) io.to(ROOM(id)).emit('lk:emote' as any, { id, ...e });
    ack(ok(null));
  });

  on('resume', (_d, ack) => {
    const m = resumeForUser(uid(), socket.id);
    if (!m) return ack(ok(null));
    socket.join(ROOM(m.id));
    ensureLoop(io);
    broadcastState(io, m.id);
    ack(ok(stateFor(m, uid())));
  });
}

export function handleLkDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
