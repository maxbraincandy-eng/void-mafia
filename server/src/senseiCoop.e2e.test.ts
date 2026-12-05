/**
 * სენსეის კუჭები, ორნი — socket-level tests, with a real server and real clients.
 *
 * The service tests cover the rules. What they cannot see is the wire: that what one phone says
 * reaches the other and nobody else, that a position is never sent back to the one who sent it, that
 * nothing is carried before the round has begun, that a message that is not what it says it is stops
 * at the server, and that a phone that dropped and came back takes up the very same seat.
 *
 *   SENSEI_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/senseiCoop.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.SENSEI_TEST_DATABASE_URL;
const skip = url ? false : 'set SENSEI_TEST_DATABASE_URL to run the სენსეი ორნი socket tests';
if (url) process.env.DATABASE_URL = url;

type Coop = typeof import('./senseiCoop.js');
type Db = typeof import('./db.js');

let C: Coop, db: Db;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'ste_alice', B = 'ste_bob', X = 'ste_carol';

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  C = await import('./senseiCoop.js');
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [X, 'Carol']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🙂', ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    C.registerSenseiCoopHandlers(server as never, socket as never);
    // What socket.ts does on every disconnect.
    socket.on('disconnect', () => C.handleSenseiCoopDisconnect(server as never, socket.id));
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

async function clean(): Promise<void> { await db.sql`DELETE FROM players WHERE id LIKE 'ste\\_%'`; }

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

/** Everything a client is told, in order. */
function listen(socket: ClientSocket) {
  const rooms: any[] = [], states: any[] = [], syncs: any[] = [], lists: any[] = [];
  socket.on('sensei:room', (p: any) => rooms.push(p));
  socket.on('sensei:peer_state', (p: any) => states.push(p));
  socket.on('sensei:peer_sync', (p: any) => syncs.push(p));
  socket.on('sensei:list_update', (p: any) => lists.push(p));
  return { rooms, states, syncs, lists, last: () => rooms[rooms.length - 1] };
}

