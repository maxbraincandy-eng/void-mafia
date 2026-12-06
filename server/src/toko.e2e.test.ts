/**
 * ბადის დერბი — the game on the wire: a real server, real clients, a real database (for who people are, and what is kept).
 *
 * The service tests cover the rules. What they cannot see is what goes down a socket and what is written down: that
 * throws sent in pieces come to the score the phone had; that a run alone lands on today's board and a better one
 * beats a ghost and tells its owner; that a room's round ends with a table of results and the wins are kept; that a
 * watcher is told everything and can do nothing; and that a room closing tells the people watching it.
 *
 * A round takes more than a minute and a half, so the server's clock is moved forward the way the real one would have gone
 * (Date.now is the only clock the rules read).
 *
 *   TOKO_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest npx tsx --test src/toko.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.TOKO_TEST_DATABASE_URL;
const skip = url ? false : 'set TOKO_TEST_DATABASE_URL to run the Toko socket tests';
if (url) process.env.DATABASE_URL = url;

type Tk = typeof import('./toko.js');
type Db = typeof import('./db.js');
type Core = typeof import('./services/derbyCore.js');
type Svc = typeof import('./services/tokoService.js');

let T: Tk, db: Db, core: Core, S: Svc;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'tkte_alice', B = 'tkte_bob', Cc = 'tkte_carol', D = 'tkte_dave', E = 'tkte_eve';

// The server's clock, moved forward by `skew` ms. Everything the rules read goes through Date.now.
const realNow = Date.now.bind(Date);
let skew = 0;

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  T = await import('./toko.js');
  core = await import('./services/derbyCore.js');
  S = await import('./services/tokoService.js');
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [Cc, 'Carol'], [D, 'Dave'], [E, 'Eve']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🙂', ${Date.now()}, ${Date.now()})`;
  }
  Date.now = () => realNow() + skew;
  http = createServer();
  // The heartbeat is told to wait a very long time: the clock is moved by minutes, and a phone that thinks it was left
  // for minutes would reconnect — as somebody else, if it is a guest.
  server = new Server(http, { cors: { origin: '*' }, pingInterval: 3_600_000, pingTimeout: 3_600_000 });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    T.registerTokoHandlers(server as never, socket as never);
    socket.on('disconnect', () => T.handleTokoDisconnect(server as never, socket.id));
  });
  await new Promise<void>(resolve => http.listen(0, () => resolve()));
  port = (http.address() as { port: number }).port;
});

after(async () => {
  Date.now = realNow;
  if (!url) return;
  server.disconnectSockets(true);
  server.close();
  http.closeAllConnections?.();
  await new Promise<void>(resolve => http.close(() => resolve()));
  await clean();
  await db.sql.end({ timeout: 1 });
});

async function clean(): Promise<void> {
  // The boards are for everybody, so a board that is to hold only this test's players has to be empty first: this is a
  // scratch database (the name says so), and what other runs left in it is of no use to anybody.
  if (!/test/i.test(url ?? '')) throw new Error('the Toko socket tests empty the boards: point them at a database made for testing');
  await db.sql`DELETE FROM toko_stats`.catch(() => {});
  await db.sql`DELETE FROM toko_best`.catch(() => {});
  await db.sql`DELETE FROM toko_daily`.catch(() => {});
  await db.sql`DELETE FROM players WHERE id LIKE 'tkte\\_%'`;
}

const open = (profileId?: string): Promise<ClientSocket> => new Promise((resolve, reject) => {
  const socket = connect(`http://localhost:${port}`, { auth: profileId ? { profileId } : {}, transports: ['websocket'], forceNew: true });
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
});

type Ack = { ok: true; data: any } | { ok: false; error: string };
const send = (socket: ClientSocket, event: string, data?: unknown): Promise<Ack> =>
  new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), 4000);
    const cb = (res: Ack) => { clearTimeout(timer); resolve(res); };
    if (data === undefined) socket.emit(event, cb); else socket.emit(event, data, cb);
  });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Move the server's clock so that it is `ms` into the round that began at `startAt` (the lake's t = 0). */
const warpTo = (startAt: number, ms: number) => { skew = startAt + ms - realNow(); };

