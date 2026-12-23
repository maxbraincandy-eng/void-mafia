/**
 * Real Socket.IO server + clients: the lobby settings are the host's alone and reach everyone; „აკრძალული!“ and the
 * guess chat are held to their rules by the server.
 *   npx tsx --test src/alias.settings.sio.test.ts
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
const ask = <T = any>(s: ClientSocket, ev: string, data: unknown): Promise<T> => new Promise(r => s.emit(ev, data, r));
const phone = async (uid: string) => {
  const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] });
  const seen = { state: null as any, guesses: [] as any[] };
  s.on('alias:state', (v: any) => { seen.state = v; });
  s.on('alias:guess', (g: any) => seen.guesses.push(g));
  socks.push(s); await until(() => s.connected);
  return Object.assign(s, { seen });
};

test('settings and აკრძალული over the wire', async () => {
  const host = await phone('s_h'), rival = await phone('s_r'), mate = await phone('s_m'), eye = await phone('s_e');
  const { id, code } = (await ask(host, 'alias:create', { nickname: 'Host' })).data;
  await ask(rival, 'alias:join', { code, nickname: 'Rival' });
  await ask(mate, 'alias:join', { code, nickname: 'Mate' });
  await ask(eye, 'alias:spectate', { code, nickname: 'Eye' });

  for (const s of [rival, eye]) assert.equal((await ask(s, 'alias:settings', { matchId: id, forbidden: true })).ok, false, 'not the host');
  assert.equal((await ask(host, 'alias:settings', { matchId: id, forbidden: true, roundSeconds: 45, teamNames: ['არწივები', 'მგლები'] })).ok, true);
  assert.ok(await until(() => eye.seen.state?.settings.forbidden === true && rival.seen.state?.settings.roundSeconds === 45));
  assert.deepEqual(eye.seen.state.settings.teamNames, ['არწივები', 'მგლები']);

  assert.equal((await ask(host, 'alias:start', { matchId: id })).ok, true);
  assert.equal((await ask(host, 'alias:start_turn', { matchId: id })).ok, true);
  assert.ok(await until(() => !!rival.seen.state?.turn));
  assert.ok(rival.seen.state.rivalWord, 'the opponent reads the card');
  assert.equal(mate.seen.state.rivalWord, null);
  assert.equal(eye.seen.state.rivalWord, null);

  rival.emit('alias:guess', { matchId: id, text: rival.seen.state.rivalWord });
  mate.emit('alias:guess', { matchId: id, text: 'ვარაუდი' });
  assert.ok(await until(() => host.seen.guesses.length >= 1));
  await sleep(150);
  assert.deepEqual(host.seen.guesses.map(g => g.text), ['ვარაუდი'], 'the opponent does not write while the turn runs');

  const cardNo = rival.seen.state.turn.cardNo;
  assert.equal((await ask(mate, 'alias:forbidden', { matchId: id, cardNo })).ok, false);
  assert.equal((await ask(eye, 'alias:forbidden', { matchId: id, cardNo })).ok, false);
  assert.equal((await ask(rival, 'alias:forbidden', { matchId: id, cardNo })).error, 'soon');
  await sleep(2600);
  assert.equal((await ask(rival, 'alias:forbidden', { matchId: id, cardNo })).ok, true);
  assert.ok(await until(() => eye.seen.state.turn.lastForbidden?.byName === 'Rival'));
  assert.equal((await ask(host, 'alias:settings', { matchId: id, forbidden: false })).ok, false, 'not during the game');
});
