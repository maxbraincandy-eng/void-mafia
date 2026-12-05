/**
 * ჯაშუში — the table on the wire: real socket.io clients against a real server (and a real database, for the
 * profiles the table reads how people look from).
 *
 * The service tests cover the rules. These cover what only the wire shows: that a watcher is sent every state
 * and never a card in it, that whatever a watcher sends is refused, that removing, waking and the table closing
 * reach the right phone — and that the old mesh voice cannot be used by a watcher to be heard.
 *
 *   SPYFALL_TABLE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/spyfall.table.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { SPYFALL_LOCATIONS } from './services/spyfallLocations.js';

const url = process.env.SPYFALL_TABLE_TEST_DATABASE_URL;
const skip = url ? false : 'set SPYFALL_TABLE_TEST_DATABASE_URL to run the ჯაშუში table socket tests';
if (url) process.env.DATABASE_URL = url;

type Spy = typeof import('./spyfall.js');
type Db = typeof import('./db.js');
type Svc = typeof import('./services/spyfallService.js');

let S: Spy, db: Db, V: Svc;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'spte_alice', B = 'spte_bob', C = 'spte_carol', D = 'spte_dave', EYE = 'spte_eye', EYE2 = 'spte_eye2';
const PEOPLE: Array<[string, string]> = [[A, 'Alice'], [B, 'Bob'], [C, 'Carol'], [D, 'Dave'], [EYE, 'Eye'], [EYE2, 'Eye2']];

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  S = await import('./spyfall.js');
  V = await import('./services/spyfallService.js');
  await clean();
  for (const [id, name] of PEOPLE) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🕵️', ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    S.registerSpyfallHandlers(server as never, socket as never);
    // What socket.ts does on every disconnect.
    socket.on('disconnect', () => S.handleSpyfallDisconnect(server as never, socket.id));
  });
  await new Promise<void>(resolve => http.listen(0, () => resolve()));
  port = (http.address() as { port: number }).port;
});

after(async () => {
  if (!url) return;
  server.disconnectSockets(true);
  server.close();
  http.closeAllConnections?.();
  await new Promise<void>(resolve => http.close(() => resolve()));
  await clean();
  await db.sql.end({ timeout: 1 });
});

async function clean(): Promise<void> {
  await db.sql`DELETE FROM players WHERE id LIKE 'spte\\_%'`;
}

const open = (profileId: string): Promise<ClientSocket> => new Promise((resolve, reject) => {
  const socket = connect(`http://localhost:${port}`, { auth: { profileId }, transports: ['websocket'], forceNew: true });
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
});

type Ack = { ok: true; data: any } | { ok: false; error: string };
const send = (socket: ClientSocket, event: string, data?: unknown): Promise<Ack> =>
  new Promise(resolve => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'TIMEOUT' }), 3000);
    const cb = (res: Ack) => { clearTimeout(timer); resolve(res); };
    if (data === undefined) socket.emit(event, cb); else socket.emit(event, data, cb);
  });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Everything a client is told, in order. */
function listen(socket: ClientSocket) {
  const states: any[] = [], nudged: any[] = [], kicked: any[] = [], offers: any[] = [];
  socket.on('spy:state', (p: any) => states.push(p));
  socket.on('spy:nudged', (p: any) => nudged.push(p));
  socket.on('spy:kicked', (p: any) => kicked.push(p));
  socket.on('spy:voice-offer', (p: any) => offers.push(p));
  return { states, nudged, kicked, offers, last: () => states[states.length - 1] };
}