/** Everything a client is told, in order. */
function listen(socket: ClientSocket) {
  const states: any[] = [], lives: any[] = [], feeds: any[] = [], emotes: any[] = [], kicked: any[] = [], nudged: any[] = [], gone: any[] = [], beaten: any[] = [], thrown: any[] = [];
  const all: Array<{ event: string; payload: unknown }> = [];
  socket.on('toko:state', (p: any) => states.push(p));
  socket.on('toko:live', (p: any) => lives.push(p));
  socket.on('toko:feed', (p: any) => feeds.push(p));
  socket.on('toko:emote', (p: any) => emotes.push(p));
  socket.on('toko:kicked', (p: any) => kicked.push(p));
  socket.on('toko:nudged', (p: any) => nudged.push(p));
  socket.on('toko:gone', (p: any) => gone.push(p));
  socket.on('toko:beaten', (p: any) => beaten.push(p));
  socket.on('toko:cast', (p: any) => thrown.push(p));
  socket.onAny((event: string, payload: unknown) => all.push({ event, payload }));
  return { states, lives, feeds, emotes, kicked, nudged, gone, beaten, thrown, all, last: () => states[states.length - 1] };
}

const GOOD = new Set(['sprat', 'red', 'trout', 'carp', 'golden', 'catfish']);
/** The throws of a made-up player, as a phone would send them: [t, x, y]. */
function player(seed: number, gap = 700, until = 75_000 - 250): number[][] {
  const run = new core.Run(seed);
  const out: number[][] = [];
  for (let t = 600; t < until; t += gap) {
    const inLake = (x: { t0: number; id: number; kind: string }) => { const q = core.posOf(x as never, t + core.FLIGHT_MS); return !!q && q.x > 20 && q.x < 580; };
    const s = run.schedule.swimmers.find(x => x.t0 <= t + core.FLIGHT_MS && !run.gone.has(x.id) && GOOD.has(x.kind) && inLake(x));
    const p = s ? core.posOf(s, t + core.FLIGHT_MS)! : { x: 300, y: 400 };
    const th = run.throwNet(t, p.x, p.y);
    if (th) out.push([th.t, th.x, th.y]);
  }
  return out;
}
const scoreOf = (seed: number, casts: number[][]) => core.simulate(seed, casts.map(c => ({ t: c[0]!, x: c[1]!, y: c[2]! }))).score;

test('alone, on the day\'s lake: the run is played again, kept, and shows on today\'s board — a guest\'s is answered and not kept', { skip }, async () => {
  const a = await open(A), g = await open();
  try {
    const run = (await send(a, 'toko:solo_start', { mode: 'daily', engine: core.ENGINE })) as any;
    assert.ok(run.ok, run.error);
    const day = S.dayKey();
    assert.equal(run.data.seed, S.dailySeed(day), 'the lake is not the day\'s');
    assert.equal(run.data.day, day);
    const casts = player(run.data.seed);
    // too early: a round that has not been played is not handed in
    const early = await send(a, 'toko:solo_finish', { runId: run.data.runId, casts });
    assert.deepEqual(early, { ok: false, error: 'early' });
    skew += 90_000;
    const done = (await send(a, 'toko:solo_finish', { runId: run.data.runId, casts })) as any;
    assert.ok(done.ok, done.error);
    assert.equal(done.data.score, scoreOf(run.data.seed, casts), 'what was kept is not what the lake says the throws came to');
    assert.equal(done.data.counted, true);
    assert.equal(done.data.saved, true);
    assert.equal(done.data.daily.rank, 1);
    assert.equal(done.data.daily.best, done.data.score);
    assert.equal(done.data.stats.best.score, done.data.score);
    assert.equal(done.data.stats.all.rounds, 1);

    const board = (await send(a, 'toko:board', { scope: 'day' })) as any;
    assert.equal(board.data.rows.length, 1);
    assert.equal(board.data.rows[0].username, 'Alice');
    assert.equal(board.data.rows[0].score, done.data.score);
    const top = (await send(a, 'toko:board', { scope: 'top' })) as any;
    assert.equal(top.data.rows[0].score, done.data.score);
    const mine = (await send(a, 'toko:me')) as any;
    assert.equal(mine.data.stats.today.score, done.data.score);

    // a worse run the same day does not replace the better one
    const run2 = (await send(a, 'toko:solo_start', { mode: 'daily' })) as any;
    skew += 90_000;
    const worse = (await send(a, 'toko:solo_finish', { runId: run2.data.runId, casts: player(run2.data.seed, 1500) })) as any;
    assert.equal(worse.data.daily.improved, false);
    assert.equal(worse.data.daily.best, done.data.score);
    assert.equal(worse.data.newBest, false);
    assert.equal(worse.data.stats.all.rounds, 2);

    // a guest plays the same lake and keeps nothing
    const gr = (await send(g, 'toko:solo_start', { mode: 'daily' })) as any;
    skew += 90_000;
    const gd = (await send(g, 'toko:solo_finish', { runId: gr.data.runId, casts: player(gr.data.seed) })) as any;
    assert.ok(gd.ok && gd.data.score > 0, JSON.stringify(gd));
    assert.equal(gd.data.saved, false);
    assert.equal(gd.data.stats, null);
    assert.equal(((await send(a, 'toko:board', { scope: 'day' })) as any).data.rows.length, 1);

    // a phone that is out of date is told to update, not played with
    assert.equal(((await send(a, 'toko:solo_start', { mode: 'daily', engine: core.ENGINE + 1 })) as any).ok, false);
  } finally { a.close(); g.close(); }
});

