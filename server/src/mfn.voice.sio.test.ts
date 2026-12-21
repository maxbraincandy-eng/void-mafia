/**
 * Real Socket.IO server + clients: the speaker's voice line events of Mafia night — nextSpeaker in the per-viewer state, mfn:voice_ready (ack, never holds the
 * turn), mfn:voice_stall from listeners → mfn:voice_rebuild to the SPEAKER's phone only → the banner (voiceTrouble) for everybody.
 *   npx tsx --test src/mfn.voice.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerMfnHandlers } from './mfn.js';
import { _reset, _setTiming, getMatch } from './services/mfnService.js';

let http: HttpServer, io: Server, port: number;
before(async () => {
  _reset(); _setTiming({ deal: 300, night0: 300, morning: 300, absent: 5000 });
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id); registerMfnHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); _setTiming(null); io.close(); http.close(); setTimeout(() => process.exit(0), 50).unref(); });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (fn: () => boolean, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(20); } return fn(); };
const ask = <T = any>(s: ClientSocket, ev: string, data: unknown): Promise<T> => new Promise(r => s.emit(ev, data, r));

test('a Mafia night personal turn: nextSpeaker, voice_ready, stall reports → rebuild to the speaker only → banner', async () => {
  const names = ['u0', 'u1', 'u2', 'u3', 'u4'];
  const phones = names.map(uid => { const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }); socks.push(s); return s; });
  const states = new Map<string, any>();
  const rebuilds: string[] = [];
  phones.forEach((s, i) => { s.on('mfn:state', (st: any) => states.set(names[i]!, st)); s.on('mfn:voice_rebuild', () => rebuilds.push(names[i]!)); });
  await until(() => phones.every(s => s.connected));
  const created = await ask(phones[0]!, 'mfn:create', { nickname: 'Host' });
  assert.equal(created.ok, true, JSON.stringify(created));
  const code = created.data.code, id = created.data.id;
  for (let i = 1; i < 5; i++) assert.equal((await ask(phones[i]!, 'mfn:join', { code, nickname: `P${i}` })).ok, true);
  assert.equal((await ask(phones[0]!, 'mfn:settings', { matchId: id, settings: { turnSecs: 30 } })).ok, true);
  assert.equal((await ask(phones[0]!, 'mfn:start', { matchId: id })).ok, true);
  assert.ok(await until(() => states.get('u0')?.phase === 'turn', 12_000), 'reached the personal turns');
  const st = states.get('u0');
  const order = getMatch(id)!.game!.turn!.order;
  assert.equal(st.turn.speaker, order[0]);
  assert.equal(st.nextSpeaker, order[1]);
  assert.equal(states.get(order[3]!)?.nextSpeaker, order[1], 'the same public fact for everybody');

  const at = (u: string) => phones[names.indexOf(u)]!;
  assert.deepEqual((await ask(at(order[1]!), 'mfn:voice_ready', { matchId: id, ok: true, why: 'ready' })).data, { ok: true, role: 'next' });
  assert.equal((await ask(at(order[0]!), 'mfn:voice_ready', { matchId: id, ok: true, why: 'ready' })).data.role, 'now');
  const stranger = connect(`http://localhost:${port}`, { auth: { uid: 'outsider' }, transports: ['websocket'] }); socks.push(stranger);
  assert.equal((await ask(stranger, 'mfn:voice_ready', { matchId: id, ok: true })).ok, false, 'a stranger is refused');

  await sleep(1800);
  const l = order.slice(1);
  await ask(at(l[0]!), 'mfn:voice_stall', { matchId: id });
  await ask(at(l[1]!), 'mfn:voice_stall', { matchId: id });
  assert.ok(await until(() => rebuilds.length === 1));
  assert.deepEqual(rebuilds, [order[0]], 'only the speaker is told');
  assert.equal((await ask(at(order[0]!), 'mfn:voice_stall', { matchId: id })).data.act, 'ignore', 'the speaker cannot complain about himself');
  assert.equal(states.get('u0').voiceTrouble, null);
});
