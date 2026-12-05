/**
 * რა? სად? როდის? — the table, on the wire: real socket.io clients against the real handlers and a real database
 * (the look of a player comes from their profile).
 *
 * The service tests cover the rules. These prove what reaches each phone: that a watcher is sent the state but
 * never a team's answer or the right one before the reveal, cannot act, that removing somebody tells them, that
 * waking somebody up reaches them (and not twice in a row), and that a closing table tells its watchers.
 *
 *   WWW_TABLE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/www.table.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.WWW_TABLE_TEST_DATABASE_URL;
const skip = url ? false : 'set WWW_TABLE_TEST_DATABASE_URL to run the რა? სად? როდის? socket tests';
if (url) process.env.DATABASE_URL = url;

type Www = typeof import('./www.js');
type Db = typeof import('./db.js');
type Svc = typeof import('./services/wwwService.js');

let W: Www, db: Db, S: Svc;
let http: HttpServer;
let server: Server;
let port: number;

const H = 'wwte_host', A = 'wwte_alice', B = 'wwte_bob', E = 'wwte_eye';

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  W = await import('./www.js');
  S = await import('./services/wwwService.js');
  await clean();
  for (const [id, name, avatar] of [[H, 'Host', '🎩'], [A, 'Alice', '🦊'], [B, 'Bob', '🐻'], [E, 'Eye', '👁']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, ${avatar}, ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    W.registerWWWHandlers(server as never, socket as never);
    // What socket.ts does on every disconnect.
    socket.on('disconnect', () => W.handleWWWDisconnect(server as never, socket.id));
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
  await db.sql`DELETE FROM players WHERE id LIKE 'wwte\\_%'`;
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

/** Everything a client is told, in order — and all of it as text, to look for leaks. */
function listen(socket: ClientSocket) {
  const states: any[] = [], chats: any[] = [], kicked: any[] = [], nudged: any[] = [];
  let raw = '';
  socket.onAny((event: string, ...args: unknown[]) => { if (event.startsWith('www:')) raw += `${event} ${JSON.stringify(args)}\n`; });
  socket.on('www:state', (p: any) => states.push(p));
  socket.on('www:chat', (p: any) => chats.push(p));
  socket.on('www:kicked', (p: any) => kicked.push(p));
  socket.on('www:nudged', (p: any) => nudged.push(p));
  return { states, chats, kicked, nudged, last: () => states[states.length - 1], raw: () => raw };
}

