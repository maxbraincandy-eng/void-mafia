/**
 * ყინულის ბიძგი — socket handlers and the loop that plays the rounds.
 *
 * The rules, the rooms and the world are in services/iceService.ts (and the ice itself in iceCore.ts); this file only
 * hears a request, asks them, and tells the room. What every table has the same way (ice:spectate, ice:watch_list,
 * ice:kick, ice:transfer_host, ice:nudge) is answered by the shared kit (lib/tableSockets).
 *
 * A room is one socket.io room, and everybody in it — players and watchers — is sent the same pictures: thirty times a
 * second while a round is on, the place of every body, crate and rocket, and what happened since the last picture.
 * Nothing in a picture is private, so a watcher is simply a player who cannot steer.
 */
import { trackCompletion } from './services/gameProgressService.js';
import { KING_ADAPTERS } from './services/kingAdapters.js';
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, advance, applyInput, pickChar, pickTeam, setMode, addBot, removeBot, rematch, emote,
  resumeForUser, disconnectSocket, sweepIdle, activeMatches, snapshotOf, stateFor, tableOf, ENGINE, type IceMatch, type TickOut, allMatches } from './services/iceService.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `ice:${id}`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

/** A handler may be called with a payload and an acknowledgement, or with the acknowledgement alone. Either way it gets both. */
function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  trackCompletion(KING_ADAPTERS.ice, m, { flat: false });
  // Resolved by identity, so a reconnected player keeps receiving the room — see lib/liveSocket. Computer players have no phone.
  emitToPlayers(io, [...m.players.filter(p => !p.bot), ...m.spectators], 'ice:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('ice:list_update' as any, listMatches()); }

/** The wire form of one picture: `s` the world, `a` what each seat's phone is known to have said, `ev` what happened (left out when nothing did). */
function pictureOf(m: IceMatch, out: TickOut): Record<string, unknown> {
  return { id: m.id, rd: m.round, s: out.snap, a: out.acks, ...(out.events.length ? { ev: out.events } : {}) };
}

// ── The loop ────────────────────────────────────────────────────────────────────

const LOOP_MS = 15;
let loop: NodeJS.Timeout | null = null;
let lastSweep = 0;

function tick(io: AppServer): void {
  const now = Date.now();
  for (const m of activeMatches()) {
    let out: TickOut | null = null;
    try { out = advance(m, now); } catch (e) { console.warn('[ice] a round could not be played:', (e as Error)?.message ?? e); continue; }
    if (!out) continue;
    const room = io.to(ROOM(m.id));
    // A picture that carries news is sent so that it arrives; one that does not may be dropped on a bad connection — the next replaces it.
    if (out.events.length || out.changed) room.emit('ice:snap' as any, pictureOf(m, out));
    else room.volatile.emit('ice:snap' as any, pictureOf(m, out));
    if (out.closed) { io.to(ROOM(m.id)).emit('ice:gone' as any, { id: m.id }); broadcastList(io); }
    else if (out.changed) { broadcastState(io, m.id); broadcastList(io); }
  }
  if (now - lastSweep > 1000) {
    lastSweep = now;
    for (const id of sweepIdle(now)) { io.to(ROOM(id)).emit('ice:gone' as any, { id }); broadcastList(io); }
  }
  if (activeMatches().length === 0 && loop) { clearInterval(loop); loop = null; }
}

/** Make sure the loop is running while any room is in a round. */
function ensureLoop(io: AppServer): void {
  if (loop) return;
  loop = setInterval(() => tick(io), LOOP_MS);
  loop.unref();                                     // a round's clock is not a reason for the process to stay up
}

// ── Tables ──────────────────────────────────────────────────────────────────────

/** After anything that changed who is at a table: everyone's screen, and the open list. */
function settle(io: AppServer, matchId: string, m: IceMatch | null): void {
  if (m) broadcastState(io, matchId);
  else io.to(ROOM(matchId)).emit('ice:gone' as any, { id: matchId });
  broadcastList(io);
}

/** Stand up from a table — a player or a watcher. The room goes on without them. */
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

export function registerIceHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<IceMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch: rematch },
    prefix: 'ice',
    label: 'ყინულის ბიძგი',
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
    // Sat down in the middle of a round: the ice as it is now, so that the screen does not start empty.
    onWatch: (s, m) => { const t = snapshotOf(m); if (t) s.emit('ice:snap' as any, pictureOf(m, t)); },
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`ice:${event}` as any, (a: unknown, b: unknown) => {
      const [data, ack] = unpack<any>(a, b);
      try { const r = handler(data, ack); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(e => ack(err(e?.message ?? 'error'))); }
      catch (e: any) { ack(err(e?.message ?? 'error')); }
    });

  /** The server's clock, to measure the way to it and back by. Asked every few seconds in a round. */
  on('time', (_d, ack) => ack(ok({ now: Date.now() })));

  on('list', (_d, ack) => ack(ok(listMatches())));

  on('create', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
    leaveOtherTable(io, socket);
    const who = await whoIsProfile(socket.data.profileId);
    const m = createMatch(uid(), socket.id, nickname, { mode: d.mode }, who);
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
    if (!result) return ack(err('ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო.'));
    socket.join(ROOM(m.id));
    if (result.isNew) broadcastState(io, m.id);
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  /** Changes to a lobby: the rider, the side, the kind of room, the computer players. Each answers with the table, or with why not. */
  const lobby = (event: string, act: (id: string, d: any) => { ok: true; match: IceMatch } | { ok: false; error: string }) =>
    on(event, (d, ack) => {
      const id = String(d.matchId ?? '');
      const r = act(id, d);
      if (!r.ok) return ack(err(r.error));
      broadcastState(io, id);
      broadcastList(io);
      ack(ok(null));
    });
  lobby('pick', (id, d) => pickChar(id, uid(), d.char));
  lobby('team', (id, d) => pickTeam(id, uid(), d.team));
  lobby('mode', (id, d) => setMode(id, uid(), d.mode));
  lobby('add_bot', id => addBot(id, uid()));
  lobby('remove_bot', (id, d) => removeBot(id, uid(), d.botId));

  on('start', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = startMatch(id, uid());
    if (!r.ok) return ack(err(r.error));
    ensureLoop(io);
    broadcastState(io, id);
    broadcastList(io);
    ack(ok(null));
  });

  /**
   * The thumbs of a phone: where it steers and how many times it pressed dodge or fire since its last message. No
   * answer is waited for — what the world has taken in comes back in every picture (`a`).
   */
  on('in', (d) => { applyInput(String(d.matchId ?? ''), uid(), d); });

  on('rematch', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = rematch(id, uid());
    if (!r.ok) return ack(err(r.error));
    broadcastState(io, id);
    broadcastList(io);
    ack(ok(null));
  });

  /** A shout across the room — one of the few allowed. */
  on('emote', (d, ack) => {
    const id = String(d.matchId ?? '');
    const e = emote(id, uid(), d.e);
    if (e) io.to(ROOM(id)).emit('ice:emote' as any, { id, ...e });
    ack(ok(null));
  });

  /** Back after a drop or a reload — the same seat, the same ice. */
  on('resume', (_d, ack) => {
    const m = resumeForUser(uid(), socket.id);
    if (!m) return ack(ok(null));
    socket.join(ROOM(m.id));
    ensureLoop(io);
    broadcastState(io, m.id);
    ack(ok(stateFor(m, uid())));
    const t = snapshotOf(m);
    if (t) socket.emit('ice:snap' as any, pictureOf(m, t));
  });
}

export function handleIceDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
