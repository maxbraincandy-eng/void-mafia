/**
 * ტყუილების ოსტატი — the table, on the wire: real server, real socket.io clients, a real database (for how
 * people look and who is staff).
 *
 * The service tests cover the rules. These cover what each phone is actually sent: that a watcher gets every
 * state the players get, in each phase, and never the truth or a bluff before its time; that a watcher's
 * button presses do nothing; that removing somebody and waking somebody up reach that one phone; and that a
 * table which can no longer be played tells whoever is still looking at it.
 *
 *   LIES_TABLE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/lies.table.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.LIES_TABLE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIES_TABLE_TEST_DATABASE_URL to run the ტყუილების ოსტატი table socket tests';
if (url) process.env.DATABASE_URL = url;

type Lies = typeof import('./lies.js');
type Svc = typeof import('./services/liesService.js');
type Db = typeof import('./db.js');

let L: Lies, S: Svc, db: Db;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'lte_alice', B = 'lte_bob', C = 'lte_carol', W = 'lte_watcher';

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  L = await import('./lies.js');
  S = await import('./services/liesService.js');
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [C, 'Carol'], [W, 'Wendy']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🙂', ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    L.registerLiesHandlers(server as never, socket as never);
    socket.on('disconnect', () => L.handleLiesDisconnect(server as never, socket.id));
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
  await db.sql`DELETE FROM players WHERE id LIKE 'lte\\_%'`;
}

const open = (profileId?: string): Promise<ClientSocket> => new Promise((resolve, reject) => {
  const socket = connect(`http://localhost:${port}`, { auth: profileId ? { profileId } : {}, transports: ['websocket'], forceNew: true });
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
});

type Ack = { ok: true; data: any } | { ok: false; error: string };
const send = (socket: ClientSocket, event: string, data?: unknown): Promise<Ack> =>
  new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), 3000);
    const cb = (res: Ack) => { clearTimeout(timer); resolve(res); };
    if (data === undefined) socket.emit(event, cb); else socket.emit(event, data, cb);
  });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Everything a phone is told, in order. */
function listen(socket: ClientSocket) {
  const states: any[] = [], kicked: any[] = [], nudged: any[] = [];
  socket.on('lies:state', (p: any) => states.push(p));
  socket.on('lies:kicked', (p: any) => kicked.push(p));
  socket.on('lies:nudged', (p: any) => nudged.push(p));
  return { states, kicked, nudged, last: () => states[states.length - 1] };
}

/** A table of three, started from the lobby, with Wendy watching. */
async function playing(a: ClientSocket, b: ClientSocket, c: ClientSocket, w: ClientSocket) {
  const room = ((await send(a, 'lies:create', { nickname: 'Alice', rounds: 2 })) as any).data;
  assert.ok((await send(b, 'lies:join', { code: room.code, nickname: 'Bob' })).ok);
  assert.ok((await send(c, 'lies:join', { code: room.code, nickname: 'Carol' })).ok);
  const watching = await send(w, 'lies:spectate', { code: room.code.toLowerCase(), nickname: 'Wendy' });
  assert.ok(watching.ok, (watching as any).error);
  return { room, seen: (watching as any).data };
}