test('a watcher is sent the table, never a secret, cannot act, and is told when it closes', { skip }, async () => {
  const [h, a, b, e] = await Promise.all([open(H), open(A), open(B), open(E)]);
  const lh = listen(h), la = listen(a), le = listen(e);
  try {
    const made = await send(h, 'www:create', { nickname: 'Host' });
    assert.ok(made.ok);
    const room = (made as any).data;
    assert.equal(room.players[H].avatar, '🎩', 'the host\'s look was not taken from the profile');
    assert.ok((await send(a, 'www:join', { code: room.code, nickname: 'Alice' })).ok);
    assert.ok((await send(b, 'www:join', { code: room.code, nickname: 'Bob' })).ok);

    // The old matchId-based spectate is gone; the kit's code-based one sits the watcher down.
    const watched = await send(e, 'www:spectate', { code: room.code, nickname: 'Eye' });
    assert.ok(watched.ok, JSON.stringify(watched));
    assert.equal((watched as any).data.amSpectator, true);
    await sleep(80);
    assert.deepEqual(lh.last().spectators.map((s: any) => s.userId), [E], 'the host was not shown the watcher');
    assert.equal(lh.last().spectators[0].avatar, '👁');
    assert.equal(Object.keys(lh.last().players).length, 3, 'the watcher was seated');

    const list = await send(e, 'www:watch_list');
    assert.ok(list.ok);
    const item = (list as any).data.find((x: any) => x.id === room.id);
    assert.equal(item.spectatorCount, 1);
    assert.equal(item.hostName, 'Host');

    assert.equal((await send(e, 'www:start', { matchId: room.id })).ok, false, 'a watcher started the game');
    assert.ok((await send(h, 'www:start', { matchId: room.id })).ok);
    await sleep(60);
    const q = S.getMatch(room.id)!.questions[0]!;
    assert.equal(le.last().status, 'question');
    assert.equal(le.last().currentQuestion.questionText, q.questionText);
    assert.equal(le.last().currentQuestion.correctAnswer, '');
    assert.equal(lh.last().currentQuestion.correctAnswer, q.correctAnswer);

    assert.ok((await send(h, 'www:advance_discussion', { matchId: room.id })).ok);
    await sleep(40);
    // Alice is A's captain, Bob B's.
    assert.equal((await send(e, 'www:submit_answer', { matchId: room.id, answerText: 'EYE-GUESS' })).ok, false);
    assert.ok((await send(a, 'www:submit_answer', { matchId: room.id, answerText: 'ALICE-SECRET' })).ok);
    await send(a, 'www:chat', { matchId: room.id, text: 'TEAM-A-WHISPER' });
    assert.equal((await send(e, 'www:chat', { matchId: room.id, text: 'eye talks' })).ok, false, 'a watcher wrote in the chat');
    await send(h, 'www:chat', { matchId: room.id, text: 'HOST-TO-ALL' });
    await sleep(80);
    assert.ok(la.raw().includes('ALICE-SECRET'));
    assert.ok(!le.raw().includes('ALICE-SECRET'), 'a watcher was sent a team\'s answer before the reveal');
    assert.ok(!le.raw().includes('TEAM-A-WHISPER'), 'a watcher was sent a team\'s chat');
    assert.ok(le.chats.some(c => c.text === 'HOST-TO-ALL'), 'the host\'s broadcast did not reach the watcher');
    if (q.correctAnswer.length > 3) assert.ok(!le.raw().includes(q.correctAnswer), 'a watcher was sent the right answer mid-discussion');

    assert.ok((await send(b, 'www:submit_answer', { matchId: room.id, answerText: 'BOB-ANSWER' })).ok);
    await sleep(40);
    assert.equal((await send(e, 'www:judge', { matchId: room.id, teamId: 'team_a', isCorrect: true })).ok, false);
    assert.ok((await send(h, 'www:judge', { matchId: room.id, teamId: 'team_a', isCorrect: true })).ok);
    assert.ok((await send(h, 'www:judge', { matchId: room.id, teamId: 'team_b', isCorrect: false })).ok);
    await sleep(60);
    assert.equal(le.last().status, 'round_result');
    assert.equal(le.last().answers.team_a.answerText, 'ALICE-SECRET', 'the reveal did not reach the watcher');

    // The mesh voice turns a watcher away.
    assert.equal((await send(e, 'www:voice-join', { matchId: room.id })).ok, false, 'a watcher joined the mesh voice');

    // The host walks out: the game ends for everybody, the watcher included.
    assert.ok((await send(h, 'www:leave', { matchId: room.id })).ok);
    await sleep(80);
    assert.equal(le.last().status, 'finished');
    assert.equal(le.last().dissolved, true, 'the watcher was not told the table closed');
    assert.equal(la.last().dissolved, true);
  } finally {
    for (const s of [h, a, b, e]) s.disconnect();
  }
});

