/**
 * Codenames — the table on the wire, with a real server, real clients and a real database (for how people
 * look and whether they are staff).
 *
 * The service tests cover the rules. What they cannot see is what actually goes down a watcher's socket:
 * every payload a watcher is sent is collected here and searched for the key, in the lobby, in play and
 * at the end. And the rest of what a table has: a watcher cannot act, removing somebody tells them,
 * waking somebody up reaches them (once in a while), and a table closing tells the watcher.
 *
 *   CODENAMES_TABLE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/codenames.table.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.CODENAMES_TABLE_TEST_DATABASE_URL;
const skip = url ? false : 'set CODENAMES_TABLE_TEST_DATABASE_URL to run the Codenames table socket tests';
if (url) process.env.DATABASE_URL = url;

type Cn = typeof import('./codenames.js');
type Db = typeof import('./db.js');
type Svc = typeof import('./services/codenamesService.js');

let C: Cn, db: Db, S: Svc;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'cnte_alice', B = 'cnte_bob', Cc = 'cnte_carol', D = 'cnte_dave', E = 'cnte_eve', F = 'cnte_frank';

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  C = await import('./codenames.js');
  S = await import('./services/codenamesService.js');
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [Cc, 'Carol'], [D, 'Dave'], [E, 'Eve'], [F, 'Frank']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🙂', ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    C.registerCodenamesHandlers(server as never, socket as never);
    // What socket.ts does on every disconnect.
    socket.on('disconnect', () => C.handleCodenamesDisconnect(server as never, socket.id));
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
  await db.sql`DELETE FROM players WHERE id LIKE 'cnte\\_%'`;
}

const open = (profileId?: string): Promise<ClientSocket> => new Promise((resolve, reject) => {
  const socket = connect(`http://localhost:${port}`, { auth: profileId ? { profileId } : {}, transports: ['websocket'], forceNew: true });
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

/** Everything a client is told, in order — every event, not just the state. */
function listen(socket: ClientSocket) {
  const states: any[] = [], all: Array<{ event: string; payload: unknown }> = [], kicked: any[] = [], nudged: any[] = [];
  socket.on('cn:state', (p: any) => states.push(p));
  socket.on('cn:kicked', (p: any) => kicked.push(p));
  socket.on('cn:nudged', (p: any) => nudged.push(p));
  socket.onAny((event: string, payload: unknown) => all.push({ event, payload }));
  return { states, all, kicked, nudged, last: () => states[states.length - 1] };
}

/** Face-down cards whose colour a state gives away. */
const leaks = (state: any): number => (state?.board ?? []).filter((c: any) => !c.revealed && c.color !== null && c.color !== undefined).length;

/** A table of four (Alice and Bob spymasters of teams 0 and 1; Carol and Dave their operatives). */
async function tableOfFour(a: ClientSocket, b: ClientSocket, c: ClientSocket, d: ClientSocket) {
  const room = ((await send(a, 'cn:create', { nickname: 'Alice' })) as any).data;
  for (const [s, n] of [[b, 'Bob'], [c, 'Carol'], [d, 'Dave']] as const) assert.ok((await send(s, 'cn:join', { code: room.code, nickname: n })).ok);
  assert.ok((await send(a, 'cn:spymaster', { matchId: room.id })).ok);
  assert.ok((await send(b, 'cn:spymaster', { matchId: room.id })).ok);
  return room;
}

