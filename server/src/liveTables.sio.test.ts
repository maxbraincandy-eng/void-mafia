/**
 * «აქტიური მაგიდები» on a real Socket.IO server with a real database (LIVE_TEST_DATABASE_URL): only the owner; tables of
 * several games in one list; watching unseen; closing sends everybody out.
 *   npx tsx --test src/liveTables.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const DB = process.env.LIVE_TEST_DATABASE_URL;
if (DB) process.env.DATABASE_URL = DB;
const skip = DB ? false : 'no LIVE_TEST_DATABASE_URL';

let http: HttpServer, io: Server, port: number;
let m: any;
const OWNER = 'lt-owner', ADMIN = 'lt-admin';
before(async () => {
  if (!DB) return;
  const { sql, initializeDatabase } = await import('./db.js');
  await initializeDatabase();
  const add = (id: string, level: string | null) => sql`
    INSERT INTO players (id, username, avatar, joined_at, last_seen_at, is_moderator, moderator_level, granted_mod_level)
    VALUES (${id}, ${id}, 'x', ${Date.now()}, ${Date.now()}, ${level ? 1 : 0}, ${level}, ${level})
    ON CONFLICT (id) DO UPDATE SET moderator_level = EXCLUDED.moderator_level, granted_mod_level = EXCLUDED.granted_mod_level`;
  await add(OWNER, 'owner'); await add(ADMIN, 'admin');
  m = {
    owner: await import('./ownerRooms.js'), tables: await import('./liveTables.js'), stealth: await import('./lib/stealth.js'),
    lies: await import('./lies.js'), alias: await import('./alias.js'), uno: await import('./uno.js'), joker: await import('./joker.js'),
    xm: await import('./sxvaMafia.js'), sql,
  };
  http = createServer();
  io = new Server(http);
  m.stealth.bindStealthIo(io);
  m.tables.trackTableAges(io);
  io.on('connection', socket => {
    socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id);
    m.owner.registerOwnerRooms(io, socket);
    m.tables.registerLiveTables(io, socket, { closeClassic: () => {} });
    for (const f of [m.lies.registerLiesHandlers, m.alias.registerAliasHandlers, m.uno.registerUnoHandlers, m.joker.registerJokerHandlers, m.xm.registerSxvaMafiaHandlers]) f(io, socket);
  });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(async () => {
  socks.forEach(s => s.close()); io?.close(); http?.close();
  // Other database tests share this database: the two people made here go again.
  if (m) await m.sql`DELETE FROM players WHERE id IN (${OWNER}, ${ADMIN})`;
  setTimeout(() => process.exit(0), 100).unref();
});
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const ask = <T = any>(s: ClientSocket, ev: string, data?: unknown): Promise<T> => new Promise(r => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
const phone = async (uid: string) => {
  const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }) as ClientSocket & { seen: Array<[string, any]> };
  s.seen = []; s.onAny((ev, d) => s.seen.push([ev, d]));
  socks.push(s); await new Promise<void>(r => s.on('connect', () => r())); return s;
};

const GAMES = [
  { p: 'lies', prefix: 'lies', create: { nickname: 'H' }, join: 'lies:join', watch: 'lies:spectate', out: 'lies:kicked' },
  { p: 'alias', prefix: 'alias', create: { nickname: 'H' }, join: 'alias:join', watch: 'alias:spectate', out: 'alias:kicked' },
  { p: 'uno', prefix: 'uno', create: { nickname: 'H' }, join: 'uno:join', watch: 'uno:spectate', out: null },
  { p: 'joker', prefix: 'jk', create: { name: 'H' }, join: null, watch: 'joker:join', out: null },
  { p: 'xm', prefix: 'xm', create: { nickname: 'H' }, join: 'xm:join', watch: 'xm:join', out: 'xm:state' },
];

test('only the owner lists, watches and closes; several games in one list', { skip }, async () => {
  const owner = await phone(OWNER), admin = await phone(ADMIN);
  const made = [];
  for (const g of GAMES) {
    const host = await phone(`lt-${g.p}-host`);
    const r = await ask(host, `${g.p}:create`, g.create);
    assert.equal(r.ok, true, JSON.stringify(r));
    let guest = null;
    if (g.join) {
      guest = await phone(`lt-${g.p}-guest`);
      const j = await ask(guest, g.join, { code: r.data.code, nickname: 'G', name: 'G' });
      assert.equal(j.ok, true, JSON.stringify(j));
    }
    made.push({ g, host, guest, id: r.data.id as string });
  }

  for (const [ev, data] of [['owner:tables', {}], ['owner:table_watch', { prefix: 'lies', id: made[0]!.id }], ['owner:table_close', { prefix: 'lies', id: made[0]!.id }]] as const) {
    const r = await ask(admin, ev, data);
    assert.deepEqual([r.ok, r.error], [false, 'Owner only.'], ev);
    assert.equal((await ask(made[0]!.host, ev, data)).ok, false);
  }

  const list = await ask(owner, 'owner:tables', {});
  assert.equal(list.ok, true, JSON.stringify(list));
  for (const x of made) {
    const row = list.data.tables.find((t: any) => t.prefix === x.g.prefix && t.id === x.id);
    assert.ok(row, `${x.g.p} is listed`);
    assert.equal(row.state, 'lobby', x.g.p);
    assert.equal(row.players.length, x.g.join ? 2 : 1, `${x.g.p}: ${JSON.stringify(row.players)}`);
    assert.ok(row.host, x.g.p);
    assert.ok(row.since > 0, x.g.p);
  }
  assert.equal(list.data.safe, true, 'nothing is being played');
  assert.equal(list.data.playing, 0);
  assert.equal(list.data.waiting, 9);

  // Watching: unseen, silent, not listed among the watchers.
  for (const x of made) {
    const pass = await ask(owner, 'owner:table_watch', { prefix: x.g.prefix, id: x.id });
    assert.equal(pass.ok, true, JSON.stringify(pass));
    const seen = await ask(owner, x.g.watch, { code: pass.data.code, nickname: 'Owner', name: 'Owner' });
    assert.equal(seen.ok, true, `${x.g.p}: ${JSON.stringify(seen)}`);
    assert.equal(m.stealth.isPrivateWatching(OWNER), true, x.g.p);
    const row = (await ask(owner, 'owner:tables', {})).data.tables.find((t: any) => t.id === x.id);
    assert.deepEqual(row.watchers, [], `${x.g.p}: the owner is unseen`);
    assert.equal(row.players.length, x.g.join ? 2 : 1, `${x.g.p}: and takes no seat`);
    await sleep(100);
    assert.equal(JSON.stringify(x.host.seen).includes(OWNER), false, `${x.g.p}: the table is not told`);
  }

  for (const x of made) {
    const r = await ask(owner, 'owner:table_close', { prefix: x.g.prefix, id: x.id });
    assert.equal(r.ok, true, JSON.stringify(r));
    await sleep(150);
    for (const s of [x.host, x.guest]) {
      if (!s) continue;
      assert.ok(s.seen.some(([ev, d]) => ev === 'owner:table_closed' && d.id === x.id), `${x.g.p}: told`);
      if (x.g.out) assert.ok(s.seen.some(([ev]) => ev === x.g.out), `${x.g.p}: sent out`);
    }
    assert.equal(m.tables.TABLE_ADAPTERS[x.g.prefix].get(x.id), null, `${x.g.p}: gone`);
    assert.equal(io.sockets.adapter.rooms.has(`${x.g.prefix}:${x.id}`), false);
    assert.equal((await ask(owner, 'owner:table_close', { prefix: x.g.prefix, id: x.id })).ok, false);
  }
  const empty = await ask(owner, 'owner:tables', {});
  assert.deepEqual(empty.data.tables.filter((t: any) => made.some(x => x.id === t.id)), []);
});

test('a game under way says it is not safe to release', { skip }, async () => {
  const owner = await phone(OWNER), host = await phone('lt-p-host'), guest = await phone('lt-p-guest'), third = await phone('lt-p-third');
  const r = await ask(host, 'uno:create', { nickname: 'H' });
  for (const s of [guest, third]) await ask(s, 'uno:join', { code: r.data.code, nickname: 'G' });
  const started = await ask(host, 'uno:start', { matchId: r.data.id });
  assert.equal(started.ok, true, JSON.stringify(started));
  const list = await ask(owner, 'owner:tables', {});
  assert.equal(list.data.safe, false);
  assert.equal(list.data.playing, 3);
  assert.equal((await ask(owner, 'owner:table_close', { prefix: 'uno', id: r.data.id })).ok, true);
  assert.equal((await ask(owner, 'owner:tables', {})).data.safe, true);
});
