/**
 * The room control screen, freeze, penalty steps, undo, the acknowledged warning, and coming back after a kick.
 *   npx tsx --test src/modRoom.sio.test.ts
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
const id = (n: string) => `mr${run}-${n}`;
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
  if (m) for (const t of [['mod_logs', 'moderator_id'], ['mutes', 'player_id'], ['warnings', 'player_id'], ['players', 'id']] as const) {
    await m.sql`DELETE FROM ${m.sql(t[0])} WHERE ${m.sql(t[1])} LIKE ${`mr${run}-%`}`.catch(() => {});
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
const roomView = async (s: ClientSocket, key: string) => ask(s, 'modq:room', { key });
/** A ტყუილების ოსტატი table with a host and one guest. */
async function table(isPrivate = false) {
  const host = await phone(PLAYER), guest = await phone(NOBODY);
  const made = await ask(host, 'lies:create', { nickname: 'H', isPrivate });
  assert.equal(made.ok, true, made.error);
  const { id: matchId, code } = made.data;
  assert.equal((await ask(guest, 'lies:join', { code, nickname: 'G' })).ok, true);
  return { host, guest, matchId, code, key: `lies:${matchId}` };
}
const leaveAll = () => { for (const s of socks.splice(0)) s.close(); return sleep(150); };

test('only staff open a room; a closed one only the owner; nobody acts upward', { skip }, async () => {
  const t = await table(true);
  const mod = await phone(MOD), owner = await phone(OWNER), stranger = await phone(FRESH);
  assert.equal((await roomView(stranger, t.key)).ok, false, 'a player');
  assert.equal((await roomView(mod, t.key)).ok, false, 'a closed room, to a moderator');
  assert.equal((await ask(mod, 'modq:freeze', { key: t.key, chat: true })).ok, false);
  assert.equal((await ask(mod, 'modq:room_chat', { key: t.key })).ok, false);
  const v = await roomView(owner, t.key);
  assert.equal(v.ok, true, v.error);
  assert.equal(v.data.people.length, 2);
  await leaveAll();
  const u = await table();
  const low = await phone(MOD), admin = await phone(ADMIN);
  io.sockets.sockets.get(admin.id!)!.join(`lies:${u.matchId}`);
  assert.equal((await ask(low, 'modq:room_act', { key: u.key, action: 'mute_chat', targetId: ADMIN })).ok, false);
  assert.equal((await ask(low, 'modq:room_act', { key: u.key, action: 'kick', targetId: ADMIN })).ok, false);
  await leaveAll();
});

test('freeze, slow mode and a one-person mute are held by the server, told to the players and lifted again', { skip }, async () => {
  const t = await table();
  const mod = await phone(MOD);
  const states: any[] = [];
  t.guest.on('modroom:state', s => states.push(s));
  const say = (s: ClientSocket, text: string) => ask(s, 'lies:tchat', { matchId: t.matchId, text });
  assert.equal((await say(t.guest, 'one')).ok, true);
  assert.equal((await ask(mod, 'modq:freeze', { key: t.key, chat: true, voice: true })).ok, true);
  await sleep(200);
  assert.deepEqual(states.at(-1), { chat: true, voice: true, slow: 0 });
  assert.match((await say(t.guest, 'two')).error, /გაყინულია/);
  assert.equal((await ask(mod, 'modq:freeze', { key: t.key, chat: false, voice: false })).ok, true);
  await sleep(1300);
  assert.equal((await say(t.guest, 'three')).ok, true);
  assert.equal((await ask(mod, 'modq:freeze', { key: t.key, slow: 30 })).ok, true);
  await sleep(1300);
  assert.equal((await say(t.guest, 'four')).ok, true);
  await sleep(1300);
  assert.match((await say(t.guest, 'five')).error, /ნელი რეჟიმი/);
  assert.equal((await ask(mod, 'modq:freeze', { key: t.key, slow: 0 })).ok, true);
  assert.equal((await ask(mod, 'modq:room_act', { key: t.key, action: 'mute_chat', targetId: NOBODY })).ok, true);
  assert.match((await say(t.guest, 'six')).error, /გათიშული/);
  assert.equal((await say(t.host, 'host still writes')).ok, true);
  const chat = await ask(mod, 'modq:room_chat', { key: t.key });
  assert.ok(chat.data.lines.some((l: any) => l.text === 'three'), 'the chat can be read without entering');
  const [seen] = await m.sql`SELECT COUNT(*) AS n FROM mod_logs WHERE moderator_id = ${MOD} AND action_type = 'room_chat_view'`;
  assert.equal(Number(seen.n), 1, 'reading it is logged');
  // the lock goes with the room
  const locks = await import('./services/roomLocks.js');
  await ask(mod, 'modq:freeze', { key: t.key, chat: true });
  await ask(t.guest, 'lies:leave', { matchId: t.matchId });
  await ask(t.host, 'lies:leave', { matchId: t.matchId });
  await sleep(2500);
  assert.equal(locks.peekLock(t.matchId), undefined);
  await leaveAll();
});

