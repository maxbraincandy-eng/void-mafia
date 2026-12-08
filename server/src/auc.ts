/**
 * მაფიის აუქციონი — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/aucCore.ts, the room in services/aucService.ts, the list and the board in services/aucStats.ts.
 * This file hears a request, asks them, and tells the room. A bid or a tap is answered with the room's state at once; the
 * clock is looked at a few times a second, and a change is sent to everybody in the room — the same screen for everybody.
 */
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  setMatchRecorder, createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, advance, bid, tap, rematch, emote, resumeForUser, disconnectSocket, sweepIdle, activeMatches,
  stateFor, tableOf, ENGINE, type AucMatch,
} from './services/aucService.js';
import { recordMatch, getBoard, importStrength, strengthCount, strengthsFor } from './services/aucStats.js';
import { nameKey, DEFAULT_STRENGTH } from './services/aucCore.js';
import { isOwner } from './services/testBots.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `auc:${id}`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

setMatchRecorder(r => { void recordMatch(r).catch(e => console.warn('[auc] a match could not be kept:', (e as Error)?.message ?? e)); });

function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  emitToPlayers(io, [...m.players, ...m.spectators], 'auc:state' as any, p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('auc:list_update' as any, listMatches()); }

const LOOP_MS = 250;
let loop: NodeJS.Timeout | null = null;
let lastSweep = 0;

function tick(io: AppServer): void {
  const now = Date.now();
  for (const m of activeMatches()) {
    let out: ReturnType<typeof advance> = null;
    try { out = advance(m, now); } catch (e) { console.warn('[auc] a room could not be moved on:', (e as Error)?.message ?? e); continue; }
    if (!out) continue;
    broadcastState(io, m.id);
    if (m.status !== 'play') broadcastList(io);
  }
  if (now - lastSweep > 1000) {
    lastSweep = now;
    for (const id of sweepIdle(now)) { io.to(ROOM(id)).emit('auc:gone' as any, { id }); broadcastList(io); }
  }
  if (activeMatches().length === 0 && loop) { clearInterval(loop); loop = null; }
}

function ensureLoop(io: AppServer): void {
  if (loop) return;
  loop = setInterval(() => tick(io), LOOP_MS);
  loop.unref();
}

function settle(io: AppServer, matchId: string, m: AucMatch | null): void {
  if (m) broadcastState(io, matchId);
  else io.to(ROOM(matchId)).emit('auc:gone' as any, { id: matchId });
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

/** The strength of each person in the room, from the list, by their name. Nobody on the list is the middle. */
async function strengthsOf(m: AucMatch): Promise<Map<string, number>> {
  const byKey = await strengthsFor(m.players.map(p => p.nickname));
  return new Map(m.players.map(p => [p.userId, byKey.get(nameKey(p.nickname)) ?? DEFAULT_STRENGTH]));
}

export function registerAucHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<AucMatch>(io, socket, {
    prefix: 'auc',
    label: 'მაფიის აუქციონი',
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
    onWatch: () => {},
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`auc:${event}` as any, (a: unknown, b: unknown) => {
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
    if (!result) return ack(err('ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო. შეგიძლია მაყურებლად შეხვიდე.'));
    socket.join(ROOM(m.id));
    if (result.isNew) broadcastState(io, m.id);
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  on('start', async (d, ack) => {
    const id = String(d.matchId ?? '');
    const m = getMatch(id);
    if (!m) return ack(err('ოთახი ვერ ვიპოვე.'));
    if (m.hostId !== uid()) return ack(err('თამაშს მხოლოდ ჰოსტი იწყებს.'));
    const strengths = await strengthsOf(m);
    const r = startMatch(id, uid(), strengths);
    if (!r.ok) return ack(err(r.error));
    ensureLoop(io);
    broadcastState(io, id); broadcastList(io);
    ack(ok(null));
  });

  /** A captain's bid on the lot in front. */
  on('bid', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = bid(id, uid(), d.amount);
    if (!r.ok) return ack(err(r.error));
    broadcastState(io, id);
    ack(ok(null));
  });

  /** A tap in the reaction test. */
  on('tap', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = tap(id, uid());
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
    if (e) io.to(ROOM(id)).emit('auc:emote' as any, { id, ...e });
    ack(ok(null));
  });

  /**
   * The owner's list of strengths, pasted: one player to a line, "name - 7". Only the owner may do it; the numbers are
   * kept in the database and are never sent to a screen.
   */
  on('strength_import', async (d, ack) => {
    if (!(await isOwner(socket.data.profileId))) return ack(err('მხოლოდ ოუნერს შეუძლია სიის ატვირთვა.'));
    const text = String(d.text ?? '').slice(0, 20000);
    if (!text.trim()) return ack(err('სია ცარიელია.'));
    const r = await importStrength(text);
    ack(ok({ ...r, total: await strengthCount() }));
  });

  on('strength_count', async (_d, ack) => {
    if (!(await isOwner(socket.data.profileId))) return ack(err('მხოლოდ ოუნერს შეუძლია.'));
    ack(ok({ total: await strengthCount() }));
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

export function handleAucDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}

