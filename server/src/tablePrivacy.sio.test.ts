/**
 * პირადი ოთახი on the wire: a real Socket.IO server with several table games (Alias and Lies on the kit's own adapter, Codenames,
 * and Uno, which has a table of its own), real clients.
 *   - a private table is in no open list and no watch list; a public one is;
 *   - joining by its code works; a wrong code gets a clean Georgian answer, and five of them a minute lock the guesser out;
 *   - only members are told the code; only the host switches the table, either way, and the lists follow;
 *   - a private table is not watched without the host's leave (by code), and not at all by a stranger without the code.
 *   npx tsx --test src/tablePrivacy.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerAliasHandlers } from './alias.js';
import { registerLiesHandlers } from './lies.js';
import { registerCodenamesHandlers } from './codenames.js';
import { registerUnoHandlers } from './uno.js';
import { E_NO_WATCH, E_TOO_MANY, E_WRONG_CODE, E_HOST_ONLY } from './services/tablePrivacy.js';
import { setPrivateRoomsAllowed } from './services/tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

let http: HttpServer, io: Server, port: number;
before(async () => {
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => {
    socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id);
    registerAliasHandlers(io as any, socket as any);
    registerLiesHandlers(io as any, socket as any);
    registerCodenamesHandlers(io as any, socket as any);
    registerUnoHandlers(io as any, socket as any);
  });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); io.close(); http.close(); setTimeout(() => process.exit(0), 50).unref(); });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (fn: () => boolean, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(20); } return fn(); };
const ask = <T = any>(s: ClientSocket, ev: string, data?: unknown): Promise<T> => new Promise(r => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
const phone = async (uid: string) => { const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }); socks.push(s); await until(() => s.connected); return s; };

const GAMES = [
  { prefix: 'alias', watch: true }, { prefix: 'lies', watch: true }, { prefix: 'cn', watch: true }, { prefix: 'uno', watch: false },
] as const;

for (const g of GAMES) {
  const p = g.prefix;
  test(`${p}: a private table is not listed, is joined by code, switched by its host, watched only with leave`, async () => {
    const host = await phone(`${p}-h`), friend = await phone(`${p}-f`), stranger = await phone(`${p}-s`), eye = await phone(`${p}-e`), late = await phone(`${p}-l`);

    // A public table is listed; a private one is not (and its code is nowhere in either list).
    const pub = await ask(stranger, `${p}:create`, { nickname: 'Pub' });
    assert.equal(pub.ok, true, JSON.stringify(pub));
    const priv = await ask(host, `${p}:create`, { nickname: 'Host', isPrivate: true });
    assert.equal(priv.ok, true, JSON.stringify(priv));
    const { code, id } = priv.data;
    const listOf = async () => (await ask(eye, `${p}:list`)).data as Array<{ code: string }>;
    const watchOf = async () => (await ask(eye, `${p}:watch_list`)).data as Array<{ code: string }>;
    assert.ok((await listOf()).some(r => r.code === pub.data.code), 'the public table is listed');
    assert.equal((await listOf()).some(r => r.code === code), false, 'the private table is not in the open list');
    if (g.watch) {
      assert.ok((await watchOf()).some(r => r.code === pub.data.code), 'the public table can be watched from the list');
      assert.equal((await watchOf()).some(r => r.code === code), false, 'the private table is not in the watch list');
    }
    assert.equal(JSON.stringify(await listOf()).includes(code), false, 'the code is nowhere in the list');
    await ask(stranger, `${p}:leave`, { matchId: pub.data.id });

    // Only members are told the code, and only the host may switch.
    const got = await ask(host, `${p}:privacy_get`, { matchId: id });
    assert.deepEqual([got.ok, got.data.isPrivate, got.data.code, got.data.isHost], [true, true, code, true]);
    const nope = await ask(stranger, `${p}:privacy_get`, { matchId: id });
    assert.equal(nope.ok, false);
    assert.equal(JSON.stringify(nope).includes(code), false, 'the code is not leaked in the refusal');

    // Wrong code: a clean Georgian answer; five a minute lock the guesser out (and only that connection).
    const guesser = await phone(`${p}-g`);
    for (let i = 0; i < 5; i++) {
      const r = await ask(guesser, `${p}:join`, { code: `ZZZZ${i}Z`, nickname: 'G' });
      assert.deepEqual([r.ok, r.error], [false, E_WRONG_CODE]);
    }
    const locked = await ask(guesser, `${p}:join`, { code: 'NOPE99', nickname: 'G' });
    assert.deepEqual([locked.ok, locked.error], [false, E_TOO_MANY]);
    const otherPhone = await phone(`${p}-g2`);
    assert.equal((await ask(otherPhone, `${p}:join`, { code: 'NOPE99', nickname: 'G2' })).error, E_WRONG_CODE, 'another connection has its own tries');

    // Joining by the code works (and a friend is then a member who can see the code).
    const joined = await ask(friend, `${p}:join`, { code: code.toLowerCase(), nickname: 'Friend' });
    assert.equal(joined.ok, true, JSON.stringify(joined));
    assert.equal((await ask(friend, `${p}:privacy_get`, { matchId: id })).data.code, code);
    assert.equal((await ask(friend, `${p}:set_privacy`, { matchId: id, isPrivate: false })).error, E_HOST_ONLY);

    // Watching a private table: refused without the host's leave, allowed by code once the host allows it.
    if (p !== 'uno') {
      const refused = await ask(eye, `${p}:spectate`, { code, nickname: 'Eye' });
      assert.deepEqual([refused.ok, refused.error], [false, E_NO_WATCH]);
      assert.equal((await ask(host, `${p}:set_privacy`, { matchId: id, allowWatch: true })).data.allowWatch, true);
      assert.equal((await ask(eye, `${p}:spectate`, { code, nickname: 'Eye' })).ok, true, 'allowed by the host');
      assert.equal((await listOf()).some(r => r.code === code), false, 'allowing watching does not list the table');
      await ask(eye, `${p}:leave`, { matchId: id });
    }

    // The host makes it public: it appears in the lists; back to private: it is gone again.
    const told: any[] = [];
    friend.on(`${p}:privacy`, (d: any) => told.push(d));
    const pubNow = await ask(host, `${p}:set_privacy`, { matchId: id, isPrivate: false });
    assert.deepEqual([pubNow.ok, pubNow.data.isPrivate], [true, false]);
    assert.ok(await until(() => told.at(-1)?.isPrivate === false), 'the table was told');
    assert.ok((await listOf()).some(r => r.code === code), 'now in the open list');
    if (g.watch) assert.ok((await watchOf()).some(r => r.code === code), 'now in the watch list');
    assert.equal((await ask(host, `${p}:set_privacy`, { matchId: id, isPrivate: true })).data.isPrivate, true);
    assert.equal((await listOf()).some(r => r.code === code), false, 'gone again');
    if (g.watch) assert.equal((await watchOf()).some(r => r.code === code), false);
    assert.equal((await ask(late, `${p}:join`, { code, nickname: 'Late' })).ok, true, 'still joined by code while private');
  });
}

test('a table made public stays public (isPrivate false / missing on create)', async () => {
  const host = await phone('plain-h');
  const r = await ask(host, 'lies:create', { nickname: 'Plain', isPrivate: false });
  assert.equal(r.ok, true);
  assert.equal((await ask(host, 'lies:privacy_get', { matchId: r.data.id })).data.isPrivate, false);
  const list = (await ask(host, 'lies:list')).data as Array<{ code: string }>;
  assert.ok(list.some(x => x.code === r.data.code));
});
