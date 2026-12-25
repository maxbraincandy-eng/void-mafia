/**
 * თოკო და ქაშაყუნები — ბადის დერბი: socket handlers and the clock that closes a round.
 *
 * The rules and the checking are in services/tokoService.ts (and the lake itself in derbyCore.ts); what is kept is in
 * services/tokoStats.ts. This file only hears a request, asks them, and tells the room.
 *
 * What every table has the same way (toko:spectate, toko:watch_list, toko:kick, toko:transfer_host, toko:nudge) is
 * answered by the shared kit (lib/tableSockets). A room is one socket.io room, and everybody in it — the players and
 * the watchers — is sent the same news: once a round has begun there is nothing here that one may see and another not.
 */
import { trackCompletion } from './services/gameProgressService.js';
import { KING_ADAPTERS } from './services/kingAdapters.js';
import { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from './types/index.js';
import {
  createMatch, getMatch, getMatchByCode, listMatches, listWatchable, joinMatch, spectateMatch, leaveSpectator, isSpectator, leaveMatch,
  kickFromTable, transferHost, nudge, startMatch, applyCasts, allFinished, closesAt, live, finalize, rematch, emote, resumeForUser,
  disconnectSocket, stateFor, resumeInfo, tableOf, soloStart, soloFinish, soloCounts, MIN_PLAYED_THROWS, fishOf, dailySeed, ENGINE, type TkMatch, allMatches } from './services/tokoService.js';
import { recordRound, recordDaily, getMine, getBoard, getGhost, type Scope } from './services/tokoStats.js';
import { emitToPlayers } from './lib/liveSocket.js';
import { registerTableExtras, whoIsProfile } from './lib/tableSockets.js';
import { findSocketByProfile, getPlayer } from './services/playerService.js';
import { sendPushToUser } from './pushService.js';

import { awardRun } from './services/gameXp.js';

const TOKO_XP_WIN_SCORE = 10_000;

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

const ROOM = (id: string) => `toko:${id}`;
/** The watchers' own socket room: they are sent every player's throws, as they are made, to show a round being played — the players are not. */
const WROOM = (id: string) => `toko:${id}:w`;
const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

/** A handler may be called with a payload and an acknowledgement, or with the acknowledgement alone. Either way it gets both. */
function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}

const closers = new Map<string, NodeJS.Timeout>();
const liveTimers = new Map<string, NodeJS.Timeout>();
const LIVE_EVERY_MS = 300;

function broadcastState(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  trackCompletion(KING_ADAPTERS.toko, m, { flat: false });
  // Resolved by identity, so a reconnected player keeps receiving the room — see lib/liveSocket.
  emitToPlayers(io, [...m.players, ...m.spectators], 'toko:state', p => stateFor(m, p.userId), (p, sid) => { p.socketId = sid; p.connected = true; });
}
function broadcastList(io: AppServer): void { io.emit('toko:list_update' as any, listMatches()); }

function clearTimers(matchId: string): void {
  const c = closers.get(matchId); if (c) { clearTimeout(c); closers.delete(matchId); }
  const l = liveTimers.get(matchId); if (l) { clearTimeout(l); liveTimers.delete(matchId); }
}

/** The strip of scores everyone sees: at most a few times a second, however many throws arrive. */
function queueLive(io: AppServer, matchId: string): void {
  if (liveTimers.has(matchId)) return;
  const t = setTimeout(() => {
    liveTimers.delete(matchId);
    const m = getMatch(matchId);
    if (m && m.status === 'round') io.to(ROOM(matchId)).emit('toko:live' as any, { id: matchId, rows: live(m) });
  }, LIVE_EVERY_MS);
  t.unref();
  liveTimers.set(matchId, t);
}

/**
 * Close the round — once — and write down what was won *before* anyone is told, so that the first thing a player
 * does with the result (look at the board) finds it already there.
 */
async function finishRound(io: AppServer, matchId: string): Promise<void> {
  clearTimers(matchId);
  const done = finalize(matchId);
  if (!done) return;
  const settled = await Promise.allSettled(done.awards.map(a => recordRound(a, Date.now())));
  settled.forEach((r, i) => {
    if (r.status === 'rejected') { console.warn('[toko] could not save a round:', (r.reason as Error)?.message ?? r.reason); return; }
    const row = done.match.results?.find(x => x.userId === done.awards[i]!.userId);
    if (row) row.newBest = r.value.newBest && r.value.previousBest > 0;
  });
  // A final standings snapshot first (the last scores), then the room's own state with the results in it.
  io.to(ROOM(matchId)).emit('toko:live' as any, { id: matchId, rows: live(done.match) });
  broadcastState(io, matchId);
  broadcastList(io);
}