/** A watcher's state carries no card: nothing that says where, who plays what, or who the spy is. */
function assertNoSecrets(state: any, m: import('./services/spyfallService.js').SpyfallMatch, phase: string) {
  assert.equal(state.amSpectator, true, `${phase}: not told they are watching`);
  assert.equal(state.amSpy, false, `${phase}: amSpy`);
  assert.equal(state.myLocation, null, `${phase}: myLocation`);
  assert.equal(state.myLocationEmoji, null, `${phase}: myLocationEmoji`);
  assert.equal(state.myRole, null, `${phase}: myRole`);
  if (state.status === 'play' || state.status === 'voting') {
    assert.equal(state.reveal, null, `${phase}: the reveal went out mid-round`);
    const { locations: _public, ...rest } = state;
    const wire = JSON.stringify(rest);
    const loc = SPYFALL_LOCATIONS[m.locationIdx!]!;
    assert.ok(!wire.includes(loc.name), `${phase}: the location is on the wire to a watcher`);
    for (const p of m.players) if (p.role) assert.ok(!wire.includes(p.role), `${phase}: a role is on the wire to a watcher`);
    assert.ok(!/isSpy|spyId|locationIdx/.test(wire), `${phase}: a secret field is on the wire to a watcher`);
  }
}

async function table(people: ClientSocket[], nicks: string[]) {
  const made = await send(people[0]!, 'spy:create', { nickname: nicks[0], rounds: 2, discussSeconds: 120 });
  assert.ok(made.ok, JSON.stringify(made));
  const room = (made as any).data;
  for (let i = 1; i < people.length; i++) assert.ok((await send(people[i]!, 'spy:join', { code: room.code, nickname: nicks[i] })).ok);
  return room as { id: string; code: string };
}

test('a watcher is sent every state and never a card; whatever they send is refused', { skip }, async () => {
  const [a, b, c, d, eye] = await Promise.all([open(A), open(B), open(C), open(D), open(EYE)]);
  const [la, lb, , , le] = [a, b, c, d, eye].map(listen);
  try {
    const room = await table([a, b, c, d], ['Alice', 'Bob', 'Carol', 'Dave']);
    const watched = await send(eye, 'spy:spectate', { code: room.code, nickname: 'Eye' });
    assert.ok(watched.ok, JSON.stringify(watched));
    assert.equal((watched as any).data.amSpectator, true);
    await sleep(80);
    assert.equal(la.last().spectators.length, 1, 'the players were not shown their audience');
    assert.equal(la.last().spectators[0].avatar, '🕵️', 'a watcher was shown without their face');
    assert.equal(la.last().players[0].avatar, '🕵️', 'a player was shown without their face');
    assert.equal(la.last().hostId, A);
    const list = await send(eye, 'spy:watch_list');
    assert.ok(list.ok && (list as any).data.some((w: any) => w.id === room.id && w.status === 'waiting' && w.spectatorCount === 1));

    assert.equal((await send(eye, 'spy:start', { matchId: room.id })).ok, false, 'a watcher started the game');
    assert.ok((await send(a, 'spy:start', { matchId: room.id })).ok);
    await sleep(80);
    const m = V.getMatch(room.id)!;
    const spy = m.players.find(p => p.isSpy)!.userId;
    const town = m.players.find(p => !p.isSpy)!.userId;
    assert.equal(le.last().status, 'play', 'the watcher was not sent the round');
    assertNoSecrets(le.last(), m, 'discussion');
    for (const l of [la, lb]) assert.ok(l.last().amSpy || l.last().myLocation, 'a player was not dealt their card');

    for (const [event, data] of [
      ['spy:begin_vote', { matchId: room.id }],
      ['spy:accuse', { matchId: room.id, targetId: spy }],
      ['spy:guess', { matchId: room.id, location: 'x' }],
      ['spy:next', { matchId: room.id }],
      ['spy:transfer_host', { matchId: room.id, targetUserId: B }],
      ['spy:kick', { matchId: room.id, targetUserId: B }],
      ['spy:nudge', { matchId: room.id, targetUserId: B }],
    ] as const) assert.equal((await send(eye, event, data)).ok, false, `a watcher's ${event} was accepted`);

    // An accusation: the watcher sees it, is not on the jury, and is sent no card while it is live.
    const accuser = m.players.find(p => p.userId !== spy)!;
    const accuserSock = { [A]: a, [B]: b, [C]: c, [D]: d }[accuser.userId]!;
    assert.ok((await send(accuserSock, 'spy:accuse', { matchId: room.id, targetId: spy })).ok);
    await sleep(60);
    assert.ok(le.last().accusation, 'the watcher was not shown the accusation');
    assert.equal((await send(eye, 'spy:accuse_respond', { matchId: room.id, agree: true })).ok, false, 'a watcher sat on the jury');
    assertNoSecrets(le.last(), m, 'accusation');
    for (const [id, s] of [[A, a], [B, b], [C, c], [D, d]] as const) if (id !== accuser.userId && id !== spy) await send(s, 'spy:accuse_respond', { matchId: room.id, agree: false });
    await sleep(60);
    assert.equal(le.last().accusation, null);

    assert.ok((await send(a, 'spy:begin_vote', { matchId: room.id })).ok);
    await sleep(60);
    assertNoSecrets(le.last(), m, 'voting');
    assert.equal((await send(eye, 'spy:vote', { matchId: room.id, targetId: spy })).ok, false, 'a watcher voted');
    for (const [id, s] of [[A, a], [B, b], [C, c], [D, d]] as const) await send(s, 'spy:vote', { matchId: room.id, targetId: id === spy ? town : spy });
    await sleep(80);
    assert.equal(le.last().status, 'reveal');
    assert.equal(le.last().reveal.spyId, spy, 'the watcher was not shown the round’s own reveal');
    assert.deepEqual(le.last().reveal, la.last().reveal);
  } finally { for (const s of [a, b, c, d, eye]) s.disconnect(); await sleep(50); }
});

