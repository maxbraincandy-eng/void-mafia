/**
 * The admin tools over the real socket handlers with a real database (LIVE_TEST_DATABASE_URL): what the activity feed
 * may show, the stealth of a hidden owner in staff lists, the live board and player card, and who is refused.
 *   npx tsx --test src/modConsole.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const DB = process.env.LIVE_TEST_DATABASE_URL;
if (DB) process.env.DATABASE_URL = DB;
const skip = DB ? false : 'no LIVE_TEST_DATABASE_URL';

const run = Date.now().toString(36);
const id = (n: string) => `mc${run}-${n}`;
const OWNER = id('owner'), ADMIN = id('admin'), SENIOR = id('senior'), MOD = id('mod'), PLAYER = id('player'), NOBODY = id('nobody'), FRESH = id('fresh');

let http: HttpServer, io: Server, port: number, m: any;
const socks: ClientSocket[] = [];

before(async () => {
  if (!DB) return;
  const { sql, initializeDatabase } = await import('./db.js');
  await initializeDatabase();
  // An explicit public_id far from the sequence: a row left without one would be numbered by another file's start-up.
  let publicId = 1_500_000_000 + Math.floor(Math.random() * 400_000_000);
  const add = (pid: string, level: string | null) => sql`
    INSERT INTO players (id, username, avatar, joined_at, last_seen_at, is_moderator, moderator_level, public_id)
    VALUES (${pid}, ${pid}, 'x', ${Date.now()}, ${Date.now()}, ${level ? 1 : 0}, ${level}, ${publicId++})`;
  for (const [p, l] of [[OWNER, 'owner'], [ADMIN, 'admin'], [SENIOR, 'senior_moderator'], [MOD, 'moderator'], [PLAYER, null], [NOBODY, null], [FRESH, null]] as const) await add(p, l);
  const socket = await import('./socket.js');
  socket.setDbReady(true);
  m = { sql, stealth: await import('./lib/stealth.js'), friends: await import('./services/friendService.js'), mod: await import('./services/moderationService.js') };
  http = createServer();
  io = new Server(http);
  m.stealth.bindStealthIo(io);
  socket.attachSocketHandlers(io as any);
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  socks.forEach(s => s.close()); io?.close(); http?.close();
  // The other files share this database: no extra staff accounts or log rows are left behind.
  if (m) for (const t of [['mod_logs', 'moderator_id'], ['mutes', 'player_id'], ['players', 'id']] as const) {
    await m.sql`DELETE FROM ${m.sql(t[0])} WHERE ${m.sql(t[1])} LIKE ${`mc${run}-%`}`.catch(() => {});
  }
  setTimeout(() => process.exit(0), 100).unref();
});

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
/** One request. The pause keeps the per-second rate limits out of the way. */
const ask = async <T = any>(s: ClientSocket, ev: string, data?: unknown): Promise<T> => {
  await sleep(120);
  return new Promise(r => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
};
/** A signed-in phone: the session is set on the server side, as player:auth would. */
async function phone(uid: string) {
  const s = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
  socks.push(s);
  await new Promise<void>(r => s.on('connect', () => r()));
  await sleep(50);
  io.sockets.sockets.get(s.id!)!.data.profileId = uid;
  m.friends.markOnline(uid);
  return s;
}
const insertLog = (action: string, by: string, target: string, reason: string) =>
  m.mod.addModLog(action, by, by, target, target, null, reason);

test('stealth switches are not recorded', { skip }, async () => {
  const owner = await phone(OWNER);
  const count = async () => Number((await m.sql`SELECT COUNT(*) AS n FROM mod_logs WHERE moderator_id = ${OWNER}`)[0].n);
  const n = await count();
  for (const ev of ['mod:set_invisible', 'mod:set_ghost', 'mod:set_offline']) {
    for (const enabled of [true, false]) assert.equal((await ask(owner, ev, { enabled })).ok, true, ev);
  }
  m.stealth.setInvisible(OWNER, false);
  assert.equal(await count(), n);
});

test('the feed hides old switch rows from everybody and private-room visits from all but the owner', { skip }, async () => {
  await insertLog('broadcast', OWNER, 'system', 'Invisible Mode: ON');
  await insertLog('broadcast', OWNER, 'system', 'Ghost Mode: OFF');
  await insertLog('broadcast', OWNER, 'system', 'Offline status: ON');
  await insertLog('broadcast', OWNER, `${run}-room`, 'Entered a private room to watch (uno)');
  await insertLog('warn', MOD, PLAYER, '[other] real action');
  const owner = await phone(OWNER), admin = await phone(ADMIN), mod = await phone(MOD);
  const toggles = /^(Invisible Mode|Ghost Mode|Offline status):/;
  for (const [s, seesVisit] of [[owner, true], [admin, false]] as const) {
    for (const ev of ['mod:get_logs', 'modq:overview']) {
      const r = await ask(s, ev);
      assert.equal(r.ok, true, ev);
      const rows: any[] = ev === 'mod:get_logs' ? r.data : r.data.recent;
      assert.ok(!rows.some(l => toggles.test(l.reason)), `${ev}: no switch rows`);
      assert.equal(rows.some(l => l.reason.startsWith('Entered a private room')), seesVisit, `${ev}: private visit`);
      assert.ok(rows.some(l => l.reason === '[other] real action'), `${ev}: real actions stay`);
    }
  }
  assert.equal((await ask(mod, 'mod:get_logs')).ok, false, 'the full log stays admin+');
});

test('a hidden owner is in no staff list, count or table', { skip }, async () => {
  const owner = await phone(OWNER), admin = await phone(ADMIN);
  io.sockets.sockets.get(owner.id!)!.join(`uno:${run}`);
  io.sockets.sockets.get(admin.id!)!.join(`uno:${run}`);
  const seen = async (s: ClientSocket) => {
    const board = (await ask(s, 'modq:tables')).data;
    const table = board.tables.find((t: any) => t.key === `uno:${run}`);
    const list = (await ask(s, 'mod:get_players')).data.find((p: any) => p.id === OWNER);
    const found = (await ask(s, 'modq:search', { q: OWNER })).data.people.find((p: any) => p.id === OWNER);
    const card = (await ask(s, 'modq:card', { targetId: OWNER })).data;
    const stats = (await ask(s, 'mod:get_dashboard')).data;
    return {
      online: board.online.some((p: any) => p.id === OWNER), atTable: table.people.some((p: any) => p.profileId === OWNER),
      list: list.isOnline, search: found.online, card: card.online || !!card.where, count: stats.onlinePlayers,
    };
  };
  const before = await seen(admin);
  assert.deepEqual([before.online, before.atTable, before.list, before.search, before.card], [true, true, true, true, true]);
  m.stealth.setInvisible(OWNER, true);
  const hidden = await seen(admin);
  assert.deepEqual([hidden.online, hidden.atTable, hidden.list, hidden.search, hidden.card], [false, false, false, false, false]);
  assert.equal(hidden.count, before.count - 1);
  const self = await seen(owner);
  assert.deepEqual([self.online, self.atTable], [true, true], 'the owner still sees himself');
  m.stealth.setInvisible(OWNER, false);
});

test('live board and player card: staff only, history only with view_logs', { skip }, async () => {
  const nobody = await phone(NOBODY), mod = await phone(MOD), admin = await phone(ADMIN), player = await phone(PLAYER);
  io.sockets.sockets.get(player.id!)!.join(`jk:${run}`);
  for (const ev of ['modq:tables', 'modq:card']) {
    const r = await ask(nobody, ev, { targetId: PLAYER });
    assert.equal(r.ok, false, `${ev} refused to a player`);
  }
  const board = (await ask(mod, 'modq:tables', {})).data;
  const t = board.tables.find((x: any) => x.key === `jk:${run}`);
  assert.equal(t.title, 'ჯოკერი');
  assert.deepEqual(t.people.map((p: any) => p.name), [PLAYER]);
  assert.equal(board.online.find((p: any) => p.id === PLAYER).where, 'ჯოკერი');
  const low = (await ask(mod, 'modq:card', { targetId: PLAYER })).data;
  assert.equal(low.history, null);
  assert.equal(low.where, 'ჯოკერი');
  const high = (await ask(admin, 'modq:card', { targetId: PLAYER })).data;
  assert.ok(high.history.some((h: any) => h.reason === '[other] real action'));
});

test('nobody acts on an equal or higher level; bans follow the level', { skip }, async () => {
  const mod = await phone(MOD), senior = await phone(SENIOR), admin = await phone(ADMIN);
  for (const [s, ev, data] of [
    [mod, 'mod:mute', { targetProfileId: ADMIN, reason: 'x', duration: 60 }],
    [senior, 'mod:freeze_account', { targetProfileId: ADMIN, reason: 'x' }],
    [senior, 'mod:rename_player', { targetProfileId: OWNER, newName: id('renamed'), reason: 'x' }],
    [mod, 'modq:act', { action: 'ban', targetId: PLAYER, minutes: 60 }],
    [senior, 'modq:act', { action: 'ban', targetId: PLAYER, minutes: 1441 }],
    [admin, 'modq:act', { action: 'warn', targetId: OWNER }],
  ] as const) assert.equal((await ask(s, ev, data)).ok, false, `${ev} ${JSON.stringify(data)}`);
  assert.equal((await ask(mod, 'modq:act', { action: 'mute', targetId: PLAYER, minutes: 10, reason: 'ok' })).ok, true);
  assert.equal((await ask(mod, 'modq:act', { action: 'unmute', targetId: PLAYER })).ok, true);
});

test('a role change is logged; only the owner can make one', { skip }, async () => {
  const owner = await phone(OWNER), admin = await phone(ADMIN);
  assert.equal((await ask(admin, 'mod:set_mod_level', { targetProfileId: FRESH, level: 'moderator' })).ok, false);
  assert.equal((await ask(owner, 'mod:set_mod_level', { targetProfileId: FRESH, level: 'moderator' })).ok, true);
  const logs = (await ask(admin, 'mod:get_logs')).data;
  assert.ok(logs.some((l: any) => l.actionType === 'role_change' && l.targetPlayerId === FRESH && l.reason === 'none -> moderator'));
  assert.equal((await ask(owner, 'mod:set_mod_level', { targetProfileId: FRESH, level: null })).ok, true);
});