test('to the watchers, kicked from the panel, and back in again', { skip }, async () => {
  const t = await table();
  const mod = await phone(MOD);
  const moved = await ask(mod, 'modq:room_act', { key: t.key, action: 'spectate', targetId: NOBODY });
  assert.equal(moved.ok, true, moved.error);
  assert.equal(moved.data.people.find((p: any) => p.profileId === NOBODY).watching, true);
  let told = 0; t.guest.on('lies:kicked', () => told++);
  assert.equal((await ask(mod, 'modq:room_act', { key: t.key, action: 'kick', targetId: NOBODY })).ok, true);
  await sleep(100);
  assert.equal(told, 1);
  assert.equal((await ask(t.guest, 'lies:join', { code: t.code, nickname: 'G' })).ok, true, 'back by code');
  assert.equal((await ask(t.host, 'lies:kick', { matchId: t.matchId, targetUserId: NOBODY })).ok, true);
  assert.equal((await ask(t.guest, 'lies:join', { code: t.code, nickname: 'G' })).ok, true, 'back after the host removed them');
  await leaveAll();
});

test('kicked from a classic lobby and a ღამის მაფია table: both can be joined again', { skip }, async () => {
  for (const [create, join, kick] of [['mfn:create', 'mfn:join', 'mfn:kick'], ['alias:create', 'alias:join', 'alias:kick'], ['auc:create', 'auc:join', 'auc:kick']] as const) {
    const host = await phone(PLAYER), guest = await phone(NOBODY);
    const made = await ask(host, create, { nickname: 'H' });
    assert.equal(made.ok, true, `${create}: ${made.error}`);
    const { id: matchId, code } = made.data;
    assert.equal((await ask(guest, join, { code, nickname: 'G' })).ok, true, join);
    assert.equal((await ask(host, kick, { matchId, targetUserId: NOBODY })).ok, true, kick);
    assert.equal((await ask(guest, join, { code, nickname: 'G' })).ok, true, `${join} again`);
    await leaveAll();
  }
  const host = await phone(PLAYER), guest = await phone(NOBODY), mod = await phone(MOD);
  const made = await ask(host, 'room:create', { hostName: 'H', name: 'H', settings: {} });
  assert.equal(made.ok, true, made.error);
  const code = made.data.code, key = `mafia:${made.data.id}`;
  assert.equal((await ask(guest, 'room:join', { code, name: 'G' })).ok, true);
  const chat = () => ask(guest, 'chat:send', { text: 'gamarjoba', channel: 'room' });
  assert.equal((await chat()).ok, true);
  await ask(mod, 'modq:freeze', { key, chat: true });
  assert.match((await chat()).error, /გაყინულია/);
  await ask(mod, 'modq:freeze', { key, chat: false });
  const watch = await ask(mod, 'modq:room_act', { key, action: 'spectate', targetId: NOBODY });
  assert.equal(watch.ok, true, watch.error);
  assert.equal((await ask(mod, 'modq:room_act', { key, action: 'kick', targetId: NOBODY })).ok, true);
  assert.equal((await ask(guest, 'room:join', { code, name: 'G' })).ok, true, 'back into the same room');
  await leaveAll();
});

test('the suggested step climbs with the history, within the level; an action can be taken back', { skip }, async () => {
  const mod = await phone(MOD), senior = await phone(SENIOR), stranger = await phone(PLAYER);
  const suggest = async (s: ClientSocket) => (await ask(s, 'modq:suggest', { targetId: FRESH })).data;
  assert.equal((await ask(stranger, 'modq:suggest', { targetId: FRESH })).ok, false);
  assert.deepEqual([(await suggest(mod)).action, (await suggest(mod)).index], ['warn', 0]);
  const act = (s: ClientSocket, action: string, minutes?: number) => ask(s, 'modq:act', { action, targetId: FRESH, reason: 'spam', minutes });
  const w = await act(mod, 'warn');
  assert.equal(w.ok, true, w.error);
  assert.deepEqual([(await suggest(mod)).minutes, (await suggest(mod)).action], [60, 'mute']);
  await act(mod, 'mute', 60);
  assert.equal((await suggest(mod)).minutes, 1440);
  const third = await act(mod, 'mute', 1440);
  const s3 = await suggest(mod);
  assert.deepEqual([s3.index, s3.minutes, s3.capped], [3, 1440, true], 'a moderator is offered no more than a day');
  assert.equal((await suggest(senior)).minutes, 10080);
  assert.equal((await act(mod, 'ban', 60)).ok, false);
  // undo: only the author's own, and it leaves the history
  assert.equal((await ask(senior, 'modq:undo', third.data.undo)).ok, false, 'not somebody else’s');
  assert.equal((await ask(mod, 'modq:undo', third.data.undo)).ok, true);
  assert.equal((await suggest(mod)).index, 2);
  const h = (await ask(mod, 'modq:history', { targetId: FRESH })).data.items;
  assert.deepEqual(h.map((i: any) => i.kind).sort(), ['mute', 'warn']);
  await leaveAll();
});

test('a warning waits for the player, also one given while they were away, until they acknowledge it', { skip }, async () => {
  const mod = await phone(MOD);
  await m.sql`DELETE FROM warnings WHERE player_id = ${NOBODY}`;
  assert.equal((await ask(mod, 'modq:act', { action: 'warn', targetId: NOBODY, reason: 'შეურაცხყოფა' })).ok, true);
  const later = await phone(NOBODY), other = await phone(PLAYER);
  const list = (await ask(later, 'warning:pending')).data;
  assert.equal(list.length, 1);
  await ask(other, 'warning:ack', { id: list[0].id });
  assert.equal((await ask(later, 'warning:pending')).data.length, 1, 'another cannot acknowledge it');
  assert.equal((await ask(later, 'warning:ack', { id: list[0].id })).data.length, 0);
  assert.equal((await ask(later, 'warning:pending')).data.length, 0);
});
