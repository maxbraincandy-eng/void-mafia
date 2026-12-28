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
import { setPrivateRoomsAllowed } from './services/tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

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

test('closed rooms are the owner\'s alone: nothing is shown to other staff and every action is refused', { skip }, async () => {
  const rooms = await import('./services/roomService.js');
  const xm = await import('./services/sxvaMafiaService.js');
  const { E_PRIVATE_ROOM } = await import('./ownerRooms.js');
  const owner = await phone(OWNER), admin = await phone(ADMIN), player = await phone(PLAYER), host = await phone(NOBODY), watcher = await phone(FRESH);

  const flagged = rooms.createRoom('s1', 'Host', PLAYER, { isPrivate: true });
  const locked = rooms.createRoom('s2', 'Host2', id('p2'), { password: 'sesame' });
  const open = rooms.createRoom('s3', 'Host3', id('p3'), { isPrivate: false });
  const hosted = xm.createMatch(id('p4'), 's4', 'Teller', {});
  hosted.isPrivate = true;
  hosted.seats.push({ userId: id('p5'), nickname: 'Seated', seat: 1, alive: true, connected: true, left: false } as any);
  // A moderator below the owner who is a member sees anonymous people as any member does.
  const anon = [...flagged.players.values()][0]!;
  anon.anonAlias = 'ჩრდილი';
  const member = rooms.addPlayer(flagged, 's5', 'Adm', ADMIN);
  member.isModerator = true; member.moderatorLevel = 'admin';
  flagged.phase = 'day';
  assert.equal(rooms.toPublicRoom(flagged, member.id).players.find(p => p.id === anon.id)!.name, 'ჩრდილი');
  rooms.removePlayer(flagged, member.id);
  flagged.phase = 'lobby';

  const table = await ask(host, 'alias:create', { nickname: 'Secret', isPrivate: true });
  assert.equal(table.ok, true, JSON.stringify(table));
  // only a watchers' room left behind a private table still counts as private
  io.sockets.sockets.get(watcher.id!)!.join(`alias:${table.data.id}:w`);

  const closed = [flagged.id, flagged.code, locked.id, locked.code, hosted.id, hosted.code, table.data.id, table.data.code];
  for (const ev of ['mod:get_rooms', 'mod:get_active_rooms', 'mod:get_rooms_live', 'modq:tables']) {
    const a = await ask(admin, ev), o = await ask(owner, ev);
    assert.equal(a.ok && o.ok, true, ev);
    for (const secret of closed) assert.ok(!JSON.stringify(a.data).includes(secret), `${ev}: ${secret} is hidden from an admin`);
    assert.ok(JSON.stringify(o.data).includes(flagged.id) && JSON.stringify(o.data).includes(locked.id), `${ev}: the owner sees both`);
  }
  const ownBoard = JSON.stringify((await ask(owner, 'modq:tables')).data);
  assert.ok(ownBoard.includes(hosted.id) && ownBoard.includes(table.data.id), 'owner: hosted and other tables too');
  assert.ok(JSON.stringify((await ask(admin, 'mod:get_rooms')).data).includes(open.id), 'public rooms stay');
  const card = (await ask(admin, 'modq:card', { targetId: PLAYER })).data;
  assert.ok(!JSON.stringify(card).includes(flagged.code));

  const refused = async (s: ClientSocket, ev: string, data: unknown) => {
    const r = await ask(s, ev, data);
    assert.deepEqual([r.ok, r.error], [false, E_PRIVATE_ROOM], ev);
  };
  for (const room of [flagged, locked]) {
    room.phase = 'day';
    for (const [ev, data] of [
      ['mod:terminate_game', {}], ['mod:close_room', {}], ['mod:pause_timer', {}], ['mod:resume_timer', {}],
      ['mod:force_phase', { phase: 'night' }], ['mod:system_message', { message: 'hi' }], ['mod:voice_mute_room', {}],
      ['mod:kick_from_room', { targetProfileId: PLAYER }],
    ] as const) await refused(admin, ev, { roomId: room.id, reason: 'x', ...data });
    room.phase = 'lobby';
  }
  await refused(admin, 'mod:close_room', { roomId: hosted.id, reason: 'x' });
  await refused(admin, 'mod:kick_player', { targetProfileId: PLAYER, reason: 'x' });
  await refused(admin, 'modq:act', { action: 'kick', targetId: PLAYER });
  for (const ev of ['mod:voice_clear_forced_mute', 'mod:voice_force_reconnect']) {
    await refused(admin, ev, { targetProfileId: PLAYER });
    await refused(admin, ev, { targetProfileId: NOBODY });
  }

  // A report from a closed room, and the owner's own actions there, show staff nothing of it.
  const report = await m.mod.createReport(PLAYER, PLAYER, NOBODY, NOBODY, locked.id, 'spam', 'details',
    [{ at: 1, name: 'a', text: `${run}-secret-line`, isTarget: false }]);
  assert.equal((await ask(owner, 'mod:system_message', { roomId: locked.id, message: `${run}-owner-note` })).ok, true);
  assert.equal((await ask(owner, 'mod:close_room', { roomId: locked.id, reason: `${run}-closing` })).ok, true);
  assert.equal((await ask(owner, 'mod:close_room', { roomId: hosted.id, reason: `${run}-closing` })).ok, true);
  for (const ev of ['mod:get_reports', 'mod:get_logs', 'modq:overview']) {
    const a = JSON.stringify((await ask(admin, ev)).data), o = JSON.stringify((await ask(owner, ev)).data);
    for (const secret of [locked.id, locked.code, hosted.code, `${run}-secret-line`, `${run}-owner-note`, `${run}-closing`]) {
      assert.ok(!a.includes(secret), `${ev}: ${secret} hidden`);
    }
    if (ev === 'mod:get_reports') assert.ok(o.includes(`${run}-secret-line`), 'the owner reads the evidence');
    if (ev === 'mod:get_logs') assert.ok(o.includes(`${run}-closing`) && o.includes(`${run}-owner-note`), 'the owner reads the log');
  }
  await m.sql`DELETE FROM reports WHERE id = ${report.id}`;
  rooms.deleteRoom(flagged.id);
  rooms.deleteRoom(open.id);
});