test('waking up reaches the phone, once per cooldown; removing sends the watcher away for good', { skip }, async () => {
  const [a, b, c, eye] = await Promise.all([open(A), open(B), open(C), open(EYE)]);
  const [, lb, , le] = [a, b, c, eye].map(listen);
  try {
    const room = await table([a, b, c], ['Alice', 'Bob', 'Carol']);
    assert.ok((await send(eye, 'spy:spectate', { code: room.code, nickname: 'Eye' })).ok);

    assert.ok((await send(a, 'spy:nudge', { matchId: room.id, targetUserId: B })).ok);
    await sleep(60);
    assert.deepEqual(lb.nudged, [{ from: 'Alice' }]);
    const again = await send(a, 'spy:nudge', { matchId: room.id, targetUserId: B });
    assert.equal(again.ok, false);
    assert.equal((again as any).error, 'cooldown');
    assert.equal((await send(a, 'spy:nudge', { matchId: room.id, targetUserId: EYE })).ok, false, 'a watcher was woken');

    assert.equal((await send(b, 'spy:kick', { matchId: room.id, targetUserId: EYE })).ok, false, 'a guest removed somebody');
    assert.ok((await send(a, 'spy:kick', { matchId: room.id, targetUserId: EYE })).ok);
    await sleep(60);
    assert.deepEqual(le.kicked, [{ by: 'host' }]);
    assert.equal((await send(eye, 'spy:spectate', { code: room.code, nickname: 'Eye' })).ok, false, 'the removed watcher came back');
    assert.equal((await send(eye, 'spy:join', { code: room.code, nickname: 'Eye' })).ok, false, 'the removed watcher took a seat');

    // The host hands the table over; the new host is shown everywhere.
    assert.ok((await send(a, 'spy:transfer_host', { matchId: room.id, targetUserId: C })).ok);
    await sleep(60);
    assert.equal(lb.last().hostId, C);
  } finally { for (const s of [a, b, c, eye]) s.disconnect(); await sleep(50); }
});

