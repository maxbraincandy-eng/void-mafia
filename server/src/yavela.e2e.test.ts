/**
 * ყაველას თავგადასავალი — socket-level tests, with a real server, real clients and a real database.
 *
 * The service tests cover the rules. What they cannot see is the order things happen in on the
 * wire: that the seed is not sent until the host presses start, that a round closes by itself the
 * moment the last phone says it is done — and not before, there being no clock to end it — and that
 * what was won has been written down before the result reaches the screen: the first thing a player
 * does on the result is ask what they hold.
 *
 *   YAVELA_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/yavela.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.YAVELA_TEST_DATABASE_URL;
const skip = url ? false : 'set YAVELA_TEST_DATABASE_URL to run the ყაველა socket tests';
if (url) process.env.DATABASE_URL = url;

type Yav = typeof import('./yavela.js');
type Db = typeof import('./db.js');
type Stats = typeof import('./services/yavelaStats.js');
type Svc = typeof import('./services/yavelaService.js');
type Sched = typeof import('./services/yavelaSchedule.js');

let Y: Yav, db: Db, S: Stats, V: Svc, K: Sched;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'yte_alice', B = 'yte_bob', C = 'yte_carol';

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  Y = await import('./yavela.js');
  S = await import('./services/yavelaStats.js');
  V = await import('./services/yavelaService.js');
  K = await import('./services/yavelaSchedule.js');
  await S.ensureSchema();
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [C, 'Carol']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🙂', ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    Y.registerYavelaHandlers(server as never, socket as never);
    // What socket.ts does on every disconnect.
    socket.on('disconnect', () => Y.handleYavelaDisconnect(server as never, socket.id));
  });
  await new Promise<void>(resolve => http.listen(0, () => resolve()));
  port = (http.address() as { port: number }).port;
});

after(async () => {
  if (!url) return;
  server.disconnectSockets(true);
  server.close();
  http.closeAllConnections?.();
  await new Promise<void>(resolve => http.close(() => resolve()));
  await clean();
  await db.sql.end({ timeout: 1 });
});

async function clean(): Promise<void> {
  await db.sql`DELETE FROM yavela_stats WHERE player_id LIKE 'yte\\_%'`;
  await db.sql`DELETE FROM players WHERE id LIKE 'yte\\_%'`;
}

const open = (profileId?: string): Promise<ClientSocket> => new Promise((resolve, reject) => {
  const socket = connect(`http://localhost:${port}`, { auth: profileId ? { profileId } : {}, transports: ['websocket'], forceNew: true });
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
});

type Ack = { ok: true; data: any } | { ok: false; error: string };
/** Events with no payload are sent with the acknowledgement alone, as the app does. */
const send = (socket: ClientSocket, event: string, data?: unknown): Promise<Ack> =>
  new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), 3000);
    const cb = (res: Ack) => { clearTimeout(timer); resolve(res); };
    if (data === undefined) socket.emit(event, cb); else socket.emit(event, data, cb);
  });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Everything a client is told, in order. */
function listen(socket: ClientSocket) {
  const states: any[] = [], lives: any[] = [];
  socket.on('yavela:state', (p: any) => states.push(p));
  socket.on('yavela:live', (p: any) => lives.push(p));
  return { states, lives, last: () => states[states.length - 1] };
}