/** Make sure the round will be closed whatever the phones do. */
function scheduleClose(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (!m) return;
  const c = closers.get(matchId); if (c) clearTimeout(c);
  const t = setTimeout(() => { void finishRound(io, matchId); }, Math.max(0, closesAt(m) - Date.now()));
  t.unref();                                        // a round's clock is not a reason for the process to stay up
  closers.set(matchId, t);
}

/** Close early when nobody left in the room has anything more to do. */
function maybeFinish(io: AppServer, matchId: string): void {
  const m = getMatch(matchId);
  if (m && m.status === 'round' && allFinished(m)) void finishRound(io, matchId);
}

/** Whether anybody is watching this room's round — the throws are only sent where somebody can use them. */
function hasWatchers(io: AppServer, matchId: string): boolean { return (io.sockets.adapter.rooms.get(WROOM(matchId))?.size ?? 0) > 0; }

/** The throws a player has just made, to whoever is watching: they play them again on their own copy of the lake. */
function relayThrows(io: AppServer, matchId: string, u: string, fresh: Array<{ t: number; x: number; y: number }>): void {
  if (!fresh.length || !hasWatchers(io, matchId)) return;
  io.to(WROOM(matchId)).emit('toko:cast' as any, { id: matchId, u, casts: fresh.map(c => [c.t, c.x, c.y]) });
}

/** After anything that changed who is at a table: everyone's screen, and the open list. */
function settle(io: AppServer, matchId: string, m: TkMatch | null): void {
  if (m) { broadcastState(io, matchId); maybeFinish(io, matchId); }
  else { clearTimers(matchId); io.to(ROOM(matchId)).emit('toko:gone' as any, { id: matchId }); }
  broadcastList(io);
}

/** Stand up from a table — a player or a watcher. The room goes on without them. */
function standUp(io: AppServer, socket: AppSocket, matchId: string): void {
  const cur = getMatch(matchId);
  if (!cur) return;
  const me = userId(socket);
  const m = isSpectator(cur, me) ? leaveSpectator(matchId, me) : leaveMatch(matchId, me);
  socket.leave(ROOM(matchId));
  socket.leave(WROOM(matchId));
  settle(io, matchId, m);
}

/** One table at a time: sitting down anywhere first stands them up from wherever they were. */
function leaveOtherTable(io: AppServer, socket: AppSocket, keepMatchId?: string): void {
  const cur = tableOf(userId(socket));
  if (cur && cur.id !== keepMatchId) standUp(io, socket, cur.id);
}

/** Somebody beat a record of somebody else's: they are told — on the screen if they are about, else in a notification. */
const beatenAt = new Map<string, number>();
async function tellBeaten(io: AppServer, targetId: string, from: { id: string; name: string }, score: number, theirs: number, kind: 'best' | 'day'): Promise<void> {
  const key = `${from.id}>${targetId}`;
  const now = Date.now();
  if (now - (beatenAt.get(key) ?? 0) < 3 * 3600_000) return;
  beatenAt.set(key, now);
  if (beatenAt.size > 500) for (const [k, t] of beatenAt) if (now - t > 6 * 3600_000) beatenAt.delete(k);
  const sock = findSocketByProfile(io as any, targetId);
  if (sock) { sock.emit('toko:beaten' as any, { by: from.name, byId: from.id, score, theirs, kind }); return; }
  await sendPushToUser(targetId, {
    title: '🎣 თოკო და ქაშაყუნები',
    body: `${from.name}-მა გაგიტეხა ${kind === 'day' ? 'დღევანდელი' : ''} რეკორდი: ${score} > ${theirs}. დაუბრუნე!`,
    tag: 'toko-beaten',
  }).catch(() => {});
}

