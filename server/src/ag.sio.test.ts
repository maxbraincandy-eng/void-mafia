/**
 * Real Socket.IO: six phones play «არისტოკრატები და გლეხები» (two estates, an auction) and a seventh watches without secrets.
 *   npx tsx --test src/ag.sio.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { registerAgHandlers, handleAgDisconnect } from './ag.js';
import { _reset, _setTiming } from './services/agService.js';

let http: HttpServer, io: Server, port: number;
before(async () => {
  _reset();
  _setTiming({ roles: 4000, pitch: 100, bid: 1500, bidTail: 100, sold: 100, assign: 3000, ready: 100, work: 900, share: 3000, report: 4000, penalty: 3000, autopick: 100, revolt: 2000, swap: 2000, intro: 100, speak: 2000, vote: 3000, verdict: 200, season: 2000, seal: 2000, thanks: 500, hold: 50, gone: 100, doze: 300 });
  http = createServer();
  io = new Server(http);
  io.on('connection', socket => { socket.data.profileId = null as any; registerAgHandlers(io as any, socket as any); socket.on('disconnect', () => handleAgDisconnect(io as any, socket.id)); });
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});
const socks: ClientSocket[] = [];
after(() => { socks.forEach(s => s.close()); _setTiming(null); io.close(); http.close(); setTimeout(() => process.exit(0), 50).unref(); });
const ask = <T = any>(s: ClientSocket, ev: string, data: unknown): Promise<T> => new Promise(r => s.emit(ev, data, r));
const until = async (fn: () => boolean, ms: number) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (fn()) return true; await new Promise(r => setTimeout(r, 25)); } return fn(); };

test('a whole game over sockets, secrets staying home', { timeout: 120_000 }, async () => {
  const phone = () => { const s = connect(`http://localhost:${port}`, { transports: ['websocket'] }); socks.push(s); return s; };
  const people = Array.from({ length: 6 }, phone), w = phone();
  const states: any[] = [];
  const phases = new Set<string>();
  const done = new Set<string>();
  let seen: any, shouts = 0;
  const leaked: string[] = [];
  people.forEach((p, i) => p.on('ag:state', (s: any) => {
    states[i] = s;
    if (s.status !== 'play') return;
    phases.add(s.phase);
    const id = s.id, me = s.myUserId, key = `${i}:${s.step}`;
    const send = (ev: string, data: object = {}) => p.emit(ev, { matchId: id, ...data }, () => {});
    // Each phone presses what its screen offers, once a step.
    if (s.phase === 'work' && s.me.role === 'peasant') send('ag:tap', { t: s.me.work.elapsed, cell: 0 });
    if (s.phase === 'work' && s.me.role === 'lord') { const d = s.players.find((q: any) => q.dozing && s.estates[s.me.estate].peasants.includes(q.userId)); if (d) { shouts++; send('ag:shout', { target: d.userId, phrase: s.me.shouts[0].id }); } }
    if (done.has(key)) return;
    done.add(key);
    if (s.phase === 'roles' || s.phase === 'season') send('ag:ready');
    if ((s.phase === 'pitch' || s.phase === 'bid') && s.me.role === 'lord') send('ag:bid', { amount: s.auction.bid + 5 });
    if (s.phase === 'assign' && s.me.role === 'lord') send('ag:foreman', { peasant: s.estates[s.me.estate].peasants[0] });
    if (s.phase === 'share' && s.me.role === 'peasant') send('ag:share', { choice: 1 });
    if (s.phase === 'report' && s.me.role === 'lord') send('ag:search', { peasant: s.estates[s.me.estate].peasants[0] });
    if (s.phase === 'penalty' && s.penalty?.peasant === me) { send('ag:pick', { i: s.penalty.options[0].i }); send('ag:challenge_done'); }
    if (s.phase === 'speak' && s.stage.speaker === me) send('ag:speak_done');
    if (s.phase === 'vote' && s.stage.canVoteFor.length) send('ag:stage_vote', { choice: s.stage.type === 'shairoba' ? s.stage.canVoteFor[0] : s.stage.type === 'animal' ? s.stage.options[0] : 'yes' });
  }));
  w.on('ag:state', (s: any) => {
    seen = s;
    if (s.me.trait || s.me.task || s.me.sack || s.me.work || s.me.shout || s.catching || s.me.shouts.length || (s.stage?.animal && s.phase !== 'verdict')) leaked.push(s.phase);
  });

  const created = await ask(people[0]!, 'ag:create', { nickname: 'P0' });
  assert.equal(created.ok, true, JSON.stringify(created));
  const id = created.data.id, code = created.data.code;
  for (let i = 1; i < 6; i++) assert.equal((await ask(people[i]!, 'ag:join', { code, nickname: `P${i}` })).ok, true);
  assert.equal((await ask(people[1]!, 'ag:start', { matchId: id })).ok, false, 'only the host');
  assert.equal((await ask(people[0]!, 'ag:settings', { matchId: id, settings: { seasons: 2 } })).ok, true);
  assert.equal((await ask(w, 'ag:spectate', { code, nickname: 'W' })).ok, true);
  assert.equal((await ask(people[0]!, 'ag:start', { matchId: id })).ok, true);
  assert.equal((await ask(w, 'ag:tap', { matchId: id, t: 0 })).ok, false);
  assert.ok((await ask(w, 'ag:voice_admin', {})).ok === false, 'a guest is not the owner');
  assert.ok(await until(() => states[0]?.status === 'results', 100_000), `stuck in ${states[0]?.phase}`);
  for (const ph of ['roles', 'pitch', 'bid', 'sold', 'assign', 'ready', 'work', 'share', 'report', 'intro', 'vote', 'verdict', 'season']) assert.ok(phases.has(ph), ph);
  assert.deepEqual(leaked, []);
  assert.equal(states[0].final.people.length, 6);
  // Guests are not accounts: no seal, and it says why.
  assert.ok(states[0].final.sealNote);
  assert.ok(await until(() => seen?.status === 'results', 2000));

  // Back to the lobby; a phone that drops in the middle of the next game is waited for by nobody.
  assert.equal((await ask(people[0]!, 'ag:again', { matchId: id })).ok, true);
  people[3]!.close();
  assert.ok(await until(() => states[0]?.status === 'results', 100_000), `stuck in ${states[0]?.phase}`);

  // The host's own controls: end a running game, remove somebody, hand the room over.
  assert.equal((await ask(people[0]!, 'ag:again', { matchId: id })).ok, true);
  assert.equal((await ask(people[1]!, 'ag:terminate', { matchId: id })).ok, false, 'only the host ends it');
  assert.equal((await ask(people[0]!, 'ag:terminate', { matchId: id })).ok, true);
  assert.ok(await until(() => states[0]?.status === 'lobby', 3000), states[0]?.status);
  assert.equal(states[0].final, null);
  assert.equal((await ask(people[0]!, 'ag:kick', { matchId: id, targetUserId: states[2].myUserId })).ok, true);
  assert.equal((await ask(people[2]!, 'ag:join', { code, nickname: 'P2' })).ok, true, 'a removed player may come back');
  assert.equal((await ask(people[0]!, 'ag:transfer_host', { matchId: id, targetUserId: states[1].myUserId })).ok, true);
  assert.ok(await until(() => states[1]?.hostId === states[1]?.myUserId, 3000));
});
