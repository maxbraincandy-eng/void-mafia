/**
 * «ნაღმი» over real sockets: no phone is ever told what a closed box holds — a watcher and a reconnecting player
 * included — and «რადარი» reaches only the one who opened it.
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/mine.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the mine socket check';
if (url) process.env.DATABASE_URL = url;

let http: HttpServer, io: Server, port: number;
let S: typeof import('./services/mineService.js');
const socks: ClientSocket[] = [];

before(async () => {
  if (!url) return;
  S = await import('./services/mineService.js');
  const { registerMineHandlers, handleMineDisconnect } = await import('./mine.js');
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => {
    socket.data.profileId = socket.handshake.auth.pid;
    registerMineHandlers(io as any, socket as any);
    socket.on('disconnect', () => handleMineDisconnect(io as any, socket.id));
  });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
after(async () => {
  if (!url) return;
  socks.forEach(s => s.close()); io.close(); http.close();
  const db = await import('./db.js');
  await db.sql.end({ timeout: 2 });
  setTimeout(() => process.exit(0), 50).unref();
});

const call = <T = any>(s: ClientSocket, ev: string, data: unknown = {}): Promise<T> => new Promise(r => s.emit(ev, data, r));
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function phone(pid: string) {
  const s = connect(`http://localhost:${port}`, { transports: ['websocket'], auth: { pid } }); socks.push(s);
  const got: string[] = []; const p = { pid, s, got, state: undefined as any };
  s.onAny((ev, d) => { got.push(JSON.stringify([ev, d])); if (ev === 'mine:state') p.state = d; });
  await new Promise<void>(r => s.on('connect', () => r()));
  return p;
}
const closedSilent = (state: any, who: string) => {
  assert.ok(state.board.every((c: any) => (c.by ? c.kind : c.kind === null)), who);
};

test('secrecy, a turn, radar, a bomb, a reconnect and a leaver', { skip, timeout: 40_000 }, async () => {
  const players = await Promise.all(['a', 'b', 'c', 'd'].map(x => phone(`mine-${x}`)));
  const host = players[0]!;
  const made = await call(host.s, 'mine:create', { nickname: 'A' });
  assert.ok(made.ok, JSON.stringify(made));
  const { id, code } = made.data;
  for (const p of players.slice(1)) {
    assert.ok((await call(p.s, 'mine:join', { code, nickname: p.pid })).ok);
    assert.ok((await call(p.s, 'mine:ready', { matchId: id, ready: true })).ok);
  }
  assert.equal((await call(players[1]!.s, 'mine:settings', { matchId: id, settings: { bombs: 1 } })).ok, false);
  assert.ok((await call(host.s, 'mine:settings', { matchId: id, settings: { boxes: 25, bombs: 5, specials: ['radar'] } })).ok);
  const watcher = await phone('mine-w');
  assert.ok((await call(watcher.s, 'mine:spectate', { code, nickname: 'W' })).ok);
  assert.ok((await call(host.s, 'mine:start', { matchId: id })).ok);
  await sleep(S.INTRO_MS + 700);

  const m = S.getMatch(id)!;
  assert.equal(m.phase, 'turn');
  const byId = (pid: string) => players.find(p => p.pid === pid)!;
  for (const p of [...players, watcher]) closedSilent(p.state, p.pid);

  const first = byId(m.current!);
  const radar = m.board.findIndex(c => c.kind === 'radar');
  assert.ok((await call(first.s, 'mine:open', { matchId: id, turn: m.turn, box: radar })).ok);
  await sleep(150);
  assert.ok(first.state.me.radar);
  for (const p of [...players.filter(p => p !== first), watcher]) {
    assert.equal(p.state.me.radar, null, p.pid);
    assert.ok(!p.got.join('').includes('"radar":{'), p.pid);
    closedSilent(p.state, p.pid);
  }

  // a reconnect in the middle of a turn
  const lost = players.find(p => p.pid !== m.current && p !== first)!;
  lost.s.close();
  await sleep(150);
  const back = await phone(lost.pid);
  const resumed = await call(back.s, 'mine:resume');
  assert.ok(resumed.ok && resumed.data);
  closedSilent(resumed.data, 'resume');
  players[players.indexOf(lost)] = back;

  // the watcher guesses, then the bomb goes off
  const second = byId(m.current!);
  assert.ok((await call(watcher.s, 'mine:guess', { matchId: id, target: second.pid })).ok);
  const bomb = m.board.findIndex(c => c.kind === 'bomb' && !c.by);
  assert.ok((await call(second.s, 'mine:open', { matchId: id, turn: m.turn, box: bomb })).ok);
  await sleep(150);
  assert.deepEqual(watcher.state.boom.correct, ['mine-w']);
  await sleep(S.BOOM_MS + 500);
  assert.equal(watcher.state.phase, 'judge');
  assert.ok(watcher.state.boom.text);
  assert.equal((await call(watcher.s, 'mine:vote', { matchId: id, turn: m.turn, v: 'no' })).ok, false);
  for (const p of players.filter(p => p !== second)) assert.ok((await call(p.s, 'mine:vote', { matchId: id, turn: m.turn, v: 'yes' })).ok);
  await sleep(150);
  assert.equal(watcher.state.outcome.result, 'done');
  closedSilent(watcher.state, 'after');

  // the one on turn walks out: the table goes on
  const gone = m.current!;
  assert.ok((await call(byId(gone).s, 'mine:leave', { matchId: id })).ok);
  await sleep(400);
  assert.equal(m.phase, 'turn');
  assert.notEqual(m.current, gone);
});