test('kick tells the removed; wake-up reaches the woken, and not twice in a row', { skip }, async () => {
  const [h, a, b, e] = await Promise.all([open(H), open(A), open(B), open(E)]);
  const la = listen(a), lb = listen(b), le = listen(e), lh = listen(h);
  try {
    const room = ((await send(h, 'www:create', { nickname: 'Host' })) as any).data;
    await send(a, 'www:join', { code: room.code, nickname: 'Alice' });
    await send(b, 'www:join', { code: room.code, nickname: 'Bob' });
    await send(e, 'www:spectate', { code: room.code, nickname: 'Eye' });

    // Wake-up: participants (the host included) only.
    assert.ok((await send(a, 'www:nudge', { matchId: room.id, targetUserId: H })).ok);
    const again = await send(a, 'www:nudge', { matchId: room.id, targetUserId: H });
    assert.equal(again.ok, false);
    assert.equal((again as any).error, 'cooldown');
    assert.equal((await send(e, 'www:nudge', { matchId: room.id, targetUserId: A })).ok, false, 'a watcher woke a player');
    await sleep(60);
    assert.equal(lh.nudged.length, 1);
    assert.equal(lh.nudged[0].from, 'Alice');

    // Only the host (or staff) removes people.
    assert.equal((await send(a, 'www:kick', { matchId: room.id, targetUserId: B })).ok, false, 'a player removed somebody');
    assert.ok((await send(h, 'www:kick', { matchId: room.id, targetUserId: E })).ok);
    await sleep(60);
    assert.deepEqual(le.kicked, [{ by: 'host' }]);
    assert.equal((await send(e, 'www:spectate', { code: room.code, nickname: 'Eye' })).ok, false, 'the removed came back to watch');
    assert.equal((await send(e, 'www:join', { code: room.code, nickname: 'Eye' })).ok, false, 'the removed came back to play');

    // A captain removed mid-game: B is empty — the game ends for the rest.
    await send(h, 'www:start', { matchId: room.id });
    assert.ok((await send(h, 'www:kick', { matchId: room.id, targetUserId: B })).ok);
    await sleep(60);
    assert.deepEqual(lb.kicked, [{ by: 'host' }]);
    assert.equal(la.last().status, 'finished');
    assert.equal(la.last().endReason, 'team_empty');
  } finally {
    for (const s of [h, a, b, e]) s.disconnect();
  }
});

test('a watcher who drops is gone; one table at a time; the host hands over to a watcher', { skip }, async () => {
  const [h, a, b] = await Promise.all([open(H), open(A), open(B)]);
  let e = await open(E);
  const lh = listen(h);
  try {
    const room = ((await send(h, 'www:create', { nickname: 'Host' })) as any).data;
    await send(a, 'www:join', { code: room.code, nickname: 'Alice' });
    await send(b, 'www:join', { code: room.code, nickname: 'Bob' });
    await send(e, 'www:spectate', { code: room.code, nickname: 'Eye' });
    await sleep(60);
    assert.equal(lh.last().spectators.length, 1);
    e.disconnect();
    await sleep(100);
    assert.equal(lh.last().spectators.length, 0, 'a watcher who dropped is still shown');

    // Back: sits down again (the client does this from its resume handler).
    e = await open(E);
    const le = listen(e);
    assert.equal(((await send(e, 'www:resume')) as any).data, null);
    assert.ok((await send(e, 'www:spectate', { code: room.code, nickname: 'Eye' })).ok);

    // Mid-game, the host hands the table to the watcher, who now reads the answers; the old host watches.
    await send(h, 'www:start', { matchId: room.id });
    assert.equal((await send(h, 'www:transfer_host', { matchId: room.id, targetUserId: A })).ok, false, 'the answers were handed to a team mid-game');
    assert.ok((await send(h, 'www:transfer_host', { matchId: room.id, targetUserId: E })).ok);
    await sleep(60);
    const m = S.getMatch(room.id)!;
    assert.equal(le.last().hostId, E);
    assert.equal(le.last().amSpectator, false);
    assert.equal(le.last().currentQuestion.correctAnswer, m.questions[0]!.correctAnswer);
    assert.equal(lh.last().amSpectator, true);
    assert.equal(lh.last().currentQuestion.correctAnswer, '');

    // One table at a time: Alice creating another table stands her up from this one.
    const other = await send(a, 'www:create', { nickname: 'Alice' });
    assert.ok(other.ok);
    await sleep(60);
    assert.equal(S.getMatch(room.id)!.players[A], undefined, 'Alice is still at her first table');
    assert.equal(le.last().endReason, 'team_empty');
    await send(a, 'www:leave', { matchId: (other as any).data.id });
  } finally {
    for (const s of [h, a, b, e]) s.disconnect();
  }
});
