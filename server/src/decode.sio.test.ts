/**
 * «გაშიფრე» over real sockets and a real database: the owner-only editor, the picture route, and a game in which every
 * packet a player or a watcher receives is searched for the answer and for pictures not yet open.
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/decode.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import express from 'express';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the decode socket check';
if (url) process.env.DATABASE_URL = url;

let http: HttpServer, io: Server, port: number;
let store: typeof import('./services/decodeStore.js');
let sql: typeof import('./db.js')['sql'];
const socks: ClientSocket[] = [];

before(async () => {
  if (!url) return;
  const db = await import('./db.js');
  sql = db.sql;
  await db.initializeDatabase();
  for (const [id, level] of [['dec-owner', 'owner'], ['dec-admin', 'admin'], ['dec-p1', null]] as const) {
    await sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, is_moderator, moderator_level)
      VALUES (${id}, ${id}, 'x', ${Date.now()}, ${Date.now()}, ${level ? 1 : 0}, ${level})
      ON CONFLICT (id) DO UPDATE SET moderator_level = EXCLUDED.moderator_level`;
  }
  store = await import('./services/decodeStore.js');
  const { registerDecodeHandlers } = await import('./decode.js');
  const { createDecodeRouter } = await import('./routes/decodeRoutes.js');
  const app = express();
  app.use('/api/decode', createDecodeRouter());
  http = createServer(app);
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id); registerDecodeHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  if (!url) return;
  socks.forEach(s => s.close()); io.close(); http.close();
  await sql.end({ timeout: 2 });
  setTimeout(() => process.exit(0), 50).unref();
});

const call = <T = any>(s: ClientSocket, ev: string, data: unknown = {}): Promise<T> => new Promise(r => s.emit(ev, data, r));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function phone(uid: string) {
  const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }); socks.push(s);
  const got: string[] = []; let st: any;
  s.onAny((ev, d) => { got.push(JSON.stringify([ev, d])); if (ev === 'decode:state') st = d; });
  await new Promise<void>(r => s.on('connect', () => r()));
  return { s, got, state: () => st };
}
const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 9, 9, 9, 9]).toString('base64')}`;

test('the built-in set is written once; pictures are served only by their random name', { skip }, async () => {
  const all = await store.allPuzzles();
  assert.ok(all.filter(p => p.builtin).length >= 100);
  assert.equal((await store.allPuzzles()).length, all.length);
  const token = all.find(p => p.builtin)!.pictures[0]!;
  const res = await fetch(`http://localhost:${port}/api/decode/img/${token}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'image/svg+xml');
  assert.match(res.headers.get('cache-control')!, /immutable/);
  assert.match(res.headers.get('content-security-policy')!, /sandbox/);
  for (const bad of ['1', 'b-nolan', 'f'.repeat(32), `${token.slice(0, 31)}${token.endsWith('0') ? '1' : '0'}`]) {
    assert.equal((await fetch(`http://localhost:${port}/api/decode/img/${bad}`)).status, 404, bad);
  }
});

test('what a player has seen is kept in the database, so a restart does not bring it straight back', { skip }, async () => {
  await store.markSeen(['dec-p1'], 'b-nolan');
  await store.markSeen(['dec-p1'], 'b-nolan');
  assert.ok((await store.seenBy(['dec-p1', 'nobody'])).get('b-nolan')! > 0);
  assert.equal((await store.seenBy(['nobody'])).size, 0);
});

test('the editor is the owner’s alone', { skip }, async () => {
  for (const uid of ['dec-admin', 'dec-p1', 'guest']) {
    const p = await phone(uid);
    for (const [ev, data] of [['ed_list', {}], ['ed_upload', { data: jpeg }], ['ed_save', { puzzle: {} }], ['ed_enable', { id: 'b-nolan', on: false }], ['ed_delete', { id: 'b-nolan' }]] as const) {
      const r = await call(p.s, `decode:${ev}`, data);
      assert.equal(r.ok, false, `${uid} ${ev}`);
      assert.ok(!JSON.stringify(r).includes('ნოლან'));
    }
    assert.equal((await call(p.s, 'decode:info')).data.owner, false);
  }
  const o = await phone('dec-owner');
  const pictures: string[] = [];
  for (let i = 0; i < 4; i++) pictures.push((await call(o.s, 'decode:ed_upload', { data: jpeg })).data.token);
  assert.equal((await call(o.s, 'decode:ed_upload', { data: 'data:image/jpeg;base64,PHN2Zz4=' })).ok, false);
  const puzzle = { category: 'other', question: 'what is it?', answer: 'zq owner answer', variants: ['zqo'], explanation: 'e', notes: ['a', 'b', 'c', 'd'], pictures };
  assert.equal((await call(o.s, 'decode:ed_save', { puzzle: { ...puzzle, pictures: pictures.slice(0, 3) } })).ok, false);
  const saved = await call(o.s, 'decode:ed_save', { puzzle });
  assert.ok(saved.ok, JSON.stringify(saved));
  const { id } = saved.data;
  const find = async () => (await call(o.s, 'decode:ed_list')).data.find((p: any) => p.id === id);
  assert.equal((await find()).answer, 'zq owner answer');
  assert.ok((await call(o.s, 'decode:ed_save', { puzzle: { ...puzzle, id, answer: 'zq changed' } })).ok);
  await call(o.s, 'decode:ed_enable', { id, on: false });
  assert.equal((await find()).enabled, false);
  assert.ok(!(await store.playablePuzzles()).some(p => p.id === id));
  await call(o.s, 'decode:ed_delete', { id });
  assert.equal(await find(), undefined);
});

test('a game: presenter, two players and a watcher, then everyone leaves it to the app', { skip, timeout: 60_000 }, async () => {
  const [host, a, b, w] = [await phone('dec-owner'), await phone('dec-p1'), await phone('dec-p2'), await phone('dec-w')];
  const made = await call(host.s, 'decode:create', { nickname: 'Host' });
  assert.ok(made.ok, JSON.stringify(made));
  const { id, code } = made.data;
  assert.ok((await call(a.s, 'decode:join', { code, nickname: 'A' })).ok);
  assert.ok((await call(b.s, 'decode:join', { code, nickname: 'B' })).ok);
  assert.ok((await call(w.s, 'decode:spectate', { code, nickname: 'W' })).ok);
  assert.equal((await call(a.s, 'decode:settings', { matchId: id, settings: { count: 5 } })).ok, false);
  assert.ok((await call(host.s, 'decode:settings', { matchId: id, settings: { count: 5 } })).ok);
  for (const p of [a, b]) await call(p.s, 'decode:ready', { matchId: id, ready: true });
  assert.ok((await call(host.s, 'decode:start', { matchId: id })).ok);
  for (let i = 0; i < 40 && a.state()?.phase !== 'guess'; i++) await sleep(200);
  const secret = host.state().round.secret;
  assert.equal(secret.pictures.length, 4);
  const blind = (shown: number) => {
    for (const p of [a, b, w]) {
      const all = p.got.join('\n');
      secret.pictures.forEach((t: string, i: number) => assert.equal(all.includes(t), i < shown, `picture ${i + 1}`));
      for (const word of [secret.explanation, ...secret.notes]) if (word) assert.ok(!all.includes(word));
      assert.ok(!all.includes(`"${secret.answer}"`));
    }
  };
  blind(1);
  assert.ok((await call(host.s, 'decode:open', { matchId: id, turn: 0, shown: 1 })).ok);
  assert.equal((await call(a.s, 'decode:open', { matchId: id, turn: 0, shown: 2 })).ok, false);
  await sleep(100); blind(2);
  // a dropped phone comes back: the same blindness, on a new socket
  a.s.close();
  const a2 = await phone('dec-p1');
  const resumed = await call(a2.s, 'decode:resume');
  assert.equal(resumed.data.round.secret, null);
  assert.equal(resumed.data.round.pictures.length, 2);
  assert.ok(!JSON.stringify(resumed).includes(secret.pictures[2]));
  assert.ok((await call(a2.s, 'decode:answer', { matchId: id, turn: 0, text: 'some guess' })).ok);
  await sleep(100);
  assert.equal(host.state().round.tries.length, 1);
  assert.ok(!b.got.join('').includes('some guess'), 'typed answers go to the presenter only');
  // the presenter walks out: the app checks, a new host is named and offered the choice
  await call(host.s, 'decode:leave', { matchId: id });
  await sleep(300);
  assert.equal(a2.state().standIn, true);
  assert.equal(a2.state().presenterId, null);
  const newHost = a2.state().hostId === 'dec-p1' ? a2 : b;
  assert.equal(newHost.state().round.secret, null);
  const other = newHost === a2 ? b : a2;
  const right = await call(other.s, 'decode:answer', { matchId: id, turn: 0, text: secret.answer });
  assert.equal(right.data.correct, true);
  await sleep(150);
  assert.equal(w.state().round.secret.answer, secret.answer);
  assert.equal(w.state().round.winner.points, 75);
  assert.ok((await call(newHost.s, 'decode:terminate', { matchId: id })).ok);
  await sleep(150);
  assert.equal(w.state().status, 'lobby');
});
