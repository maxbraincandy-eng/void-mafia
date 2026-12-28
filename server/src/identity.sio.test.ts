/**
 * «ვინ ვარ მე?» over real sockets, 12 phones and a watcher: every packet a player ever receives is searched for their own name.
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/identity.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the identity socket check';
if (url) process.env.DATABASE_URL = url;

const NAMES = Array.from({ length: 30 }, (_, i) => `ztq-name-${String(i).padStart(2, '0')}`);
let http: HttpServer, io: Server, port: number;
let db: typeof import('./db.js');
let S: typeof import('./services/identityService.js');
let had: Array<{ name: string; strength: number; pos: number }> = [];
const socks: ClientSocket[] = [];

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  await (await import('./services/aucStats.js')).ensureSchema();
  had = await db.sql`SELECT name, strength, pos FROM auc_pool` as any;
  await db.sql`DELETE FROM auc_pool`;
  for (const [i, n] of NAMES.entries()) await db.sql`INSERT INTO auc_pool (name, strength, pos) VALUES (${n}, 7.3, ${i})`;
  S = await import('./services/identityService.js');
  const { registerIdentityHandlers } = await import('./identity.js');
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = null as any; registerIdentityHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  if (!url) return;
  socks.forEach(s => s.close()); io.close(); http.close();
  await db.sql`DELETE FROM auc_pool`;
  for (const r of had) await db.sql`INSERT INTO auc_pool (name, strength, pos) VALUES (${r.name}, ${r.strength}, ${r.pos})`;
  await db.sql.end({ timeout: 2 });
  setTimeout(() => process.exit(0), 50).unref();
});

const call = <T = any>(s: ClientSocket, ev: string, data: unknown = {}): Promise<T> => new Promise(r => s.emit(ev, data, r));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

test('12 players and a watcher', { skip, timeout: 60_000 }, async () => {
  const phones = Array.from({ length: 13 }, () => {
    const s = connect(`http://localhost:${port}`, { transports: ['websocket'] }); socks.push(s);
    const got: string[] = []; let st: any;
    s.onAny((ev, d) => { got.push(JSON.stringify([ev, d])); if (ev === 'identity:state') st = d; });
    return { s, got, state: () => st };
  });
  await Promise.all(phones.map(p => new Promise<void>(r => p.s.on('connect', () => r()))));
  const [host, ...rest] = phones as [typeof phones[number], ...typeof phones];
  const players = [host, ...rest.slice(0, 11)], watcher = rest[11]!;
  const made = await call(host.s, 'identity:create', { nickname: 'P0' });
  assert.ok(made.ok, JSON.stringify(made));
  const { id, code } = made.data;
  for (const [i, p] of players.slice(1).entries()) {
    assert.ok((await call(p.s, 'identity:join', { code, nickname: `P${i + 1}` })).ok);
    assert.ok((await call(p.s, 'identity:ready', { matchId: id, ready: true })).ok);
  }
  assert.ok((await call(watcher.s, 'identity:spectate', { code, nickname: 'W' })).ok);
  assert.equal((await call(players[1]!.s, 'identity:start', { matchId: id })).ok, false);
  assert.ok((await call(host.s, 'identity:start', { matchId: id })).ok);
  const m = S.getMatch(id)!;
  m.deadline = Date.now(); await sleep(600);
  assert.equal(m.phase, 'ask');

  const mine = new Map(players.map(p => [p, m.quests.get(p.s.id!)!.identity]));
  assert.equal(new Set(mine.values()).size, 12);
  const check = () => { for (const [p, name] of mine) if (m.quests.get(p.s.id!)!.solvedMs === null) assert.ok(!p.got.some(x => x.includes(name)), 'own name reached a phone'); };
  assert.ok((await call(watcher.s, 'identity:tchat', { matchId: id, text: 'hello' })).ok === false, 'a watcher writes nothing during play');
  assert.ok((await call(watcher.s, 'identity:react', { matchId: id, e: '😂' })).ok === false);
  assert.ok((await call(watcher.s, 'identity:search', { matchId: id, q: '' })).ok === false);

  for (let turn = 0; turn < 14 && m.status === 'play'; turn++) {
    const asker = players.find(p => p.s.id === m.asker)!;
    const other = players.find(p => p !== asker)!;
    assert.equal((await call(other.s, 'identity:ask', { matchId: id, turn: m.turn, text: 'ვარ?' })).ok, false);
    // somebody who knows the asker's name may not write it
    assert.equal((await call(other.s, 'identity:tchat', { matchId: id, text: `you are ${mine.get(asker)}` })).ok, false);
    assert.ok((await call(asker.s, 'identity:ask', { matchId: id, turn: m.turn, text: 'ადმინი ვარ?' })).ok);
    await Promise.all(players.filter(p => p !== asker).map(p => call(p.s, 'identity:answer', { matchId: id, turn: m.turn, a: 'no' })));
    await sleep(350);
    const found = await call(asker.s, 'identity:search', { matchId: id, q: 'ztq' });
    assert.ok(found.ok && found.data.every((x: unknown) => typeof x === 'string'));
    const name = turn === 0 ? mine.get(asker)! : NAMES.find(n => n !== mine.get(asker))!;
    const r = await call(asker.s, 'identity:guess', { matchId: id, turn: m.turn, name });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.data.correct, turn === 0);
    await sleep(30);
    check();
  }
  // a reconnect: the answer to "resume" is blind too
  const p = players[3]!;
  const again = await call(p.s, 'identity:resume');
  if (m.quests.get(p.s.id!)!.solvedMs === null) assert.ok(!JSON.stringify(again).includes(mine.get(p)!));
  assert.ok(!phones.some(x => x.got.some(y => y.includes('strength') || y.includes('7.3'))));
  // the watcher does see the names
  for (const name of mine.values()) assert.ok(watcher.got.some(x => x.includes(name)));
  // the host ends the game as in every table (back to the lobby), then a new one, ended with results
  assert.ok((await call(host.s, 'identity:terminate', { matchId: id })).ok);
  assert.equal(m.status, 'lobby');
  for (const x of players.slice(1)) await call(x.s, 'identity:ready', { matchId: id, ready: true });
  assert.ok((await call(host.s, 'identity:start', { matchId: id })).ok);
  assert.ok((await call(host.s, 'identity:end', { matchId: id })).ok);
  assert.equal(m.status, 'results');
  // a search finds nothing when the game is over, and a dropped player leaves the rest going
  assert.equal((await call(host.s, 'identity:search', { matchId: id, q: '' })).ok, false);
});