export function registerTokoHandlers(io: AppServer, socket: AppSocket): void {
  const uid = () => userId(socket);
  const saved = () => !!socket.data.profileId;
  const engineOk = (d: { engine?: unknown }) => d.engine === undefined || d.engine === ENGINE;
  const STALE = 'თამაში განახლდა — გადატვირთე აპი და თავიდან სცადე.';

  registerTableExtras<TkMatch>(io, socket, {
    lobby: { all: allMatches, get: getMatch, over: 'results', lobby: 'lobby', rematch: rematch },
    prefix: 'toko',
    label: 'თოკო',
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
    // Sat down in the middle of a round: the standings as they are now, so it does not start from nothing.
    onWatch: (s, m) => { s.join(WROOM(m.id)); if (m.status === 'round') s.emit('toko:live' as any, { id: m.id, rows: live(m) }); },
  });

  const on = (event: string, handler: (data: any, cb: Ack) => void | Promise<void>) =>
    socket.on(`toko:${event}` as any, (a: unknown, b: unknown) => {
      const [data, ack] = unpack<any>(a, b);
      try { const r = handler(data, ack); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(e => ack(err(e?.message ?? 'error'))); }
      catch (e: any) { ack(err(e?.message ?? 'error')); }
    });

  /** The server's clock, for a phone to correct its own by: asked a few times when a round is about to begin. */
  on('time', (_d, ack) => ack(ok({ now: Date.now() })));

  on('me', async (_d, ack) => ack(ok({ saved: saved(), stats: saved() ? await getMine(uid()) : null })));

  on('board', async (d, ack) => {
    const scope: Scope = d.scope === 'top' ? 'top' : d.scope === 'all' ? 'all' : d.scope === 'season' ? 'season' : 'day';
    ack(ok(await getBoard(scope, saved() ? uid() : null)));
  });

  // ── Alone ────────────────────────────────────────────────────────────────────

  on('solo_start', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const mode = d.mode === 'free' ? 'free' : d.mode === 'ghost' ? 'ghost' : 'daily';
    if (mode !== 'ghost') return ack(ok(soloStart(uid(), mode)));
    // Racing somebody: the lake they played and the throws they made are sent, to be played again beside the new round.
    const kind = d.kind === 'day' ? 'day' : 'best';
    const target = String(d.target ?? '');
    const g = target ? await getGhost(target, kind) : null;
    if (!g) return ack(err('ამ მოთამაშის ჩანაწერი ვერ ვიპოვე.'));
    const info = soloStart(uid(), 'ghost', { seed: g.seed, ghostOf: g.userId, ghostScore: g.score });
    ack(ok({
      ...info, kind,
      ghost: { userId: g.userId, username: g.username, avatar: g.avatar, avatarUrl: g.avatarUrl, score: g.score, casts: g.casts.map(c => [c.t, c.x, c.y]) },
    }));
  });

  on('solo_finish', async (d, ack) => {
    const res = soloFinish(uid(), String(d.runId ?? ''), d.casts);
    if (!res.ok) return ack(err(res.reason === 'early' ? 'early' : 'ეს რაუნდი უკვე დახურულია.'));
    const { tally, casts, day, seed, ghostOf, ghostScore } = res;
    const counted = soloCounts(tally);
    let newBest = false, previousBest = 0, daily: Awaited<ReturnType<typeof recordDaily>> | null = null, stats: Awaited<ReturnType<typeof getMine>> | null = null;
    if (saved() && counted) {
      const f = fishOf(tally);
      const rec = await recordRound({
        userId: uid(), score: tally.score, bestCombo: tally.bestCombo, fish: f.fish, golden: f.golden, throws: tally.throws, hits: tally.hits,
        won: false, podium: 0, seed, casts, room: false,
      }, Date.now(), day).catch(e => { console.warn('[toko] could not save a run:', e?.message ?? e); return null; });
      if (rec) { newBest = rec.newBest && rec.previousBest > 0; previousBest = rec.previousBest; }
      // Played on today's lake (alone, or racing somebody on theirs of today): it is counted for today's board too.
      if (seed === dailySeed(day)) daily = await recordDaily(day, uid(), tally.score, seed, casts).catch(() => null);
      stats = await getMine(uid()).catch(() => null);
    }
    let ghost: { userId: string; score: number; beat: boolean } | null = null;
    if (ghostOf) {
      const beat = counted && tally.score > ghostScore;
      ghost = { userId: ghostOf, score: ghostScore, beat };
      if (beat && ghostOf !== uid() && saved()) {
        const me = await getPlayer(uid()).catch(() => null);
        if (me) void tellBeaten(io, ghostOf, { id: me.id, name: me.username }, tally.score, ghostScore, res.seed === dailySeed(day) ? 'day' : 'best');
      }
    }
    ack(ok({ tally, score: tally.score, counted, saved: saved(), newBest, previousBest, daily, stats, ghost }));
    // Account XP: the server replayed the round (a whole one, or it is refused as early). Beating the record being
    // raced, or a really good net, is the win.
    if (saved() && counted && tally.throws >= MIN_PLAYED_THROWS) {
      await awardRun({ userId: uid(), game: 'toko', outcome: ghost?.beat || tally.score >= TOKO_XP_WIN_SCORE ? 'win' : 'played', ref: `toko:${String(d.runId)}` });
    }
  });

  // ── Rooms ────────────────────────────────────────────────────────────────────

  on('list', (_d, ack) => ack(ok(listMatches())));

  on('create', async (d, ack) => {
    if (!engineOk(d)) return ack(err(STALE));
    const nickname = String(d.nickname ?? 'Host').trim().slice(0, 24) || 'Host';
    leaveOtherTable(io, socket);
    const who = await whoIsProfile(socket.data.profileId);
    const m = createMatch(uid(), socket.id, nickname, { duel: d.duel === true }, who, saved());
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
    const result = joinMatch(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId), saved());
    if (!result) return ack(err('ვერ შეხვალ — ოთახი სავსეა ან თამაში უკვე დაიწყო.'));
    socket.join(ROOM(m.id));
    if (result.isNew) broadcastState(io, m.id);
    broadcastList(io);
    ack(ok(stateFor(result.match, uid())));
  });

  on('leave', (d, ack) => { standUp(io, socket, String(d.matchId ?? '')); ack(ok(null)); });

  on('start', (d, ack) => {
    const id = String(d.matchId ?? '');
    const m = startMatch(id, uid());
    if (!m) return ack(err('ვერ დავიწყებ — ორი მოთამაშე მაინც უნდა იყოს.'));
    scheduleClose(io, id);
    broadcastState(io, id);
    broadcastList(io);
    ack(ok(null));
  });

  /**
   * A phone's throws. `from` is how many it believes were heard; the answer says how many were, so that what was lost
   * on the way is sent again. Watching players see the news of it, and nobody is sent the throws themselves.
   */
  on('casts', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = applyCasts(id, uid(), d.from, d.casts);
    if (!r) return ack(ok({ have: -1 }));
    if (r.fresh.length) queueLive(io, id);
    relayThrows(io, id, uid(), r.fresh);
    if (r.feed.length) io.to(ROOM(id)).emit('toko:feed' as any, { id, items: r.feed });
    ack(ok({ have: r.have }));
  });

  /** The phone's last word: its final throws, and that it has finished. */
  on('done', (d, ack) => {
    const id = String(d.matchId ?? '');
    const r = applyCasts(id, uid(), d.from, d.casts, Date.now(), true);
    if (!r) return ack(ok({ have: -1 }));
    relayThrows(io, id, uid(), r.fresh);
    if (r.feed.length) io.to(ROOM(id)).emit('toko:feed' as any, { id, items: r.feed });
    queueLive(io, id);
    ack(ok({ have: r.have }));
    maybeFinish(io, id);
  });

  on('rematch', (d, ack) => {
    const id = String(d.matchId ?? '');
    const m = rematch(id, uid());
    if (!m) return ack(err('ახალი რაუნდი ვერ დაიწყება.'));
    clearTimers(id);
    broadcastState(io, id);
    broadcastList(io);
    ack(ok(null));
  });

  /**
   * A watcher picks a player to watch: what that player has thrown so far (all the throws the server has played for them),
   * so that the watcher's copy of the lake can catch up; what they throw next comes as `toko:cast`.
   */
  on('follow', (d, ack) => {
    const m = getMatch(String(d.matchId ?? ''));
    if (!m || (!isSpectator(m, uid()) && !m.players.some(p => p.userId === uid()))) return ack(err('Cannot watch this player'));
    const p = m.players.find(x => x.userId === String(d.targetUserId ?? ''));
    if (!p || m.status !== 'round') return ack(err('Nothing to watch'));
    socket.join(WROOM(m.id));
    ack(ok({ casts: p.casts.map(c => [c.t, c.x, c.y]), serverNow: Date.now() }));
  });

  /** A shout across the room — one of the few allowed. */
  on('emote', (d, ack) => {
    const id = String(d.matchId ?? '');
    const e = emote(id, uid(), d.e);
    if (e) io.to(ROOM(id)).emit('toko:emote' as any, { id, ...e });
    ack(ok(null));
  });

  /** Back after a drop or a reload — the same seat, the same score. */
  on('resume', (_d, ack) => {
    const m = resumeForUser(uid(), socket.id);
    if (!m) return ack(ok(null));
    socket.join(ROOM(m.id));
    if (isSpectator(m, uid())) socket.join(WROOM(m.id));
    broadcastState(io, m.id);
    // In a round: the throws heard so far, so that a phone that was reloaded plays on from where the server has it.
    ack(ok({ ...stateFor(m, uid()), ...(resumeInfo(m, uid()) ?? {}) }));
    if (m.status === 'round') socket.emit('toko:live' as any, { id: m.id, rows: live(m) });
  });
}

export function handleTokoDisconnect(io: AppServer, socketId: string): void {
  const matchId = disconnectSocket(socketId);
  if (!matchId) return;
  settle(io, matchId, getMatch(matchId));
}
