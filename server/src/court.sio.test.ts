/**
 * Real Socket.IO: one person and four bots play a whole match of «სასამართლო», and a second person watches it without secrets.
 *   npx tsx --test src/court.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerCourtHandlers } from './court.js';
import { _reset, _setTiming } from './services/courtService.js';

let http: HttpServer, io: Server, port: number;
before(async () => {
  _reset();
  _setTiming({ case: 3000, prep: 6000, accuse: 9000, defend: 9000, witness: 9000, ask: 9000, pick: 3000, evidence: 9000, lastword: 9000, vote: 6000, tiebreak: 1000, verdict: 5000, hold: 100, lock: 50, botPace: 0.1 });
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = null as any; registerCourtHandlers(io as any, socket as any); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); _setTiming(null); io.close(); http.close(); setTimeout(() => process.exit(0), 50).unref(); });
const ask = <T = any>(s: ClientSocket, ev: string, data: unknown): Promise<T> => new Promise(r => s.emit(ev, data, r));
const until = async (fn: () => boolean, ms: number) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await new Promise(r => setTimeout(r, 25)); } return fn(); };

test('a whole match with bots', { timeout: 200_000 }, async () => {
  const phone = () => { const s = connect(`http://localhost:${port}`, { transports: ['websocket'] }); socks.push(s); return s; };
  const a = phone(), w = phone();
  let st: any, seen: any;
  const phases = new Set<string>();
  // The person presses what the screen offers him.
  a.on('court:state', (s: any) => {
    st = s;
    if (s.status !== 'play') return;
    phases.add(s.phase);
    const id = s.id, mine = s.speakers.includes(s.myUserId);
    if (s.objection?.by === s.myUserId || (mine && !s.objection)) a.emit('court:done', { matchId: id }, () => {});
    if (s.phase === 'case' && !s.me.ready) a.emit('court:ready', { matchId: id }, () => {});
    if (s.phase === 'prep' && s.me.side && !s.me.ready) a.emit('court:ready', { matchId: id }, () => {});
    if (s.phase === 'pick' && s.me.side === s.side) a.emit('court:pick', { matchId: id, card: s.me.hand.find((c: any) => !c.used)?.id }, () => {});
    if ((s.phase === 'vote' && s.me.role === 'juror' && s.me.vote === null) || (s.phase === 'tiebreak' && s.me.role === 'judge')) a.emit('court:vote', { matchId: id, guilty: true }, () => {});
    if (s.phase === 'verdict' && !s.me.ready) a.emit('court:ready', { matchId: id }, () => {});
  });
  w.on('court:state', (s: any) => { seen = s; assert.equal(s.me.hand.length, 0); assert.equal(s.me.witness, null); assert.equal(s.me.prompts.length, 0); });

  const created = await ask(a, 'court:create', { nickname: 'Host' });
  assert.equal(created.ok, true, JSON.stringify(created));
  const id = created.data.id;
  for (let i = 0; i < 4; i++) assert.equal((await ask(a, 'court:bot_add', { matchId: id })).ok, true);
  assert.equal((await ask(a, 'court:settings', { matchId: id, settings: { rounds: 2 } })).ok, true);
  assert.equal((await ask(w, 'court:spectate', { code: created.data.code, nickname: 'W' })).ok, true);
  assert.equal((await ask(a, 'court:start', { matchId: id })).ok, true);
  assert.ok(await until(() => st?.status === 'results', 180_000), `stuck in ${st?.phase}`);
  assert.equal(st.final.history.length, 2);
  assert.ok(st.final.standings.length === 5);
  for (const p of ['case', 'prep', 'accuse', 'defend', 'evidence', 'lastword', 'vote', 'verdict']) assert.ok(phases.has(p), p);
  assert.ok(await until(() => seen?.status === 'results', 2000));
});