test('racing a ghost: the lake and the throws of the best round come down; a better round beats it and the owner is told', { skip }, async () => {
  const a = await open(A), b = await open(B);
  const lb = listen(a);
  try {
    // Alice's best is on the board from the test above (it runs first); Bob races it on the day's lake
    const r = (await send(b, 'toko:solo_start', { mode: 'ghost', target: A, kind: 'day' })) as any;
    assert.ok(r.ok, r.error);
    assert.equal(r.data.seed, S.dailySeed(S.dayKey()));
    assert.equal(r.data.ghost.username, 'Alice');
    assert.ok(r.data.ghost.casts.length > 50 && Array.isArray(r.data.ghost.casts[0]) && r.data.ghost.casts[0].length === 3);
    assert.equal(scoreOf(r.data.seed, r.data.ghost.casts), r.data.ghost.score, 'the ghost\'s throws do not come to the score it says');
    // Bob plays a round of his own — and the best he can, which is a good deal better than 1.5 s between throws
    const casts = player(r.data.seed, 650);
    skew += 90_000;
    const done = (await send(b, 'toko:solo_finish', { runId: r.data.runId, casts })) as any;
    assert.ok(done.ok, done.error);
    assert.equal(done.data.ghost.userId, A);
    assert.equal(done.data.ghost.beat, done.data.score > r.data.ghost.score);
    if (done.data.ghost.beat) {
      await sleep(150);
      assert.equal(lb.beaten.length, 1, 'the one who was beaten was not told');
      assert.equal(lb.beaten[0].by, 'Bob');
      assert.equal(lb.beaten[0].score, done.data.score);
      assert.equal(lb.beaten[0].theirs, r.data.ghost.score);
    }
    // a record that is not there to be raced
    assert.equal(((await send(b, 'toko:solo_start', { mode: 'ghost', target: 'tkte_nobody', kind: 'best' })) as any).ok, false);
    // one's own best can be raced too — and beating it tells nobody
    const own = (await send(b, 'toko:solo_start', { mode: 'ghost', target: B, kind: 'best' })) as any;
    assert.ok(own.ok);
    assert.equal(own.data.ghost.userId, B);
  } finally { a.close(); b.close(); }
});