test('a watcher sees the board as an operative does — never the key, in any payload — and cannot act', { skip }, async () => {
  const [a, b, c, d, e] = await Promise.all([open(A), open(B), open(Cc), open(D), open(E)]);
  const la = listen(a), lc = listen(c), le = listen(e);
  try {
    const room = await tableOfFour(a, b, c, d);
    assert.equal((await send(e, 'cn:spectate', { code: 'NOSUCH' })).ok, false);
    const listed = await send(e, 'cn:watch_list');
    assert.ok((listed as any).data.some((r: any) => r.id === room.id && r.status === 'waiting' && r.playerCount === 4));

    const watching = await send(e, 'cn:spectate', { code: room.code.toLowerCase(), nickname: 'Eve' });
    assert.ok(watching.ok, (watching as any).error);
    const seen = (watching as any).data;
    assert.equal(seen.amSpectator, true);
    assert.equal(seen.players.length, 4, 'a watcher was counted as a player');
    assert.equal(seen.players[0].avatar, '🙂', 'how the players look was not sent');
    assert.ok(!JSON.stringify(seen).includes('socketId'));
    await sleep(80);
    assert.deepEqual(la.last().spectators.map((w: any) => w.userId), [E], 'the players were not told somebody is watching');

    // In the lobby a watcher has no say.
    assert.equal((await send(e, 'cn:switch_team', { matchId: room.id })).ok, false);
    assert.equal((await send(e, 'cn:spymaster', { matchId: room.id })).ok, false);
    assert.equal((await send(e, 'cn:start', { matchId: room.id })).ok, false);

    assert.ok((await send(a, 'cn:start', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(le.last().status, 'play');
    assert.equal(leaks(la.last()), 25, 'the spymaster was not given the key');
    assert.equal(leaks(le.last()), 0, 'the key was sent to a watcher');
    assert.deepEqual(le.last().board, lc.last().board, 'a watcher sees something an operative does not');

    // A watcher cannot give the clue, guess or pass.
    const turn = la.last().turnTeam as 0 | 1;
    const [sm, op] = turn === 0 ? [a, c] : [b, d];
    assert.equal((await send(e, 'cn:clue', { matchId: room.id, word: 'x', number: 1 })).ok, false);
    assert.ok((await send(sm, 'cn:clue', { matchId: room.id, word: 'ზღვა', number: 1 })).ok);
    assert.equal((await send(e, 'cn:guess', { matchId: room.id, index: 0 })).ok, false);
    assert.equal((await send(e, 'cn:pass', { matchId: room.id })).ok, false);
    await sleep(80);
    assert.ok(le.last().board.every((x: any) => !x.revealed), 'a watcher turned a card');
    assert.equal(le.last().clue.word, 'ზღვა', 'the watcher was not shown the clue');

    // An operative turns a neutral card: the watcher sees that one colour, still nothing face down.
    // Alice is a spymaster: her screen has the whole key, whichever team is up.
    const smState = la.last();
    const neutral = smState.board.findIndex((x: any) => x.color === 2);
    assert.ok((await send(op, 'cn:guess', { matchId: room.id, index: neutral })).ok);
    await sleep(100);
    assert.equal(le.last().board[neutral].color, 2);
    assert.equal(leaks(le.last()), 0, 'the key was sent to a watcher after a guess');

    // The assassin ends it; now (and only now) the board is open to everyone.
    const turn2 = le.last().turnTeam as 0 | 1;
    const [sm2, op2] = turn2 === 0 ? [a, c] : [b, d];
    assert.ok((await send(sm2, 'cn:clue', { matchId: room.id, word: 'მთა', number: 1 })).ok);
    const assassin = smState.board.findIndex((x: any) => x.color === 3);
    assert.ok((await send(op2, 'cn:guess', { matchId: room.id, index: assassin })).ok);
    await sleep(100);
    assert.equal(le.last().status, 'finished');
    assert.equal(le.last().board.filter((x: any) => x.color === null).length, 0);

    // Every payload the watcher was sent while the game was on: not one face-down colour in any of them.
    const before = le.all.filter(x => (x.payload as any)?.status !== 'finished');
    assert.ok(before.length >= 3);
    for (const x of before) assert.equal(leaks(x.payload), 0, `the key was in a watcher's ${x.event}`);
    assert.equal((await send(e, 'cn:rematch', { matchId: room.id })).ok, false);
  } finally { for (const s of [a, b, c, d, e]) s.close(); }
});

test('removing somebody tells them and keeps them out; waking somebody up reaches them, once in a while', { skip }, async () => {
  const [a, b, c, d, e, f] = await Promise.all([open(A), open(B), open(Cc), open(D), open(E), open(F)]);
  const lb = listen(b), le = listen(e), lf = listen(f);
  try {
    const room = await tableOfFour(a, b, c, d);
    assert.ok((await send(f, 'cn:join', { code: room.code, nickname: 'Frank' })).ok);
    assert.ok((await send(e, 'cn:spectate', { code: room.code })).ok);

    // wake up
    assert.equal((await send(e, 'cn:nudge', { matchId: room.id, targetUserId: B })).ok, false, 'a watcher woke a player');
    assert.ok((await send(a, 'cn:nudge', { matchId: room.id, targetUserId: B })).ok);
    const again = await send(a, 'cn:nudge', { matchId: room.id, targetUserId: B });
    assert.equal(again.ok, false);
    assert.equal((again as any).error, 'cooldown');
    await sleep(80);
    assert.deepEqual(lb.nudged, [{ from: 'Alice' }]);

    // only the host (or staff) removes
    assert.equal((await send(c, 'cn:kick', { matchId: room.id, targetUserId: F })).ok, false);
    assert.ok((await send(a, 'cn:start', { matchId: room.id })).ok);
    assert.ok((await send(a, 'cn:kick', { matchId: room.id, targetUserId: F })).ok);
    await sleep(100);
    assert.deepEqual(lf.kicked, [{ by: 'host' }]);
    assert.equal(lb.last().status, 'play', 'removing one operative ended the game');
    assert.equal(lb.last().players.length, 4);
    assert.ok((await send(a, 'cn:kick', { matchId: room.id, targetUserId: E })).ok);
    await sleep(80);
    assert.deepEqual(le.kicked, [{ by: 'host' }]);
    assert.equal(lb.last().spectators.length, 0);
    assert.equal((await send(e, 'cn:spectate', { code: room.code })).ok, false, 'a removed watcher came back');

    // hand the table over
    assert.equal((await send(b, 'cn:transfer_host', { matchId: room.id, targetUserId: Cc })).ok, false);
    assert.ok((await send(a, 'cn:transfer_host', { matchId: room.id, targetUserId: Cc })).ok);
    await sleep(80);
    assert.equal(lb.last().hostId, Cc);
  } finally { for (const s of [a, b, c, d, e, f]) s.close(); }
});

test('players walking out: the game goes on while it can, then ends as dissolved — and the watcher is told', { skip }, async () => {
  const [a, b, c, d, e] = await Promise.all([open(A), open(B), open(Cc), open(D), open(E)]);
  const lc = listen(c), le = listen(e);
  try {
    const room = await tableOfFour(a, b, c, d);
    assert.ok((await send(e, 'cn:spectate', { code: room.code })).ok);
    // The host leaving the lobby does not close it.
    assert.ok((await send(a, 'cn:leave', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(lc.last().status, 'waiting');
    assert.equal(lc.last().hostId, B, 'the table was not handed on');
    // Alice sits down again (the table balances the teams); each team needs its spymaster again.
    assert.ok((await send(a, 'cn:join', { code: room.code, nickname: 'Alice' })).ok);
    await sleep(80);
    const now = lc.last();
    const team0 = now.players.filter((p: any) => p.team === 0), team1 = now.players.filter((p: any) => p.team === 1);
    assert.ok(team0.length >= 2 && team1.length >= 2);
    for (const t of [team0, team1]) if (!t.some((p: any) => p.isSpymaster)) {
      const sock = { [A]: a, [B]: b, [Cc]: c, [D]: d }[t[0].userId]!;
      assert.ok((await send(sock, 'cn:spymaster', { matchId: room.id })).ok);
    }
    assert.ok((await send(b, 'cn:start', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(le.last().status, 'play');

    // Somebody whose team would be left with one player walks out: nobody can play that team any more.
    const leaver = now.players.find((p: any) => p.userId !== B && p.team === now.players.find((q: any) => q.userId === B).team);
    const sock = { [A]: a, [Cc]: c, [D]: d }[leaver.userId]!;
    assert.ok((await send(sock, 'cn:leave', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(le.last().status, 'finished');
    assert.equal(le.last().dissolved, true, 'the watcher was not told the game is over');
    assert.equal(lc.last().dissolved, true);

    // The rest get up; the table closes for good and the watcher's resume finds nothing.
    for (const s of [a, b, c, d]) await send(s, 'cn:leave', { matchId: room.id });
    await sleep(80);
    assert.equal(le.last().dissolved, true);
    assert.equal(((await send(e, 'cn:resume')) as any).data, null, 'a watcher was put back into a table that is over');
  } finally { for (const s of [a, b, c, d, e]) s.close(); }
});

test('the last player leaving a lobby tells the watcher; a watcher whose phone drops is no longer watching', { skip }, async () => {
  const [a, e, f] = await Promise.all([open(A), open(E), open(F)]);
  const la = listen(a), le = listen(e);
  try {
    const room = ((await send(a, 'cn:create', { nickname: 'Alice' })) as any).data;
    assert.ok((await send(f, 'cn:spectate', { code: room.code })).ok);
    assert.ok((await send(e, 'cn:spectate', { code: room.code })).ok);
    await sleep(80);
    assert.equal(la.last().spectators.length, 2);
    f.close();
    await sleep(150);
    assert.deepEqual(la.last().spectators.map((w: any) => w.userId), [E], 'the players were not told the watcher went');
    assert.ok((await send(a, 'cn:leave', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(le.last().status, 'finished');
    assert.equal(le.last().dissolved, true, 'a watcher was left looking at a table that is gone');
    assert.ok((await send(e, 'cn:leave', { matchId: room.id })).ok);
    assert.equal(S.getMatch(room.id), null, 'an empty table was kept');
  } finally { a.close(); e.close(); f.close(); }
});