test('a room is played from the lobby to the result, and what was won is kept', { skip }, async () => {
  const [a, b] = await Promise.all([open(A), open(B)]);
  const la = listen(a), lb = listen(b);
  try {
    const made = await send(a, 'yavela:create', { nickname: 'whatever I say' });
    assert.ok(made.ok);
    const room = (made as any).data;
    assert.equal(room.status, 'lobby');
    assert.equal(room.seed, null, 'the rain was sent to the lobby');
    assert.equal(room.players[0].nickname, 'Alice', 'a name was taken from the client instead of the profile');

    const joined = await send(b, 'yavela:join', { code: room.code });
    assert.ok(joined.ok);
    await sleep(80);
    assert.equal(la.last().players.length, 2, 'the host was not told someone came in');

    assert.equal((await send(b, 'yavela:start', { matchId: room.id })).ok, false, 'a guest started the round');
    const started = await send(a, 'yavela:start', { matchId: room.id });
    assert.ok(started.ok);
    await sleep(80);
    for (const l of [la, lb]) {
      const s = l.last();
      assert.equal(s.status, 'round');
      assert.equal(typeof s.seed, 'number');
      assert.ok(s.startAt > s.serverNow, 'the countdown has to be ahead of the clock it is measured by');
    }
    assert.equal(la.last().seed, lb.last().seed, 'two phones were given different rain');

    const seed = la.last().seed as number;
    // Nothing can have been caught before the first medal arrives: wait until one has, and a little past it.
    const sched = K.makeSchedule(seed);
    const firstGood = Math.min(...sched.filter(it => !K.isBad(it.kind)).map(it => it.arrive));
    // ...and long enough to count as a hand.
    const playedMs = Math.max(firstGood + 400, V.MIN_HAND_MS + 100);
    const ahead = K.arrived(sched, playedMs);
    assert.ok(K.pointsOf(ahead.counts) > 0);
    await sleep(la.last().startAt + playedMs - Date.now());
    const lateJoin = await open(C);
    assert.equal((await send(lateJoin, 'yavela:join', { code: room.code })).ok, false, 'somebody joined in the middle of a round');
    lateJoin.close();

    // Bob tells it as it goes; Alice sits there and says it is over. The room closes on the last word.
    b.emit('yavela:report', { matchId: room.id, counts: { bronze: 1 }, hits: 0, ms: playedMs });
    await sleep(350);
    assert.ok(la.lives.length > 0, 'nobody was shown how the others were doing');
    assert.ok(la.lives.at(-1).rows.some((r: any) => r.userId === B), 'the strip does not have Bob in it');
    const mine = { counts: { bronze: 999, silver: 999, gold: 999, cup: 999 }, hits: 0, ms: playedMs };
    a.emit('yavela:report', { matchId: room.id, ...mine, final: true });
    await sleep(400);
    assert.equal(la.last().status, 'round', 'the round closed with Bob still playing — or a clock closed it');
    b.emit('yavela:report', { matchId: room.id, counts: {}, hits: 3, ms: playedMs, final: true });
    await sleep(500);

    const done = la.last();
    assert.equal(done.status, 'results', 'the round did not close when both were done');
    assert.equal(done.results.length, 2);
    const first = done.results[0];
    assert.equal(first.userId, A);
    // Alice claimed far more than any phone could have, a few seconds in: she is paid what the rain allowed.
    assert.equal(first.points, K.pointsOf(ahead.counts));
    assert.equal(first.won, true, 'the winner of a room of two got no cup');
    assert.deepEqual(lb.last().results.map((r: any) => r.userId), [A, B]);

    // It is already written down.
    const written = await S.getMine(A);
    assert.equal(written.all.rounds, 1);
    assert.equal(written.all.points, first.points);
    assert.equal(written.all.wins, 1);
    assert.equal(written.all.cups, first.cupsGained);
    assert.equal((await S.getMine(B)).all.rounds, 1);

    // The room can be played again, by the host only.
    assert.equal((await send(b, 'yavela:rematch', { matchId: room.id })).ok, false);
    assert.ok((await send(a, 'yavela:rematch', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(lb.last().status, 'lobby');
    assert.equal(lb.last().seed, null);
  } finally { a.close(); b.close(); }
});

test('a round on one\'s own is paid once, and only for what could have happened', { skip }, async () => {
  const c = await open(C);
  try {
    const run = await send(c, 'yavela:solo_start');
    assert.ok(run.ok);
    const { runId, seed } = (run as any).data;
    await sleep(4300);
    const ceiling = K.arrived(K.makeSchedule(seed), 4200);
    const claim = { runId, counts: { bronze: 50, silver: 50, gold: 50, cup: 50 }, hits: 50, ms: 4200 };
    const done = await send(c, 'yavela:solo_finish', claim);
    assert.ok(done.ok, JSON.stringify(done));
    const d = (done as any).data;
    assert.equal(d.points, K.pointsOf(ceiling.counts), 'the points were not worked out from the rain');
    assert.equal(d.saved, true);
    assert.equal(d.counted, true);
    assert.equal(d.stats.all.rounds, 1);
    assert.equal(d.stats.all.points, d.points);
    assert.equal((await send(c, 'yavela:solo_finish', claim)).ok, false, 'the same run was paid twice');
    assert.equal((await send(c, 'yavela:solo_finish', { ...claim, runId: 'ys_nope' })).ok, false);
  } finally { c.close(); }
});

test('a guest can play but nothing is written down for them', { skip }, async () => {
  const g = await open();
  try {
    const run = await send(g, 'yavela:solo_start');
    assert.ok(run.ok);
    const done = await send(g, 'yavela:solo_finish', { runId: (run as any).data.runId, counts: {}, hits: 0, ms: 0 });
    assert.ok(done.ok);
    assert.equal((done as any).data.saved, false);
    assert.equal((done as any).data.counted, false, 'a zero-second run was counted');
    assert.equal((done as any).data.stats, null);
    const me = await send(g, 'yavela:me');
    assert.equal((me as any).data.saved, false);
  } finally { g.close(); }
});

test('the board has them, in order, and says who is asking', { skip }, async () => {
  const a = await open(A);
  try {
    const board = await send(a, 'yavela:board', { scope: 'all' });
    assert.ok(board.ok);
    const rows = (board as any).data.rows.filter((r: any) => r.userId.startsWith('yte_'));
    assert.deepEqual(rows.map((r: any) => r.username).sort(), ['Alice', 'Bob', 'Carol']);
    assert.ok(rows.every((r: any) => r.rounds >= 1 && r.totalRounds >= 1));
    assert.ok(rows.every((r: any, i: number, all: any[]) => i === 0 || r.cups <= all[i - 1].cups), 'not in order of cups');
    const season = await send(a, 'yavela:board');
    assert.ok(season.ok, 'the board is answered when nothing is said (it is the TOP one)');
    const top = (season as any).data.rows.filter((r: any) => r.userId.startsWith('yte_'));
    assert.ok(top.length >= 1 && top.every((r: any) => r.best > 0), 'somebody who never scored is on the TOP board');
    assert.ok(top.every((r: any, i: number, all: any[]) => i === 0 || r.best <= all[i - 1].best), 'the TOP board is not in order of the best run');
    const named = await send(a, 'yavela:board', { scope: 'top' });
    assert.deepEqual((named as any).data.rows.map((r: any) => r.userId), (season as any).data.rows.map((r: any) => r.userId));
    const old = await send(a, 'yavela:board', { scope: 'season' });
    assert.ok(old.ok, 'a phone that has not reloaded yet asks for the season board and must still be answered');
  } finally { a.close(); }
});

test('a phone that drops mid-round no longer holds the round up', { skip }, async () => {
  const [a, b] = await Promise.all([open(A), open(B)]);
  const la = listen(a);
  try {
    const room = ((await send(a, 'yavela:create')) as any).data;
    await send(b, 'yavela:join', { code: room.code });
    await send(a, 'yavela:start', { matchId: room.id });
    await sleep(150);
    await sleep(Math.max(0, la.last().startAt - Date.now()) + 250);
    a.emit('yavela:report', { matchId: room.id, counts: {}, hits: 0, ms: 200, final: true });
    await sleep(150);
    assert.equal(la.last().status, 'round', 'the round closed with Bob still playing');
    b.close();                                   // Bob's phone goes
    await sleep(500);
    assert.equal(la.last().status, 'results', 'a dropped player held the round up');
  } finally { a.close(); b.close(); }
});


/** What a watcher is told, in order. */
function watch(socket: ClientSocket) {
  const states: any[] = [], lives: any[] = [], pos: any[] = [], gone: any[] = [];
  socket.on('yavela:state', (p: any) => states.push(p));
  socket.on('yavela:live', (p: any) => lives.push(p));
  socket.on('yavela:pos', (p: any) => pos.push(p));
  socket.on('yavela:gone', (p: any) => gone.push(p));
  return { states, lives, pos, gone, last: () => states[states.length - 1] };
}

test('a watcher sees the room, the round and where each thumb is — and the players see only who is watching', { skip }, async () => {
  const [a, b, c] = await Promise.all([open(A), open(B), open(C)]);
  const la = listen(a), lb = listen(b), wc = watch(c);
  const posA: any[] = [], posB: any[] = [];
  a.on('yavela:pos', (p: any) => posA.push(p));
  b.on('yavela:pos', (p: any) => posB.push(p));
  try {
    const room = ((await send(a, 'yavela:create', { nickname: 'x' })) as any).data;
    await send(b, 'yavela:join', { code: room.code });

    assert.equal((await send(c, 'yavela:spectate', { code: 'NOSUCH' })).ok, false);
    const listed = await send(c, 'yavela:watch_list');
    assert.ok((listed as any).data.some((r: any) => r.id === room.id && r.status === 'lobby' && r.playerCount === 2), 'a room with players in it was not offered to watch');

    const watching = await send(c, 'yavela:spectate', { code: room.code.toLowerCase(), nickname: 'whatever I say' });
    assert.ok(watching.ok, (watching as any).error);
    const seen = (watching as any).data;
    assert.equal(seen.players.length, 2, 'a watcher was counted as a player');
    assert.equal(seen.spectators.length, 1);
    assert.equal(seen.spectators[0].nickname, 'Carol', 'a name was taken from the client instead of the profile');
    assert.ok(!JSON.stringify(seen).includes('socketId'));
    await sleep(80);
    assert.deepEqual(la.last().spectators.map((w: any) => w.userId), [C], 'the players were not told somebody is watching');
    assert.deepEqual(lb.last().spectators.map((w: any) => w.userId), [C]);

    // a watcher has no say in how the room goes
    assert.equal((await send(c, 'yavela:start', { matchId: room.id })).ok, false);
    c.emit('yavela:report', { matchId: room.id, counts: { bronze: 5 }, hits: 0, ms: 10 });
    assert.equal((await send(c, 'yavela:rematch', { matchId: room.id })).ok, false);

    // the round begins: the watcher gets the same seed and the same start as the players
    assert.ok((await send(a, 'yavela:start', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(wc.last().status, 'round');
    assert.equal(wc.last().seed, la.last().seed, 'a watcher was given another rain than the players');
    assert.equal(wc.last().startAt, la.last().startAt);

    // thumbs: only after the countdown, only from the players, only to the watcher
    a.emit('yavela:pos', { matchId: room.id, x: 123.4 });
    await sleep(100);
    assert.equal(wc.pos.length, 0, 'a position was passed on during the countdown');
    await sleep(Math.max(0, la.last().startAt - Date.now()) + 300);
    a.emit('yavela:pos', { matchId: room.id, x: 123.4 });
    b.emit('yavela:pos', { matchId: room.id, x: 300 });
    c.emit('yavela:pos', { matchId: room.id, x: 5 });
    await sleep(150);
    assert.deepEqual(wc.pos.map((p: any) => [p.u, p.x]).sort(), [[A, 123], [B, 300]], 'the watcher was not told where the thumbs are');
    assert.equal(posA.length + posB.length, 0, 'a thumb\'s position reached another player');

    // the standings reach the watcher as they reach the players
    a.emit('yavela:report', { matchId: room.id, counts: { bronze: 1 }, hits: 0, ms: 1500 });
    await sleep(500);
    assert.ok(wc.lives.length > 0, 'the watcher was not given the standings');
    assert.deepEqual(wc.lives[wc.lives.length - 1].rows.map((r: any) => r.userId).sort(), [A, B]);

    // the end: both finish, the result reaches the watcher too
    const startAt = la.last().startAt as number;
    const sched = K.makeSchedule(la.last().seed as number);
    const playedMs = Math.max(V.MIN_HAND_MS + 100, 1500);
    await sleep(Math.max(0, startAt + playedMs - Date.now()));
    for (const s of [a, b]) s.emit('yavela:report', { matchId: room.id, counts: K.emptyCounts(), hits: K.LIVES, ms: playedMs, final: true });
    await sleep(500);
    void sched;
    assert.equal(wc.last().status, 'results', 'the watcher was not shown the result');
    assert.equal(wc.last().results.length, 2, 'a watcher was ranked');

    // the players get up one by one; when the last has gone the room is over and the watcher is told
    assert.ok((await send(a, 'yavela:leave', { matchId: room.id })).ok);
    assert.equal(wc.gone.length, 0);
    assert.ok((await send(b, 'yavela:leave', { matchId: room.id })).ok);
    await sleep(100);
    assert.deepEqual(wc.gone, [{ id: room.id }], 'a watcher was left looking at a room that is gone');
    const back = await send(c, 'yavela:resume');
    assert.ok(back.ok);
    assert.equal((back as any).data, null, 'a watcher was put back into a room that is gone');
  } finally { a.close(); b.close(); c.close(); }
});

test('a phone that was watching and drops is no longer watching; getting up changes nothing for the players', { skip }, async () => {
  const [a, b, c] = await Promise.all([open(A), open(B), open(C)]);
  const la = listen(a);
  try {
    const room = ((await send(a, 'yavela:create', { nickname: 'x' })) as any).data;
    await send(b, 'yavela:join', { code: room.code });
    assert.ok((await send(c, 'yavela:spectate', { code: room.code })).ok);
    await sleep(60);
    assert.equal(la.last().spectators.length, 1);
    assert.ok((await send(c, 'yavela:leave', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(la.last().spectators.length, 0);
    assert.equal(la.last().players.length, 2);
    assert.ok((await send(c, 'yavela:spectate', { code: room.code })).ok, 'a watcher cannot sit down again');
    c.close();
    await sleep(150);
    assert.equal(la.last().spectators.length, 0, 'the players were not told the watcher went');
    const c2 = await open(C);
    try { assert.equal(((await send(c2, 'yavela:resume')) as any).data, null, 'a watcher was held a place'); } finally { c2.close(); }
  } finally { a.close(); b.close(); c.close(); }
});