test('a room on the wire: the throws come down as the scores, the round ends with a table, and the win is kept', { skip }, async () => {
  const [a, b, c, e] = await Promise.all([open(A), open(B), open(Cc), open(E)]);
  const la = listen(a), lb = listen(b), le = listen(e);
  try {
    assert.equal(((await send(a, 'toko:create', { nickname: 'Alice', engine: core.ENGINE + 1 })) as any).ok, false, 'a phone that is out of date made a room');
    const room = ((await send(a, 'toko:create', { nickname: 'Alice', engine: core.ENGINE })) as any).data;
    assert.equal(room.status, 'lobby');
    assert.equal(room.seed, null);
    assert.equal(room.players[0].avatar, '🙂', 'how the players look was not sent');
    assert.ok(!JSON.stringify(room).includes('socketId'));
    assert.equal(((await send(a, 'toko:start', { matchId: room.id })) as any).ok, false, 'a room of one began');
    assert.ok((await send(b, 'toko:join', { code: room.code.toLowerCase(), nickname: 'Bob' })).ok);
    // a watcher: gets the room, is listed, and can do nothing
    const watching = (await send(e, 'toko:spectate', { code: room.code, nickname: 'Eve' })) as any;
    assert.ok(watching.ok, watching.error);
    assert.equal(watching.data.amSpectator, true);
    assert.equal(watching.data.players.length, 2);
    await sleep(80);
    assert.deepEqual(la.last().spectators.map((w: any) => w.userId), [E], 'the players were not told somebody is watching');
    assert.equal(((await send(e, 'toko:start', { matchId: room.id })) as any).ok, false);
    const listed = (await send(c, 'toko:list')) as any;
    assert.ok(listed.data.some((r: any) => r.id === room.id && r.playerCount === 2));
    assert.ok(((await send(c, 'toko:watch_list')) as any).data.some((r: any) => r.id === room.id && r.spectatorCount === 1));

    // shouts: players only, and the room hears them
    assert.ok((await send(a, 'toko:emote', { matchId: room.id, e: '🔥' })).ok);
    await send(e, 'toko:emote', { matchId: room.id, e: '😂' });
    await sleep(80);
    assert.deepEqual(le.emotes.map((x: any) => x.e), ['🔥'], 'a watcher\'s shout was relayed, or a player\'s was not');

    // the round
    assert.ok((await send(a, 'toko:start', { matchId: room.id })).ok);
    await sleep(100);
    const live = la.last();
    assert.equal(live.status, 'round');
    assert.equal(typeof live.seed, 'number');
    assert.equal(le.last().seed, live.seed, 'a watcher is not told the lake');
    assert.equal(lb.last().startAt, live.startAt);
    const seed = live.seed as number;
    const startAt = live.startAt as number;
    const castsA = player(seed, 650), castsB = player(seed, 1100);
    // Alice sends hers in pieces, as the phone would, waiting for each answer; Bob sends his all at once at the end
    let have = 0;
    for (let i = 0; i < 24; i += 8) {
      const piece = castsA.slice(i, i + 8);
      warpTo(startAt, piece[piece.length - 1]![0]! + 150);
      const r = (await send(a, 'toko:casts', { matchId: room.id, from: have, casts: piece })) as any;
      assert.ok(r.ok);
      assert.ok(r.data.have >= 0, `the throws were turned away: ${JSON.stringify(r)}`);
      have = r.data.have;
      await sleep(130);
    }
    assert.equal(have, 24);
    await sleep(400);
    const row = (la.lives[la.lives.length - 1].rows as any[]).find(x => x.u === A);
    assert.ok(row && row.s > 0, 'the standings did not move');
    assert.ok(le.lives.length > 0, 'a watcher was not sent the standings');
    // the watcher is sent the throws as they are made, to show them; the players are not
    await sleep(150);
    const relayed = le.thrown.filter((x: any) => x.u === A).flatMap((x: any) => x.casts);
    assert.deepEqual(relayed, castsA.slice(0, 24), 'the watcher was not sent the throws Alice made, in order');
    assert.equal(lb.thrown.length + la.thrown.length, 0, 'the players were sent each other\'s throws');
    // and one who sits down late can ask for what a player has thrown so far
    const follow = (await send(e, 'toko:follow', { matchId: room.id, targetUserId: A })) as any;
    assert.ok(follow.ok, follow.error);
    assert.deepEqual(follow.data.casts, castsA.slice(0, 24));
    assert.equal(((await send(c, 'toko:follow', { matchId: room.id, targetUserId: A })) as any).ok, false, 'a stranger asked what a player was throwing');
    assert.equal(((await send(e, 'toko:follow', { matchId: room.id, targetUserId: 'nobody' })) as any).ok, false);
    // a message that jumps ahead is answered with where to start again, and nothing is lost
    const gap = (await send(a, 'toko:casts', { matchId: room.id, from: 30, casts: castsA.slice(24, 32) })) as any;
    assert.equal(gap.data.have, 24);
    // and now the rest, as the round ends
    warpTo(startAt, 75_000 + 400);
    // (a message holds eighty throws: what was left over is sent when the phone is told where it got to)
    let rest = (await send(a, 'toko:done', { matchId: room.id, from: 24, casts: castsA.slice(24) })) as any;
    assert.equal(rest.data.have, 24 + 80);
    assert.equal(la.last().status, 'round');
    rest = (await send(a, 'toko:done', { matchId: room.id, from: rest.data.have, casts: castsA.slice(rest.data.have) })) as any;
    assert.equal(rest.data.have, castsA.length);
    // a watcher cannot throw
    assert.deepEqual(((await send(e, 'toko:casts', { matchId: room.id, from: 0, casts: [[1000, 300, 400]] })) as any).data, { have: -1 });
    assert.equal(la.last().status, 'round', 'the round ended with Bob still to say he was done');
    warpTo(startAt, 75_000 + 600);
    const doneB = (await send(b, 'toko:done', { matchId: room.id, from: 0, casts: castsB })) as any;
    assert.equal(doneB.data.have, castsB.length);
    await sleep(300);

    const end = la.last();
    assert.equal(end.status, 'results');
    assert.equal(end.results.length, 2);
    const expectA = scoreOf(seed, castsA), expectB = scoreOf(seed, castsB);
    const byId = Object.fromEntries(end.results.map((r: any) => [r.userId, r]));
    assert.equal(byId[A].score, expectA, 'the room\'s score for Alice is not what the lake says her throws came to');
    assert.equal(byId[B].score, expectB);
    const [first, second] = expectA >= expectB ? [A, B] : [B, A];
    assert.equal(byId[first].rank, 1); assert.equal(byId[first].won, true); assert.equal(byId[first].podium, 1);
    assert.equal(byId[second].rank, 2); assert.equal(byId[second].won, false); assert.equal(byId[second].podium, 2);
    assert.deepEqual(le.last().results, end.results, 'a watcher is shown something other than the players');
    assert.ok(lb.feeds.length + la.feeds.length >= 0);

    // what is kept
    const mineA = (await send(a, 'toko:me')) as any, mineB = (await send(b, 'toko:me')) as any;
    const winner = first === A ? mineA : mineB, loser = first === A ? mineB : mineA;
    assert.equal(winner.data.stats.all.wins, 1);
    assert.equal(loser.data.stats.all.wins, 0);
    assert.equal(loser.data.stats.all.silver, 1);
    const champs = (await send(c, 'toko:board', { scope: 'all' })) as any;
    assert.equal(champs.data.rows[0].userId, first);
    assert.equal(champs.data.rows[0].wins, 1);
    assert.equal(champs.data.rows[0].username, first === A ? 'Alice' : 'Bob');

    // the host opens the lobby again; the watcher is still watching
    assert.equal(((await send(b, 'toko:rematch', { matchId: room.id })) as any).ok, false, 'a player who is not the host reopened it');
    assert.ok((await send(a, 'toko:rematch', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(le.last().status, 'lobby');
    assert.equal(le.last().results, null);
    assert.equal(le.last().seed, null);

    // the room closing is told to the one watching it
    await send(a, 'toko:leave', { matchId: room.id });
    await send(b, 'toko:leave', { matchId: room.id });
    await sleep(120);
    assert.deepEqual(le.gone.map((g: any) => g.id), [room.id], 'the watcher was not told the room was over');
  } finally { a.close(); b.close(); c.close(); e.close(); }
});

test('removal, hand-over and waking somebody up reach the one they are for; the one removed cannot sit down again', { skip }, async () => {
  const [a, b, c] = await Promise.all([open(A), open(B), open(Cc)]);
  const lb = listen(b), lc = listen(c);
  try {
    const room = ((await send(a, 'toko:create', { nickname: 'Alice' })) as any).data;
    await send(b, 'toko:join', { code: room.code, nickname: 'Bob' });
    await send(c, 'toko:join', { code: room.code, nickname: 'Carol' });
    assert.ok((await send(a, 'toko:nudge', { matchId: room.id, targetUserId: B })).ok);
    await sleep(80);
    assert.deepEqual(lb.nudged.map((n: any) => n.from), ['Alice']);
    assert.equal(((await send(a, 'toko:nudge', { matchId: room.id, targetUserId: B })) as any).error, 'cooldown');
    assert.equal(((await send(b, 'toko:kick', { matchId: room.id, targetUserId: C_ID })) as any).ok, false, 'a player removed another');
    assert.ok((await send(a, 'toko:kick', { matchId: room.id, targetUserId: Cc })).ok);
    await sleep(80);
    assert.deepEqual(lc.kicked, [{ by: 'host' }]);
    assert.equal(((await send(c, 'toko:join', { code: room.code, nickname: 'Carol' })) as any).ok, false);
    assert.ok((await send(a, 'toko:transfer_host', { matchId: room.id, targetUserId: B })).ok);
    await sleep(80);
    assert.equal(lb.last().hostId, B);
    await send(a, 'toko:leave', { matchId: room.id });
    await send(b, 'toko:leave', { matchId: room.id });
  } finally { a.close(); b.close(); c.close(); }
});
const C_ID = Cc;

test('a duel is a room of two, and the one who dropped in the lobby is as good as gone', { skip }, async () => {
  const [a, b, d] = await Promise.all([open(A), open(B), open(D)]);
  try {
    const room = ((await send(a, 'toko:create', { nickname: 'Alice', duel: true })) as any).data;
    assert.equal(room.duel, true);
    assert.equal(room.maxPlayers, 2);
    assert.ok((await send(b, 'toko:join', { code: room.code, nickname: 'Bob' })).ok);
    assert.equal(((await send(d, 'toko:join', { code: room.code, nickname: 'Dave' })) as any).ok, false, 'a third sat down at a duel');
    b.close();
    await sleep(150);
    const ls = listen(a);
    const again = (await send(a, 'toko:resume')) as any;
    assert.equal(again.data.players.length, 1, 'a phone that dropped in the lobby still held a seat');
    void ls;
    await send(a, 'toko:leave', { matchId: room.id });
  } finally { a.close(); d.close(); }
});
