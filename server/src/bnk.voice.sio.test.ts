/**
 * Real Socket.IO server + clients: the speaker's voice line events of Bunker — nextSpeaker in the per-viewer state, bnk:voice_ready (ack, never holds the
 * turn), bnk:voice_stall from listeners → bnk:voice_rebuild to the SPEAKER's phone only → the banner (voiceTrouble) for everybody.
 *   npx tsx --test src/bnk.voice.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerBnkHandlers } from './bnk.js';
import { _reset, _setTiming, _setScenarioGen, _setEpilogueGen, getMatch } from './services/bnkService.js';

let http: HttpServer, io: Server, port: number;
before(async () => {
  _reset(); _setScenarioGen(null); _setEpilogueGen(null);
  _setTiming({ setupMin: 50, intro: 150, reveal1: 150, reveal: 150 });
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = String(socket.handshake.auth?.uid ?? socket.id); registerBnkHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); _setTiming(null); io.close(); http.close(); setTimeout(() => process.exit(0), 50).unref(); });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (fn: () => boolean, ms = 6000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(20); } return fn(); };
const ask = <T = any>(s: ClientSocket, ev: string, data: unknown): Promise<T> => new Promise(r => s.emit(ev, data, r));

test('a Bunker turn: nextSpeaker, voice_ready, stall reports → rebuild to the speaker only → banner', async () => {
  const names = ['u0', 'u1', 'u2', 'u3', 'u4'];
  const phones = names.map(uid => { const s = connect(`http://localhost:${port}`, { auth: { uid }, transports: ['websocket'] }); socks.push(s); return s; });
  const states = new Map<string, any>();
  const rebuilds: string[] = [];
  phones.forEach((s, i) => { s.on('bnk:state', (st: any) => states.set(names[i]!, st)); s.on('bnk:voice_rebuild', () => rebuilds.push(names[i]!)); });
  await until(() => phones.every(s => s.connected));
  const created = await ask(phones[0]!, 'bnk:create', { nickname: 'Host' });
  assert.equal(created.ok, true, JSON.stringify(created));
  const code = created.data.code, id = created.data.id;
  for (let i = 1; i < 5; i++) assert.equal((await ask(phones[i]!, 'bnk:join', { code, nickname: `P${i}` })).ok, true);
  assert.equal((await ask(phones[0]!, 'bnk:start', { matchId: id })).ok, true);
  assert.ok(await until(() => states.get('u0')?.phase === 'speech', 10_000), 'reached the speeches');
  const st = states.get('u0');
  const q = getMatch(id)!.game!.queue;
  assert.equal(st.speaker.id, q[0]);
  assert.equal(st.nextSpeaker, q[1]);
  assert.equal(states.get(q[3]!)?.nextSpeaker, q[1], 'the same public fact for everybody');

  const at = (u: string) => phones[names.indexOf(u)]!;
  const r1 = await ask(at(q[1]!), 'bnk:voice_ready', { matchId: id, ok: true, why: 'ready' });
  assert.deepEqual(r1.data, { ok: true, role: 'next' });
  assert.equal((await ask(at(q[0]!), 'bnk:voice_ready', { matchId: id, ok: true, why: 'ready' })).data.role, 'now');
  const stranger = connect(`http://localhost:${port}`, { auth: { uid: 'outsider' }, transports: ['websocket'] }); socks.push(stranger);
  assert.equal((await ask(stranger, 'bnk:voice_ready', { matchId: id, ok: true })).ok, false, 'a stranger is refused');

  // listeners complain 2 s into the turn: two of them → the speaker's phone (only) is told to rebuild
  await sleep(1800);
  const l = q.slice(1);
  await ask(at(l[0]!), 'bnk:voice_stall', { matchId: id });
  await ask(at(l[1]!), 'bnk:voice_stall', { matchId: id });
  assert.ok(await until(() => rebuilds.length === 1));
  assert.deepEqual(rebuilds, [q[0]], 'only the speaker is told');
  const quiet = await ask(at(q[0]!), 'bnk:voice_stall', { matchId: id });
  assert.equal(quiet.data.act, 'ignore', 'the speaker cannot complain about himself');
  assert.equal(states.get('u0').voiceTrouble, null);
});