test('a watcher is sent every phase, never the truth or a bluff before its time, and cannot act', { skip }, async () => {
  const [a, b, c, w] = await Promise.all([open(A), open(B), open(C), open(W)]);
  const la = listen(a), lw = listen(w);
  try {
    assert.ok((await send(w, 'lies:watch_list')).ok);
    const { room, seen } = await playing(a, b, c, w);
    assert.equal(seen.amSpectator, true);
    assert.equal(seen.players.length, 3, 'the watcher was counted as a player');
    assert.equal(seen.players[0].avatar, '🙂', 'a player\'s look was not taken from the profile');
    assert.ok(!JSON.stringify(seen).includes('socketId'), 'a socket id was sent');
    await sleep(80);
    assert.deepEqual(la.last().spectators.map((s: any) => s.userId), [W], 'the players were not told somebody is watching');
    const listed = (await send(w, 'lies:watch_list')) as any;
    assert.ok(listed.data.some((r: any) => r.id === room.id && r.spectatorCount === 1));

    assert.equal((await send(w, 'lies:start', { matchId: room.id })).ok, false, 'a watcher started the game');
    assert.ok((await send(a, 'lies:start', { matchId: room.id })).ok);
    await sleep(80);
    const truth = S.getMatch(room.id)!.question!.answer;
    assert.equal(lw.last().status, 'writing');
    assert.ok(lw.last().prompt, 'the watcher was not shown the prompt');
    assert.equal(lw.last().endsAt, la.last().endsAt, 'the watcher\'s clock is not the players\' clock');

    assert.equal((await send(w, 'lies:bluff', { matchId: room.id, text: 'mine' })).ok, false, 'a watcher wrote a bluff');
    await send(a, 'lies:bluff', { matchId: room.id, text: 'lte-bluff-a' });
    await send(b, 'lies:bluff', { matchId: room.id, text: 'lte-bluff-b' });
    await sleep(80);
    assert.deepEqual(lw.last().players.map((p: any) => p.done), [true, true, false]);
    for (const s of lw.states) {
      const txt = JSON.stringify(s);
      assert.ok(!txt.includes(truth), 'the truth reached a watcher before the options');
      assert.ok(!txt.includes('lte-bluff'), 'a bluff reached a watcher before the options');
    }
    await send(c, 'lies:bluff', { matchId: room.id, text: 'lte-bluff-c' });
    await sleep(80);

    const g = lw.last();
    assert.equal(g.status, 'guessing', 'the round waited for the watcher');
    assert.equal(g.options.length, 4);
    const gtxt = JSON.stringify(g);
    for (const secret of ['isTruth', 'authorIds', 'authorNames', '"mine":true']) assert.ok(!gtxt.includes(secret), `${secret} reached a watcher`);
    const any = g.options[0].id;
    assert.equal((await send(w, 'lies:guess', { matchId: room.id, optionId: any })).ok, false, 'a watcher guessed');

    const truthId = S.getMatch(room.id)!.options!.find(o => o.isTruth)!.id;
    for (const s of [a, b, c]) await send(s, 'lies:guess', { matchId: room.id, optionId: truthId });
    await sleep(80);
    assert.equal(lw.last().status, 'reveal');
    assert.equal(lw.last().reveal.truth, truth, 'the watcher was not shown the reveal');
    assert.equal((await send(w, 'lies:next', { matchId: room.id })).ok, false, 'a watcher moved the game on');
    assert.equal((await send(w, 'lies:rematch', { matchId: room.id })).ok, false);
    assert.equal((await send(w, 'lies:nudge', { matchId: room.id, targetUserId: A })).ok, false, 'a watcher woke somebody');
    assert.equal((await send(w, 'lies:kick', { matchId: room.id, targetUserId: B })).ok, false, 'a watcher removed somebody');
  } finally { a.close(); b.close(); c.close(); w.close(); }
});

test('removing somebody tells their phone; waking somebody reaches theirs, once in a while', { skip }, async () => {
  const [a, b, c, w] = await Promise.all([open(A), open(B), open(C), open(W)]);
  const la = listen(a), lb = listen(b), lc = listen(c), lw = listen(w);
  try {
    const { room } = await playing(a, b, c, w);

    assert.ok((await send(b, 'lies:nudge', { matchId: room.id, targetUserId: C })).ok);
    await sleep(80);
    assert.deepEqual(lc.nudged, [{ from: 'Bob' }]);
    const again = await send(b, 'lies:nudge', { matchId: room.id, targetUserId: C });
    assert.equal(again.ok, false);
    assert.equal((again as any).error, 'cooldown');
    assert.equal(lc.nudged.length, 1, 'the cooldown let a second wake-up through');

    assert.equal((await send(b, 'lies:kick', { matchId: room.id, targetUserId: C })).ok, false, 'a guest removed somebody');
    assert.ok((await send(a, 'lies:kick', { matchId: room.id, targetUserId: W })).ok);
    await sleep(80);
    assert.deepEqual(lw.kicked, [{ by: 'host' }], 'the watcher was not told they were removed');
    assert.equal(la.last().spectators.length, 0);
    assert.equal((await send(w, 'lies:spectate', { code: room.code })).ok, false, 'a removed watcher sat down again');

    assert.ok((await send(a, 'lies:transfer_host', { matchId: room.id, targetUserId: B })).ok);
    await sleep(80);
    assert.equal(lb.last().hostId, B);
    assert.ok((await send(b, 'lies:kick', { matchId: room.id, targetUserId: C })).ok);
    await sleep(80);
    assert.deepEqual(lc.kicked, [{ by: 'host' }]);
    assert.equal((await send(c, 'lies:join', { code: room.code })).ok, false, 'a removed player sat down again');
  } finally { a.close(); b.close(); c.close(); w.close(); }
});

