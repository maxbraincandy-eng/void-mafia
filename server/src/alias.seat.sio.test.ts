/**
 * Real Socket.IO server + clients: a watcher takes a seat at an Alias table.
 *   - lobby with a free seat: alias:join turns the watcher into a player (and removes them from the audience);
 *   - running game: alias:join marks them as waiting for the next game (amWaiting), they stay a watcher, never see the word;
 *   - a full table refuses; seatsFree is what the button is drawn from.
 *   npx tsx --test src/alias.seat.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerAliasHandlers } from './alias.js';

let http: HttpServer, io: Server, port: number;
before(async () => {
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id); registerAliasHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); io.close(); http.close(); setTimeout(() => process.exit(0), 50).unref(); });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (fn: () => boolean, ms = 4000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(20); } return fn(); };
const ask = <T = any>(s: ClientSocket, ev: string, data?: unknown): Promise<T> => new Promise(r => (data === undefined ? s.emit(ev, r) : s.emit(ev, data, r)));
const phone = async (uid: string) => { const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }); socks.push(s); await until(() => s.connected); return s; };

test('a watcher takes a free seat: in the lobby they become a player, in a running game they wait for the next one', async () => {
  const host = await phone('h1'), two = await phone('p2'), eye = await phone('e3'), eye2 = await phone('e4');
  const hostState: any[] = [];
  host.on('alias:state', (s: any) => hostState.push(s));
  const created = await ask(host, 'alias:create', { nickname: 'Host', maxPlayers: 4 });
  assert.equal(created.ok, true, JSON.stringify(created));
  const { code, id } = created.data;
  assert.equal((await ask(two, 'alias:join', { code, nickname: 'Two' })).ok, true);

  // lobby: watch, then ask for a seat
  const w = await ask(eye, 'alias:spectate', { code, nickname: 'Eye' });
  assert.equal(w.data.amSpectator, true);
  assert.equal(w.data.seatsFree, 2);
  const seated = await ask(eye, 'alias:join', { code, nickname: 'Eye' });
  assert.equal(seated.ok, true);
  assert.equal(seated.data.amSpectator, false, 'now a player');
  assert.equal(seated.data.players.length, 3);
  assert.equal(seated.data.spectators.some((s: any) => s.userId === 'e3'), false, 'no longer in the audience');
  assert.ok(await until(() => hostState.at(-1)?.players?.length === 3), 'the table was told');

  // a game goes on: the second watcher asks for a seat and waits
  assert.equal((await ask(host, 'alias:start', { matchId: id })).ok, true);
  const w2 = await ask(eye2, 'alias:spectate', { code, nickname: 'Eye2' });
  assert.equal(w2.data.amSpectator, true);
  assert.equal(w2.data.seatsFree, 1);
  const eye2State: any[] = [];
  eye2.on('alias:state', (s: any) => eye2State.push(s));
  const waiting = await ask(eye2, 'alias:join', { code, nickname: 'Eye2' });
  assert.equal(waiting.ok, true);
  assert.equal(waiting.data.amSpectator, true, 'still a watcher until the next game');
  assert.equal(waiting.data.amWaiting, true);
  assert.equal(waiting.data.seatsFree, 0, 'the seat is spoken for');
  assert.equal(waiting.data.myWord, null, 'a watcher never sees the word');
  assert.equal(waiting.data.players.length, 3);
  assert.ok(await until(() => eye2State.some(s => s.amWaiting === true)), 'the state push says waiting');
  // asking twice is the same place
  assert.equal((await ask(eye2, 'alias:join', { code, nickname: 'Eye2' })).data.amWaiting, true);
  assert.equal((await ask(eye2, 'alias:start', { matchId: id })).ok, false, 'a watcher has no host powers');
});
