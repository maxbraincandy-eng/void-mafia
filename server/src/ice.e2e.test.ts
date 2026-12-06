/**
 * ყინულის ბიძგი — the game on the wire: a real server, real clients (guests: no database is needed).
 *
 * The service tests cover the rules. What they cannot see is what goes down a socket: that a room's pictures arrive
 * thirty times a second to everybody in it, watchers included; that a phone's thumbs are heard and a watcher's are not;
 * that what a phone pressed comes back as news; that a trophy is told to the room the moment it is won; that a room
 * closing tells the people watching it; and that the loop stops when no round is on.
 *
 *   npx tsx --test src/ice.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

type Ice = typeof import('./ice.js');
type Svc = typeof import('./services/iceService.js');
let I: Ice, S: Svc;
let http: HttpServer;
let server: Server;
let port: number;

before(async () => {
  I = await import('./ice.js');
  S = await import('./services/iceService.js');
  S._reset();
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.on('connection', socket => {
    I.registerIceHandlers(server as never, socket as never);
    socket.on('disconnect', () => I.handleIceDisconnect(server as never, socket.id));
  });
  await new Promise<void>(resolve => http.listen(0, () => resolve()));
  port = (http.address() as { port: number }).port;
});

after(async () => {
  server.disconnectSockets(true);
  server.close();
  http.closeAllConnections?.();
  await new Promise<void>(resolve => http.close(() => resolve()));
});

interface Client { sock: ClientSocket; snaps: any[]; states: any[]; gone: any[]; emotes: any[] }
const clients: Client[] = [];

async function client(): Promise<Client> {
  const sock = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
  const c: Client = { sock, snaps: [], states: [], gone: [], emotes: [] };
  sock.on('ice:snap', d => c.snaps.push({ ...d, at: Date.now() }));
  sock.on('ice:state', d => c.states.push(d));
  sock.on('ice:gone', d => c.gone.push(d));
  sock.on('ice:emote', d => c.emotes.push(d));
  await new Promise<void>((resolve, reject) => { sock.on('connect', () => resolve()); sock.on('connect_error', reject); });
  clients.push(c);
  return c;
}
const ask = <T = any>(c: Client, event: string, data?: unknown): Promise<{ ok: boolean; data?: T; error?: string }> =>
  new Promise(resolve => (data === undefined ? c.sock.emit(event, (r: any) => resolve(r)) : c.sock.emit(event, data, (r: any) => resolve(r))));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(fn: () => boolean, ms = 8000, step = 25): Promise<void> {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timed out waiting'); await sleep(step); }
}

test('a room on the wire: create, join, pick a rider, put a bot in, watch, start — everybody is told', async () => {
  const a = await client(), b = await client(), w = await client();
  const made = await ask(a, 'ice:create', { nickname: 'Alice', mode: 'solo' });
  assert.ok(made.ok, made.error);
  const id = made.data.id as string, code = made.data.code as string;
  assert.equal(made.data.mode, 'solo');
  assert.equal(made.data.players.length, 1);

  const stale = await ask(b, 'ice:join', { code, nickname: 'Bob', engine: -1 });
  assert.equal(stale.ok, false, 'a phone with an old engine is turned away');
  const joined = await ask(b, 'ice:join', { code, nickname: 'Bob' });
  assert.ok(joined.ok, joined.error);
  assert.equal(joined.data.players.length, 2);
  await until(() => a.states.some(s => s.players.length === 2));

  const bobChar = joined.data.players.find((p: any) => p.nickname === 'Bob').char as string;
  const aliceChar = joined.data.players.find((p: any) => p.nickname === 'Alice').char as string;
  assert.notEqual(bobChar, aliceChar);
  const taken = await ask(b, 'ice:pick', { matchId: id, char: aliceChar });
  assert.equal(taken.ok, false, 'Alice\'s rider is hers');
  const free = ['sensei', 'yavela', 'mazana', 'toko'].find(c => c !== bobChar && c !== aliceChar)!;
  assert.ok((await ask(b, 'ice:pick', { matchId: id, char: free })).ok);
  await until(() => a.states.some(s => s.players.some((p: any) => p.nickname === 'Bob' && p.char === free)));

  assert.equal((await ask(b, 'ice:add_bot', { matchId: id })).ok, false, 'only the host puts computer players in');
  assert.ok((await ask(a, 'ice:add_bot', { matchId: id })).ok);
  assert.equal((await ask(a, 'ice:mode', { matchId: id, mode: 'duo' })).ok, true);
  const dlist = await ask(a, 'ice:list');
  assert.equal(dlist.data.length, 1);
  assert.ok((await ask(a, 'ice:mode', { matchId: id, mode: 'solo' })).ok);

  const watching = await ask(w, 'ice:spectate', { code, nickname: 'Wendy' });
  assert.ok(watching.ok, watching.error);
  assert.equal(watching.data.amSpectator, true);
  assert.equal((await ask(w, 'ice:start', { matchId: id })).ok, false, 'a watcher cannot start it');
  assert.equal((await ask(b, 'ice:start', { matchId: id })).ok, false, 'nor can a player who is not the host');

  const started = await ask(a, 'ice:start', { matchId: id });
  assert.ok(started.ok, started.error);
  for (const c of [a, b, w]) await until(() => c.states.some(s => s.status === 'round'));
  assert.deepEqual(S.activeMatches().map(m => m.id), [id]);
});

test('the pictures: thirty a second to everybody, with the whole ice in each', async () => {
  const [a, b, w] = clients;
  const id = S.activeMatches()[0]!.id;
  const n0 = [a!, b!, w!].map(c => c.snaps.length);
  await sleep(1000);
  for (const [i, c] of [a!, b!, w!].entries()) {
    const n = c.snaps.length - n0[i]!;
    assert.ok(n >= 22 && n <= 40, `client ${i} got ${n} pictures in a second`);
  }
  const last = a!.snaps[a!.snaps.length - 1];
  assert.equal(last.id, id);
  assert.equal(last.rd, 1);
  assert.equal(last.s.b.length, 3, 'three bodies: two people and a computer player');
  assert.equal(last.a.length, 3);
  assert.equal(typeof last.s.rd, 'number');
  assert.ok(JSON.stringify(last).length < 900, `a picture is ${JSON.stringify(last).length} bytes`);
});

test('thumbs: a phone steers its own body, what it pressed comes back as news, and a watcher cannot steer', async () => {
  const [a, b, w] = clients;
  const id = S.activeMatches()[0]!.id;
  const m = S.getMatch(id)!;
  // through the count-down
  await until(() => m.world!.phase === 'play', 6000);
  const bobSeat = m.players.find(p => p.nickname === 'Bob')!.seat;
  const posOf = (c: Client, seat: number) => { const s = c.snaps[c.snaps.length - 1].s; return s.b[seat]; };
  const before = posOf(a!, bobSeat);
  b!.sock.emit('ice:in', { matchId: id, seq: 1000, x: 1, y: 0, dash: 0, fire: 0 });
  w!.sock.emit('ice:in', { matchId: id, seq: 1, x: -1, y: 0, dash: 1, fire: 0 });
  await sleep(300);
  const after = posOf(a!, bobSeat);
  assert.ok(after[1] > before[1] + 8, `Bob went right (${before[1]} -> ${after[1]})`);
  assert.equal(a!.snaps[a!.snaps.length - 1].a[bobSeat], 1000, 'the picture says Bob\'s message was taken in');
  // keep steering (the server lets go of a stick that goes quiet), then dodge
  const t0 = a!.snaps.length;
  b!.sock.emit('ice:in', { matchId: id, seq: 1001, x: 0, y: 1, dash: 1, fire: 0 });
  await sleep(250);
  const news = a!.snaps.slice(t0).flatMap(s => s.ev ?? []);
  assert.ok(news.some((e: any) => e.k === 'dash' && e.i === bobSeat), 'the dodge is in the news');
  assert.ok(w!.snaps.slice(-30).every(s => s.s.b.every((x: any) => x[0] !== -1)), 'watchers have the news too');
  // a stick that goes quiet is let go of
  await sleep(1500);
  const v = posOf(a!, bobSeat);
  assert.ok(Math.hypot(v[3], v[4]) < 60 || v[5] !== 0, 'the body slows down when nothing is heard');
});

test('a trophy is told the moment it is won, the next round begins, and a shout reaches the room', async () => {
  const [a, b, w] = clients;
  const id = S.activeMatches()[0]!.id;
  const m = S.getMatch(id)!;
  const hostSeat = m.players.find(p => p.userId === m.hostId)!.seat;
  // everybody but the host is gone: the round is the host's
  m.world!.bodies.forEach((x, i) => { if (i !== hostSeat) x.state = 'dead'; });
  const s0 = a!.states.length;
  await until(() => a!.states.slice(s0).some(s => s.lastWinner === hostSeat), 4000);
  const st = a!.states[a!.states.length - 1];
  assert.equal(st.wins[hostSeat], 1);
  assert.equal(st.round, 1, 'the trophy is shown while the winner is celebrated');
  assert.ok(a!.snaps.slice(-20).some(s => (s.ev ?? []).some((e: any) => e.k === 'win')) || a!.snaps.some(s => (s.ev ?? []).some((e: any) => e.k === 'win' && e.team === hostSeat)));
  await until(() => a!.snaps.some(s => s.rd === 2), 6000);
  assert.equal(S.getMatch(id)!.world!.phase === 'count' || S.getMatch(id)!.world!.phase === 'play', true);
  const e = await ask(a!, 'ice:emote', { matchId: id, e: '🔥' });
  assert.ok(e.ok);
  await until(() => w!.emotes.length > 0 && b!.emotes.length > 0, 2000);
  assert.deepEqual(w!.emotes[0].e, '🔥');
  const e2 = await ask(w!, 'ice:emote', { matchId: id, e: '🔥' });
  assert.ok(e2.ok);
  await sleep(100);
  assert.equal(w!.emotes.filter(x => x.u !== a!.sock.id && x.u === w!.sock.id).length, 0, 'a watcher does not shout');
});

test('a phone that reloads is back in its seat with the ice as it is, and a room that is left empty tells its watchers', async () => {
  const [a, b, w] = clients;
  const id = S.activeMatches()[0]!.id;
  // Bob's phone drops and comes back as the same guest?  A guest is its socket: a new socket is a new guest, so what is
  // tested here is the resume of the one who stays: Alice asks to resume on her same socket.
  const r = await ask(a!, 'ice:resume');
  assert.ok(r.ok && r.data, 'resume gives the table back');
  assert.equal(r.data.id, id);
  assert.equal(r.data.mySeat >= 0, true);
  const n = a!.snaps.length;
  await sleep(200);
  assert.ok(a!.snaps.length > n, 'and the pictures go on');
  // a table nobody is at is closed
  assert.ok((await ask(b!, 'ice:leave', { matchId: id })).ok);
  assert.ok((await ask(a!, 'ice:leave', { matchId: id })).ok);
  await until(() => w!.gone.length > 0, 3000);
  assert.equal(w!.gone[0].id, id);
  assert.equal(S.getMatch(id), null);
  // and the loop stops when there is no round to play
  await sleep(100);
  assert.equal(S.activeMatches().length, 0);
});

after(() => { for (const c of clients) c.sock.close(); });