test('two phones meet in a room, begin a level, and tell each other where they are and what they have done', { skip }, async () => {
  const [a, b, x] = await Promise.all([open(A), open(B), open(X)]);
  const la = listen(a), lb = listen(b), lx = listen(x);
  try {
    const made = await send(a, 'sensei:create', { nickname: 'whatever I say', level: 2 });
    assert.ok(made.ok);
    const room = (made as any).data;
    assert.equal(room.status, 'lobby');
    assert.equal(room.level, 2);
    assert.equal(room.players[0].nickname, 'Alice', 'a name was taken from the client instead of the profile');
    assert.equal(room.players[0].role, 'sensei');
    assert.ok(!JSON.stringify(room).includes('socketId'), 'a socket id was sent to the screens');

    const joined = await send(b, 'sensei:join', { code: room.code });
    assert.ok(joined.ok);
    await sleep(80);
    assert.equal(la.last().players.length, 2, 'the host was not told someone came in');
    assert.equal(la.last().players[1].role, 'yavela');

    // a third does not get in
    const third = await send(x, 'sensei:join', { code: room.code });
    assert.equal(third.ok, false);

    // before the round, nothing is carried
    a.emit('sensei:state', { matchId: room.id, s: [1, 2, 3, 4] });
    a.emit('sensei:sync', { matchId: room.id, sync: { taken: [1] } });
    await sleep(100);
    assert.equal(lb.states.length, 0, 'a position was carried in the lobby');
    assert.equal(lb.syncs.length, 0, 'a sync was carried in the lobby');

    // only the host begins it
    const early = await send(b, 'sensei:start', { matchId: room.id });
    assert.equal(early.ok, false, 'a guest began the level');
    const cfg = await send(a, 'sensei:config', { matchId: room.id, level: 5, swap: true });
    assert.ok(cfg.ok);
    await sleep(60);
    assert.equal(lb.last().level, 5);
    assert.deepEqual(lb.last().players.map((p: any) => p.role), ['yavela', 'sensei']);
    assert.ok((await send(a, 'sensei:start', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(la.last().status, 'playing');
    assert.equal(lb.last().round, 1);

    // where he is: to the other, and not back to himself
    a.emit('sensei:state', { matchId: room.id, s: [100.123, 200, 30, -40, 5, 0, 0, 0, 0] });
    await sleep(100);
    assert.deepEqual(lb.states.map(s => s.s), [[100.12, 200, 30, -40, 5, 0, 0, 0, 0]]);
    assert.equal(la.states.length, 0, 'a position went back to the one who sent it');
    assert.equal(lx.states.length, 0, 'a position reached somebody outside the room');

    // what is not a position stops at the server
    await sleep(40);
    a.emit('sensei:state', { matchId: room.id, s: [1, 2, 3, NaN] });
    await sleep(40);
    a.emit('sensei:state', { matchId: room.id, s: 'x' });
    await sleep(100);
    assert.equal(lb.states.length, 1);

    // somebody outside the room cannot speak into it
    x.emit('sensei:state', { matchId: room.id, s: [9, 9, 9, 9] });
    x.emit('sensei:sync', { matchId: room.id, sync: { taken: [9] } });
    await sleep(100);
    assert.equal(lb.states.length, 1);
    assert.equal(lb.syncs.length, 0);

    // what he has eaten, beaten, broken: cleaned on the way, and a flood is thinned
    a.emit('sensei:sync', { matchId: room.id, sync: { taken: [4, 5.5, 'x', 7], killed: [12], boss: 3, junk: 1 } });
    a.emit('sensei:sync', { matchId: room.id, sync: { taken: [8] } });     // too soon after the last: dropped
    await sleep(100);
    assert.deepEqual(lb.syncs.map(s => s.taken), [[4, 7]]);
    assert.deepEqual(lb.syncs[0].killed, [12]);
    assert.equal(lb.syncs[0].boss, 3);
    assert.ok(!('junk' in lb.syncs[0]));
    // the whole list, and the end of the level, always get through
    a.emit('sensei:sync', { matchId: room.id, sync: { taken: [4, 7, 8], full: true } });
    a.emit('sensei:sync', { matchId: room.id, sync: { done: { items: 31, gold: 1, secrets: 1, deaths: 2, time: 90, capKept: true, legendary: false, role: 'sensei' } } });
    await sleep(100);
    assert.equal(lb.syncs.length, 3);
    assert.equal(lb.syncs[2].done.items, 31);
  } finally { a.close(); b.close(); x.close(); }
});

test('a phone that dropped in a round takes up the same seat, and is heard again', { skip }, async () => {
  const [a, b] = await Promise.all([open(A), open(B)]);
  const la = listen(a);
  let b2: ClientSocket | null = null;
  try {
    const room = ((await send(a, 'sensei:create', { nickname: 'x' })) as any).data;
    await send(b, 'sensei:join', { code: room.code });
    assert.ok((await send(a, 'sensei:start', { matchId: room.id })).ok);
    await sleep(60);

    b.close();
    await sleep(150);
    assert.equal(la.last().players.find((p: any) => p.userId === B).connected, false, 'the host was not told the other phone went');
    assert.equal(la.last().players.length, 2, 'the seat was given up at once');

    b2 = await open(B);
    const lb2 = listen(b2);
    const back = await send(b2, 'sensei:resume');
    assert.ok(back.ok);
    assert.equal((back as any).data.id, room.id);
    await sleep(80);
    assert.equal(la.last().players.find((p: any) => p.userId === B).connected, true);

    a.emit('sensei:state', { matchId: room.id, s: [5, 6, 7, 8] });
    await sleep(100);
    assert.equal(lb2.states.length, 1, 'the phone that came back is not heard');

    // somebody who has no seat gets nothing for asking
    const stranger = await open(X);
    try { assert.equal(((await send(stranger, 'sensei:resume')) as any).data, null); } finally { stranger.close(); }
  } finally { a.close(); b.close(); b2?.close(); }
});

test('the host going leaves the other as host; going in the lobby is going', { skip }, async () => {
  const [a, b] = await Promise.all([open(A), open(B)]);
  const lb = listen(b);
  try {
    const room = ((await send(a, 'sensei:create', { nickname: 'x' })) as any).data;
    await send(b, 'sensei:join', { code: room.code });
    await sleep(60);
    const list = await send(b, 'sensei:list');
    assert.deepEqual((list as any).data, [], 'a full room is offered at the door');
    a.close();
    await sleep(150);
    assert.equal(lb.last().players.length, 1);
    assert.equal(lb.last().hostId, B);
    assert.equal(lb.last().players[0].role, 'sensei');
    const open2 = await send(b, 'sensei:list');
    assert.equal((open2 as any).data.length, 1, 'a room with a free place was not offered');
  } finally { a.close(); b.close(); }
});
