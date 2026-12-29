/**
 * «ბეჭედი» over real sockets, secret mode: the question never reaches a phone that may not have it — a watcher and a
 * reconnecting player included.
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/ring.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the ring socket check';
if (url) process.env.DATABASE_URL = url;

let http: HttpServer, io: Server, port: number;
let S: typeof import('./services/ringService.js');
const socks: ClientSocket[] = [];

before(async () => {
  if (!url) return;
  S = await import('./services/ringService.js');
  const { registerRingHandlers, handleRingDisconnect } = await import('./ring.js');
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => {
    socket.data.profileId = socket.handshake.auth.pid;
    registerRingHandlers(io as any, socket as any);
    socket.on('disconnect', () => handleRingDisconnect(io as any, socket.id));
  });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  if (!url) return;
  socks.forEach(s => s.close()); io.close(); http.close();
  const db = await import('./db.js');
  await db.sql.end({ timeout: 2 });
  setTimeout(() => process.exit(0), 50).unref();
});

const call = <T = any>(s: ClientSocket, ev: string, data: unknown = {}): Promise<T> => new Promise(r => s.emit(ev, data, r));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function phone(pid: string) {
  const s = connect(`http://localhost:${port}`, { transports: ['websocket'], auth: { pid } }); socks.push(s);
  const got: string[] = []; const p = { pid, s, got, state: undefined as any };
  s.onAny((ev, d) => { got.push(JSON.stringify([ev, d])); if (ev === 'ring:state') p.state = d; });
  await new Promise<void>(r => s.on('connect', () => r()));
  return p;
}

test('the secret question, a watcher, a reconnect and a leaver', { skip, timeout: 40_000 }, async () => {
  const players = await Promise.all(['a', 'b', 'c', 'd'].map(x => phone(`ring-${x}`)));
  const [host] = players as [Awaited<ReturnType<typeof phone>>];
  const made = await call(host.s, 'ring:create', { nickname: 'A' });
  assert.ok(made.ok, JSON.stringify(made));
  const { id, code } = made.data;
  for (const p of players.slice(1)) {
    assert.ok((await call(p.s, 'ring:join', { code, nickname: p.pid })).ok);
    assert.ok((await call(p.s, 'ring:ready', { matchId: id, ready: true })).ok);
  }
  assert.ok((await call(host.s, 'ring:settings', { matchId: id, settings: { mode: 'secret' } })).ok);
  const watcher = await phone('ring-w');
  assert.ok((await call(watcher.s, 'ring:spectate', { code, nickname: 'W' })).ok);
  assert.ok((await call(host.s, 'ring:start', { matchId: id })).ok);
  await sleep(S.INTRO_MS + 700);

  const m = S.getMatch(id)!;
  assert.equal(m.phase, 'hold');
  const holder = players.find(p => p.pid === m.holder)!;
  const q = m.question!.q;
  const others = [...players.filter(p => p !== holder), watcher];
  assert.ok(holder.got.join('').includes(q));
  for (const p of others) assert.ok(!p.got.join('').includes(q), p.pid);

  // a reconnect in the middle of the turn
  const lost = others[0]!;
  lost.s.close();
  await sleep(150);
  const back = await phone(lost.pid);
  const resumed = await call(back.s, 'ring:resume');
  assert.ok(resumed.ok && resumed.data);
  await sleep(150);
  assert.ok(!(back.got.join('') + JSON.stringify(resumed)).includes(q), 'resume says nothing of it');

  const to = holder.state.me.targets[0];
  assert.equal((await call(holder.s, 'ring:give', { matchId: id, turn: m.turn, to: holder.pid })).ok, false);
  assert.ok((await call(holder.s, 'ring:give', { matchId: id, turn: m.turn, to })).ok);
  await sleep(150);
  for (const p of [...others.slice(1), back]) {
    assert.equal(p.state.pass.q, null, p.pid);
    assert.equal(p.state.pass.correct, null, p.pid);
    assert.equal(p.state.pass.options.length, 3, p.pid);
  }
  const guessers = [...players.filter(p => p !== holder && p !== lost), back];
  for (const p of guessers) assert.ok((await call(p.s, 'ring:guess', { matchId: id, turn: m.turn, index: 0 })).ok);
  await sleep(150);
  assert.equal(watcher.state.phase, 'defend');
  assert.equal(watcher.state.pass.q, q);

  // the receiver walks out: the ring moves on by itself
  const all = [...players.filter(p => p !== lost), back];
  const receiver = all.find(p => p.pid === to)!;
  assert.ok((await call(receiver.s, 'ring:leave', { matchId: id })).ok);
  await sleep(600);
  assert.equal(m.phase, 'hold');
  assert.notEqual(m.holder, to);
});