test('the table closing tells the watcher; the host walking out of the lobby does not close it', { skip }, async () => {
  const [a, b, eye, eye2] = await Promise.all([open(A), open(B), open(EYE), open(EYE2)]);
  const [, lb, le, le2] = [a, b, eye, eye2].map(listen);
  try {
    // The host leaves a lobby: it passes on and stays open.
    const room = await table([a, b], ['Alice', 'Bob']);
    assert.ok((await send(eye, 'spy:spectate', { code: room.code, nickname: 'Eye' })).ok);
    assert.ok((await send(a, 'spy:leave', { matchId: room.id })).ok);
    await sleep(60);
    assert.equal(lb.last().hostId, B, 'the table was not passed on');
    assert.equal(lb.last().status, 'waiting', 'the host walking out closed the lobby');
    assert.equal(le.last().hostId, B);
    // The last player walks out: the watcher is told it is over.
    assert.ok((await send(b, 'spy:leave', { matchId: room.id })).ok);
    await sleep(60);
    assert.equal(le.last().status, 'finished');
    assert.equal(le.last().dissolved, true, 'the watcher was left looking at a table that is gone');

    // A watcher who drops is gone from the players' eye.
    const room2 = await table([a, b], ['Alice', 'Bob']);
    assert.ok((await send(eye2, 'spy:spectate', { code: room2.code, nickname: 'Eye2' })).ok);
    await sleep(60);
    assert.equal(lb.last().spectators.length, 1);
    eye2.disconnect();
    await sleep(80);
    assert.equal(lb.last().spectators.length, 0, 'a dropped watcher was still shown');
    assert.equal(le2.kicked.length, 0);
  } finally { for (const s of [a, b, eye, eye2]) s.disconnect(); await sleep(50); }
});

test('the spy walking out mid-round ends the round for the rest, who are shown who it was', { skip }, async () => {
  const [a, b, c, d, eye] = await Promise.all([open(A), open(B), open(C), open(D), open(EYE)]);
  const ls = [a, b, c, d, eye].map(listen);
  const socks: Record<string, ClientSocket> = { [A]: a, [B]: b, [C]: c, [D]: d };
  try {
    const room = await table([a, b, c, d], ['Alice', 'Bob', 'Carol', 'Dave']);
    assert.ok((await send(eye, 'spy:spectate', { code: room.code, nickname: 'Eye' })).ok);
    assert.ok((await send(a, 'spy:start', { matchId: room.id })).ok);
    await sleep(60);
    const spy = V.getMatch(room.id)!.players.find(p => p.isSpy)!.userId;
    assert.ok((await send(socks[spy]!, 'spy:leave', { matchId: room.id })).ok);
    await sleep(80);
    const le = ls[4]!;
    assert.equal(le.last().status, 'reveal');
    assert.equal(le.last().reveal.outcome, 'spy_left');
    assert.equal(le.last().reveal.spyId, spy);
    assert.equal(le.last().players.length, 3);
  } finally { for (const s of [a, b, c, d, eye]) s.disconnect(); await sleep(50); }
});

test('the old mesh voice: a watcher can neither join it nor reach a player through it', { skip }, async () => {
  const [a, b, c, eye] = await Promise.all([open(A), open(B), open(C), open(EYE)]);
  const [, lb] = [a, b, c, eye].map(listen);
  try {
    const room = await table([a, b, c], ['Alice', 'Bob', 'Carol']);
    assert.ok((await send(eye, 'spy:spectate', { code: room.code, nickname: 'Eye' })).ok);
    assert.ok((await send(a, 'spy:voice-join', { matchId: room.id })).ok);
    assert.ok((await send(b, 'spy:voice-join', { matchId: room.id })).ok);
    assert.equal((await send(eye, 'spy:voice-join', { matchId: room.id })).ok, false, 'a watcher joined the mesh');
    // A player in the mesh still reaches another.
    a.emit('spy:voice-offer', { to: b.id, sdp: { type: 'offer', sdp: 'x' } });
    await sleep(60);
    assert.equal(lb.offers.length, 1, 'the mesh no longer relays between players');
    // The watcher, sending straight to a player's socket, does not.
    eye.emit('spy:voice-offer', { to: b.id, sdp: { type: 'offer', sdp: 'x' } });
    eye.emit('spy:voice-ice', { to: b.id, candidate: {} });
    await sleep(60);
    assert.equal(lb.offers.length, 1, 'a watcher’s offer reached a player — they could be heard');
  } finally { for (const s of [a, b, c, eye]) s.disconnect(); await sleep(50); }
});
