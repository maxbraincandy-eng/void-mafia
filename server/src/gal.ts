/**
 * გალერეა — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules, the rooms and the votes are in services/galService.ts; this file only hears a request, asks them, and tells
 * the room. What every table has the same way (gal:spectate, gal:watch_list, gal:kick, gal:transfer_host, gal:nudge) is
 * answered by the shared kit (lib/tableSockets).
 *
 * A room is one socket.io room. Everybody in it — players and watchers — is sent the same state (who is where, what is to
 * be drawn, how long is left) whenever it changes, and the drawings themselves in a message of their own when the vote
 * begins and when the names are shown: a drawing is a few thousand numbers, and a state is sent for every little thing.
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, advance, setOptions, submitDrawing, vote, rematch, emote, resumeForUser, disconnectSocket,
  sweepIdle, activeMatches, stateFor, drawingsOf, tableOf, ENGINE, type GalMatch, allMatches } from './services/galService.js';
import { kingRecord } from './services/kingStats.js';
import { recordMatch, getBoard } from './services/galStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `gal:${id}`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

setMatchRecorder(r => { void kingRecord('gal', r); void recordMatch(r).catch(e => console.warn('[gal] a match could not be kept:', (e as Error)?.message ?? e)); });

function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  emitToPlayers(io, [...m.players, ...m.spectators], 'gal:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
/** The drawings, to each person (each is told which is their own during the vote). */
function sendDrawings(io: AppServer, m: GalMatch): void {
  if (!drawingsOf(m)) return;
  emitToPlayers(io, [...m.players, ...m.spectators], 'gal:drawings', p => drawingsOf(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('gal:list_update' as any, listMatches()); }

const LOOP_MS = 250;
let loop: NodeJS.Timeout | null = null;
let lastSweep = 0;

function tick(io: AppServer): void {
  const now = Date.now();
  for (const m of activeMatches()) {
    let out: ReturnType<typeof advance> = null;
    try { out = advance(m, now); } catch (e) { console.warn('[gal] a room could not be moved on:', (e as Error)?.message ?? e); continue; }
    if (!out) continue;
    if (out.closed) { io.to(ROOM(m.id)).emit('gal:gone' as any, { id: m.id }); broadcastList(io); continue; }
    broadcastState(io, m.id);
    if (out.drawings) sendDrawings(io, m);
    if (m.status !== 'play') { sendDrawings(io, m); broadcastList(io); }
  }
  if (now - lastSweep > 1000) {
    lastSweep = now;
    for (const id of sweepIdle(now)) { io.to(ROOM(id)).emit('gal:gone' as any, { id }); broadcastList(io); }
  }
  if (activeMatches().length === 0 && loop) { clearInterval(loop); loop = null; }
}

function ensureLoop(io: AppServer): void {
  if (loop) return;
  loop = setInterval(() => tick(io), LOOP_MS);
  loop.unref();
}

function settle(io: AppServer, matchId: string, m: GalMatch | null): void {
  if (m) broadcastState(io, matchId);
  else io.to(ROOM(matchId)).emit('gal:gone' as any, { id: matchId });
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

export function registerGalHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<GalMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch: rematch },
    prefix: 'gal',
    label: 'გალერეა',
    room: ROOM,
    getMatch,
    getMatchByCode,
    spectate: spectateMatch,
    kick: kickFromTable,
    transferHost,
    nudge,
    listWatchable,
    stateFor,
    broadcast: broadcastState,
    settle,
    leaveOther: leaveOtherTable,
    onWatch: (s, m) => { const d = drawingsOf(m, userId(s)); if (d) s.emit('gal:drawings' as any, d); },
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`gal:${event}` as any, (a: unknown, b: unknown) => {
      const [data, ack] = unpack<any>(a, b);
      try { const r = handler(data, ack); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(e => ack(err(e?.message ?? 'error'))); }
      catch (e: any) { ack(err(e?.message ?? 'error')); }
    });

  on('time', (_d, ack) => ack(ok({ now: Date.now() })));
  on('list', (_d, ack) => ack(ok(listMatches())));
  on('board', async (d, ack) => ack(ok(await getBoard(d.scope === 'season' ? 'season' : 'all', socket.data.profileId ?? null))));

  on('create', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
    leaveOtherTable(io, socket);
    const who = await whoIsProfile(socket.data.profileId);
    const m = createMatch(uid(), socket.id, nickname, { rounds: d.rounds, time: d.time, twists: d.twists }, who);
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
    if (result.isNew) broadcastState(io, m.id);
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  on('options', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = setOptions(id, uid(), d);
    if (!r.ok) return ack(err(r.error));
    broadcastState(io, id); broadcastList(io);
    ack(ok(null));
  });

  on('start', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = startMatch(id, uid());
    if (!r.ok) return ack(err(r.error));
    ensureLoop(io);
    broadcastState(io, id); broadcastList(io);
    ack(ok(null));
  });

  /** A drawing, once: the strokes. */
  on('draw', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = submitDrawing(id, uid(), d.strokes);
    if (!r.ok) return ack(err(r.error));
    broadcastState(io, id);
    ack(ok(null));
  });

  /** A vote: up to three drawings by their place in the order shown. */
  on('vote', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = vote(id, uid(), d.ids);
    if (!r.ok) return ack(err(r.error));
    broadcastState(io, id);
    ack(ok(null));
  });

  on('rematch', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = rematch(id, uid());
    if (!r.ok) return ack(err(r.error));
    broadcastState(io, id); broadcastList(io);
    ack(ok(null));
  });

  on('emote', (d, ack) => {
    const id = String(d.matchId ?? '');
    const e = emote(id, uid(), d.e);
    if (e) io.to(ROOM(id)).emit('gal:emote' as any, { id, ...e });
    ack(ok(null));
  });

  /** Back after a drop or a reload — the same seat, the same room, and the drawings if there are any to see. */
  on('resume', (_d, ack) => {
    const m = resumeForUser(uid(), socket.id);
    if (!m) return ack(ok(null));
    socket.join(ROOM(m.id));
    ensureLoop(io);
    broadcastState(io, m.id);
    ack(ok(stateFor(m, uid())));
    const dr = drawingsOf(m, uid());
    if (dr) socket.emit('gal:drawings' as any, dr);
  });
}

export function handleGalDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