test('players walk out one by one: the game goes on, then ends for the watcher as dissolved', { skip }, async () => {
  const [a, b, c, w] = await Promise.all([open(A), open(B), open(C), open(W)]);
  const lb = listen(b), lw = listen(w);
  try {
    const { room } = await playing(a, b, c, w);
    assert.ok((await send(a, 'lies:start', { matchId: room.id })).ok);
    await send(b, 'lies:bluff', { matchId: room.id, text: 'lte-b' });
    await send(c, 'lies:bluff', { matchId: room.id, text: 'lte-c' });
    await sleep(60);
    assert.equal(lw.last().status, 'writing');

    // The host walks out — the last one the round was waiting for.
    assert.ok((await send(a, 'lies:leave', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(lb.last().status, 'guessing', 'the round waited for the host who left');
    assert.equal(lb.last().hostId, B, 'the table was left without a host');
    assert.equal(lw.last().status, 'guessing');
    assert.equal(lw.last().dissolved, false);
    assert.deepEqual(lw.last().departed.map((d: any) => d.userId), [A]);

    // A watcher getting up changes nothing; sitting down again works.
    assert.ok((await send(w, 'lies:leave', { matchId: room.id })).ok);
    await sleep(60);
    assert.equal(lb.last().spectators.length, 0);
    assert.equal(lb.last().status, 'guessing');
    assert.ok((await send(w, 'lies:spectate', { code: room.code })).ok);
    await sleep(60);

    // One more walks out: too few to play. The watcher is told.
    assert.ok((await send(c, 'lies:leave', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(lw.last().status, 'finished');
    assert.equal(lw.last().dissolved, true, 'the watcher was left looking at a game that cannot go on');
    assert.equal(lb.last().dissolved, true);
    assert.equal(((await send(w, 'lies:resume')) as any).data, null, 'a watcher was put back into a game that is over');
  } finally { a.close(); b.close(); c.close(); w.close(); }
});

test('a watcher\'s phone that drops is no longer watching; one table at a time', { skip }, async () => {
  const [a, b, c, w] = await Promise.all([open(A), open(B), open(C), open(W)]);
  const la = listen(a);
  try {
    const { room } = await playing(a, b, c, w);
    await sleep(60);
    assert.equal(la.last().spectators.length, 1);
    w.close();
    await sleep(150);
    assert.equal(la.last().spectators.length, 0, 'the players were not told the watcher went');
    const w2 = await open(W);
    try {
      assert.equal(((await send(w2, 'lies:resume')) as any).data, null, 'a dropped watcher was held a place');
      // Watching one table and then creating another stands them up from the first.
      assert.ok((await send(w2, 'lies:spectate', { code: room.code })).ok);
      await sleep(60);
      assert.equal(la.last().spectators.length, 1);
      const other = await send(w2, 'lies:create', { nickname: 'W' });
      assert.ok(other.ok);
      await sleep(80);
      assert.equal(la.last().spectators.length, 0, 'somebody was kept at two tables');
    } finally { w2.close(); }
  } finally { a.close(); b.close(); c.close(); w.close(); }
});
