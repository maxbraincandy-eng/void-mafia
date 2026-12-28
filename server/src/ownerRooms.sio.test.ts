/**
 * The owner and private rooms, and the Offline status, on a real Socket.IO server with a real database (LIVE_TEST_DATABASE_URL).
 *   npx tsx --test src/ownerRooms.sio.test.ts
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

let http: HttpServer, io: Server, port: number;
let m: any;
const OWNER = 'own-owner', ADMIN = 'own-admin';
before(async () => {
  if (!DB) return;
  const { sql, initializeDatabase } = await import('./db.js');
  await initializeDatabase();
  const add = (id: string, level: string | null) => sql`
    INSERT INTO players (id, username, avatar, joined_at, last_seen_at, is_moderator, moderator_level)
    VALUES (${id}, ${id}, 'x', ${Date.now()}, ${Date.now()}, ${level ? 1 : 0}, ${level})
    ON CONFLICT (id) DO UPDATE SET moderator_level = EXCLUDED.moderator_level, appear_offline = FALSE`;
  await add(OWNER, 'owner'); await add(ADMIN, 'admin'); await add('own-viewer', null);
  m = {
    owner: await import('./ownerRooms.js'), stealth: await import('./lib/stealth.js'), friends: await import('./services/friendService.js'),
    lies: await import('./lies.js'), alias: await import('./alias.js'), uno: await import('./uno.js'), joker: await import('./joker.js'),
    xm: await import('./sxvaMafia.js'), live: await import('./gamesLive.js'), p2p: await import('./p2pVoice.js'), sql,
  };
  http = createServer();
  io = new Server(http);
  m.stealth.bindStealthIo(io);
  io.on('connection', socket => {
    socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id);
    m.owner.registerOwnerRooms(io, socket);
    for (const f of [m.lies.registerLiesHandlers, m.alias.registerAliasHandlers, m.uno.registerUnoHandlers, m.joker.registerJokerHandlers, m.xm.registerSxvaMafiaHandlers]) f(io, socket);
    m.p2p.registerP2PVoice(io, socket, {});
  });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); io?.close(); http?.close(); setTimeout(() => process.exit(0), 100).unref(); });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const ask = <T = any>(s: ClientSocket, ev: string, data?: unknown): Promise<T> => new Promise(r => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
const phone = async (uid: string) => { const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }); socks.push(s); await new Promise<void>(r => s.on('connect', () => r())); return s; };

const GAMES = [
  { p: 'lies', create: { nickname: 'H' }, watch: 'lies:spectate' },
  { p: 'alias', create: { nickname: 'H' }, watch: 'alias:spectate' },
  { p: 'uno', create: { nickname: 'H' }, watch: 'uno:spectate' },
  { p: 'joker', create: { name: 'H', settings: { privateTable: true } }, watch: 'joker:join' },
  { p: 'xm', create: { nickname: 'H' }, watch: 'xm:join' },
];

for (const g of GAMES) {
  test(`${g.p}: only the owner lists and enters a private room, unseen and silent`, { skip }, async () => {
    const host = await phone(`${g.p}-host`), owner = await phone(OWNER), admin = await phone(ADMIN);
    const made = await ask(host, `${g.p}:create`, { ...g.create, isPrivate: true });
    assert.equal(made.ok, true, JSON.stringify(made));
    const { id, code } = made.data;
    const states: any[] = [];
    host.onAny((ev, d) => states.push([ev, d]));

    for (const s of [admin, host]) {
      assert.equal((await ask(s, 'owner:private_list', {})).ok, false, 'not the owner');
      assert.equal((await ask(s, 'owner:private_watch', { game: g.p, id })).ok, false);
    }
    if (g.p !== 'joker') assert.equal((await ask(admin, g.watch, { code, nickname: 'A' })).ok, g.p === 'xm', 'no watching by code without leave');

    const list = await ask(owner, 'owner:private_list', {});
    assert.ok(list.data.some((r: any) => r.game === g.p && r.id === id), JSON.stringify(list.data));
    assert.equal(JSON.stringify(list.data).includes(code), false, 'the list carries no codes');
    const pass = await ask(owner, 'owner:private_watch', { game: g.p, id });
    assert.equal(pass.ok, true, JSON.stringify(pass));
    const seen = await ask(owner, g.watch, { code: pass.data.code, nickname: 'Owner', name: 'Owner' });
    assert.equal(seen.ok, true, JSON.stringify(seen));
    assert.equal(m.stealth.isPrivateWatching(OWNER), true);
    await sleep(200);
    const toHost = JSON.stringify(states);
    assert.equal(toHost.includes(OWNER), false, 'the players are not told');
    assert.equal(toHost.includes('"Owner"'), false);

    for (const ev of [`${g.p}:tchat`, `${g.p}:react`, `${g.p}:chat`, `${g.p}:nudge`]) {
      const r = await ask(owner, ev, { matchId: id, text: 'hi', e: '🔥' });
      assert.equal(r.error, m.owner.E_SILENT, ev);
    }
    if (g.p !== 'joker' && g.p !== 'xm') assert.equal((await ask(owner, `${g.p}:join`, { code, nickname: 'Owner' })).error, m.owner.E_WATCH_ONLY, 'no seat');

    const voice = await ask(owner, 'p2p:join', { room: `${g.p}_${id}`, identity: OWNER, publish: true });
    assert.equal(voice.publish, false, 'listens only');
    assert.equal(voice.hidden, true, 'not counted in voice');
    const counts = m.live.countLive(io.sockets.adapter.rooms, m.stealth.isHiddenSocket);
    const without = m.live.countLive(io.sockets.adapter.rooms);
    assert.ok((counts.people[g.p === 'joker' ? 'jk' : g.p] ?? 0) < (without.people[g.p === 'joker' ? 'jk' : g.p] ?? 0), 'not in the live counts');

    // A new connection (a reload) sits down again with the code: still unseen.
    owner.close(); await sleep(150);
    const again = await phone(OWNER);
    assert.equal((await ask(again, g.watch, { code, nickname: 'Owner', name: 'Owner' })).ok, true);
    assert.equal(m.stealth.isSilenced(OWNER), true);
    again.close(); host.close(); admin.close();
    m.stealth._resetStealthForTests(); m.stealth.bindStealthIo(io);
  });
}

test('an invisible owner cannot write or react in a public room; offline alone can', { skip }, async () => {
  const host = await phone('pub-host'), owner = await phone(OWNER);
  const made = await ask(host, 'lies:create', { nickname: 'H' });
  assert.equal((await ask(owner, 'lies:spectate', { code: made.data.code, nickname: 'Owner' })).ok, true);
  m.stealth.setOffline(OWNER, true);
  assert.equal((await ask(owner, 'lies:tchat', { matchId: made.data.id, text: 'hi' })).ok, true, 'Offline does not restrict chat');
  m.stealth.setInvisible(OWNER, true);
  assert.equal((await ask(owner, 'lies:tchat', { matchId: made.data.id, text: 'hi' })).error, m.owner.E_SILENT);
  assert.equal((await ask(owner, 'lies:react', { matchId: made.data.id, e: '🔥' })).error, m.owner.E_SILENT);
  m.stealth.setInvisible(OWNER, false); m.stealth.setOffline(OWNER, false);
});

test('offline and invisible: not online, not in any invite picker; offline is stored', { skip }, async () => {
  const f = m.friends;
  f.markOnline(OWNER);
  const offered = async () => (await f.getPeopleToInvite('own-viewer')).concat(await f.getPeopleToInvite('own-viewer', 'own-owner')).some((p: any) => p.profileId === OWNER);
  assert.equal(await offered(), true);
  await f.saveAppearOffline(OWNER, true);
  assert.equal(await offered(), false);
  assert.equal(f.isOnline(OWNER), false);
  assert.equal(f.getOnlineProfileIds().includes(OWNER), false);
  assert.equal(f.getPlayerStatus(OWNER), 'offline');
  m.stealth._resetStealthForTests();
  await f.loadAppearOffline();
  assert.equal(f.isOffline(OWNER), true, 'back after a restart');
  await f.saveAppearOffline(OWNER, false);
  f.setInvisible(OWNER, true);
  assert.equal(await offered(), false, 'Invisible hides from invite lists too');
  f.setInvisible(OWNER, false);
});

test('a voice offer of a silenced owner is made receive-only', { skip }, () => {
  const out = m.owner.receiveOnly({ data: { sdp: 'v=0\r\na=sendrecv\r\n' } }) as any;
  assert.match(out.data.sdp, /a=recvonly/);
});
