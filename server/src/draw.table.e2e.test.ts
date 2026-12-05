/**
 * დახაზე და გამოიცანი — the table over the wire: a real server, real socket.io clients, real profiles.
 *
 * The service tests cover the rules. These cover what only the wire shows: that somebody who sits down to watch
 * mid-turn is sent the drawing so far and the strokes after it, that nothing a watcher is sent ever has the word
 * in it, that a watcher's own strokes, guesses and choices go nowhere, that removing and waking up reach the right
 * phone, and that a watcher is told when the table closes.
 *
 *   DRAW_TABLE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/draw.table.e2e.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';

const url = process.env.DRAW_TABLE_TEST_DATABASE_URL;
const skip = url ? false : 'set DRAW_TABLE_TEST_DATABASE_URL to run the დახაზე და გამოიცანი socket tests';
if (url) process.env.DATABASE_URL = url;

type Draw = typeof import('./draw.js');
type Db = typeof import('./db.js');
type Svc = typeof import('./services/drawService.js');

let D: Draw, db: Db, S: Svc;
let http: HttpServer;
let server: Server;
let port: number;

const A = 'dte_alice', B = 'dte_bob', C = 'dte_carol', W = 'dte_watcher';

before(async () => {
  if (!url) return;
  db = await import('./db.js');
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  D = await import('./draw.js');
  S = await import('./services/drawService.js');
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [C, 'Carol'], [W, 'Wendy']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🦊', ${Date.now()}, ${Date.now()})`;
  }
  http = createServer();
  server = new Server(http, { cors: { origin: '*' } });
  server.use((socket, next) => {
    (socket.data as { profileId: string | null }).profileId = (socket.handshake.auth as { profileId?: string })?.profileId ?? null;
    next();
  });
  server.on('connection', socket => {
    D.registerDrawHandlers(server as never, socket as never);
    // What socket.ts does on every disconnect.
    socket.on('disconnect', () => D.handleDrawDisconnect(server as never, socket.id));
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
  await db.sql`DELETE FROM players WHERE id LIKE 'dte\\_%'`;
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

/** Everything a client is told, in order — and all of it as text, to look for the word in. */
function listen(socket: ClientSocket) {
  const states: any[] = [], segs: any[] = [], canvas: any[] = [], chat: any[] = [], clears: any[] = [], kicked: any[] = [], nudged: any[] = [];
  const all: string[] = [];
  socket.onAny((event: string, ...args: unknown[]) => { all.push(`${event} ${JSON.stringify(args)}`); });
  socket.on('draw:state', (p: any) => states.push(p));
  socket.on('draw:seg', (p: any) => segs.push(p));
  socket.on('draw:canvas', (p: any) => canvas.push(p));
  socket.on('draw:chat', (p: any) => chat.push(p));
  socket.on('draw:clear', (p: any) => clears.push(p));
  socket.on('draw:kicked', (p: any) => kicked.push(p));
  socket.on('draw:nudged', (p: any) => nudged.push(p));
  return { states, segs, canvas, chat, clears, kicked, nudged, all, last: () => states[states.length - 1] };
}

const seg = (x: number) => ({ x0: x, y0: 0.1, x1: x + 0.05, y1: 0.2, c: '#141414', w: 0.015 });
const sockFor = (id: string, map: Record<string, ClientSocket>) => map[id]!;

test('a watcher mid-turn gets the drawing and the strokes, never the word, and cannot act', { skip }, async () => {
  const [a, b, c, w] = await Promise.all([open(A), open(B), open(C), open(W)]);
  const la = listen(a), lb = listen(b), lc = listen(c), lw = listen(w);
  const by: Record<string, ClientSocket> = { [A]: a, [B]: b, [C]: c };
  try {
    const made = await send(a, 'draw:create', { nickname: 'Alice', rounds: 1, drawSeconds: 60 });
    assert.ok(made.ok);
    const room = (made as any).data;
    assert.equal(room.players[0].avatar, '🦊', 'the player\'s look was not taken from the profile');
    await send(b, 'draw:join', { code: room.code, nickname: 'Bob' });
    await send(c, 'draw:join', { code: room.code, nickname: 'Carol' });

    // In the lobby the table can be watched, and is in the watch list.
    const listed = await send(w, 'draw:watch_list');
    assert.ok((listed as any).data.some((r: any) => r.id === room.id && r.status === 'waiting' && r.playerCount === 3));

    assert.ok((await send(a, 'draw:start', { matchId: room.id })).ok);
    await sleep(80);
    const st = la.last();
    assert.equal(st.status, 'choosing');
    const drawerId: string = st.drawerId;
    const drawer = sockFor(drawerId, by);
    const ld = drawerId === A ? la : drawerId === B ? lb : lc;
    const choices: string[] = ld.last().myChoices;
    assert.equal(choices.length, 3);
    assert.ok((await send(drawer, 'draw:choose', { matchId: room.id, word: choices[1] })).ok);
    const word = choices[1]!;
    drawer.emit('draw:seg', { matchId: room.id, seg: seg(0.1) });
    drawer.emit('draw:seg', { matchId: room.id, seg: seg(0.2) });
    await sleep(100);

    // The watcher sits down mid-turn: the state (with the mask), and the two strokes so far.
    const watching = await send(w, 'draw:spectate', { code: room.code.toLowerCase(), nickname: 'Wendy' });
    assert.ok(watching.ok, (watching as any).error);
    const seen = (watching as any).data;
    assert.equal(seen.amSpectator, true);
    assert.equal(seen.players.length, 3, 'a watcher was seated');
    assert.equal(seen.myWord, null);
    assert.ok(seen.wordMask);
    await sleep(80);
    assert.equal(lw.canvas.length, 1, 'a watcher arriving mid-turn was not sent the drawing so far');
    assert.equal(lw.canvas[0].length, 2);
    assert.deepEqual(la.last().spectators.map((x: any) => x.userId), [W], 'the players were not told somebody is watching');

    // Live strokes reach the watcher.
    drawer.emit('draw:seg', { matchId: room.id, seg: seg(0.3) });
    drawer.emit('draw:clear', { matchId: room.id });
    await sleep(100);
    assert.equal(lw.segs.length, 1, 'a live stroke did not reach the watcher');
    assert.equal(lw.clears.length, 1);

    // The watcher acts: nothing happens.
    const others = [la, lb, lc].filter(l => l !== ld);
    const segsBefore = others.map(l => l.segs.length), clearsBefore = others.map(l => l.clears.length);
    w.emit('draw:seg', { matchId: room.id, seg: seg(0.9) });
    w.emit('draw:clear', { matchId: room.id });
    w.emit('draw:guess', { matchId: room.id, text: word });
    assert.equal((await send(w, 'draw:choose', { matchId: room.id, word })).ok, false);
    assert.equal((await send(w, 'draw:start', { matchId: room.id })).ok, false);
    assert.equal((await send(w, 'draw:nudge', { matchId: room.id, targetUserId: A })).ok, false, 'a watcher woke a player');
    assert.equal((await send(w, 'draw:kick', { matchId: room.id, targetUserId: B })).ok, false, 'a watcher removed a player');
    await sleep(120);
    assert.deepEqual(others.map(l => l.segs.length), segsBefore, 'a watcher\'s stroke reached the players');
    assert.deepEqual(others.map(l => l.clears.length), clearsBefore, 'a watcher cleared the canvas');
    assert.ok(!la.chat.some((x: any) => x.system), 'a watcher\'s guess was scored');
    assert.ok(la.last().players.every((p: any) => p.score === 0));

    // A player guesses it; the guessers' chat afterwards may give it away — the watcher is not sent it.
    const guesser = [A, B, C].find(id => id !== drawerId)!;
    const gs = sockFor(guesser, by);
    gs.emit('draw:guess', { matchId: room.id, text: word });
    await sleep(100);
    assert.ok(lw.chat.some((x: any) => x.system), 'the watcher was not told somebody guessed it');
    gs.emit('draw:guess', { matchId: room.id, text: `it was ${word}!` });
    drawer.emit('draw:guess', { matchId: room.id, text: 'nice one' });
    await sleep(100);
    assert.ok(ld.chat.some((x: any) => x.text === `it was ${word}!`), 'the drawer was not sent a guesser\'s chat');
    assert.ok(!lw.chat.some((x: any) => x.text === 'nice one'), 'the drawer\'s chat reached the watcher');

    // Not once, in anything the watcher was sent while the word was secret, was the word or a choice in it.
    for (const line of lw.all) {
      assert.ok(!line.includes(word), `the watcher was sent the word: ${line.slice(0, 120)}`);
      for (const ch of choices) assert.ok(!line.includes(ch), `the watcher was sent a choice: ${line.slice(0, 120)}`);
    }

    // The drawer walks out mid-drawing: the turn ends (the word is revealed to all), the game goes on.
    assert.ok((await send(drawer, 'draw:leave', { matchId: room.id })).ok);
    await sleep(100);
    const after = lw.last();
    assert.equal(after.status, 'turnend', 'the turn of a drawer who left went on');
    assert.equal(after.revealedWord, word);
    assert.equal(after.players.length, 2);
    assert.equal(after.dissolved, false);
    assert.ok(after.left.some((l: any) => l.userId === drawerId));
    if (drawerId === A) assert.notEqual(after.hostId, A, 'the host left and kept the table');
  } finally { a.close(); b.close(); c.close(); w.close(); }
});

test('removing sends draw:kicked; waking sends draw:nudged, with a cooldown', { skip }, async () => {
  const [a, b, c, w] = await Promise.all([open(A), open(B), open(C), open(W)]);
  const la = listen(a), lb = listen(b), lc = listen(c), lw = listen(w);
  try {
    const room = ((await send(a, 'draw:create', { nickname: 'Alice' })) as any).data;
    await send(b, 'draw:join', { code: room.code, nickname: 'Bob' });
    await send(c, 'draw:join', { code: room.code, nickname: 'Carol' });
    assert.ok((await send(w, 'draw:spectate', { code: room.code, nickname: 'Wendy' })).ok);

    assert.equal((await send(b, 'draw:nudge', { matchId: room.id, targetUserId: A })).ok, true);
    await sleep(80);
    assert.deepEqual(la.nudged, [{ from: 'Bob' }]);
    const again = await send(b, 'draw:nudge', { matchId: room.id, targetUserId: A });
    assert.equal(again.ok, false);
    assert.equal((again as any).error, 'cooldown');
    assert.equal((await send(a, 'draw:nudge', { matchId: room.id, targetUserId: W })).ok, false, 'a watcher was woken');

    assert.equal((await send(b, 'draw:kick', { matchId: room.id, targetUserId: C })).ok, false, 'a guest removed somebody');
    assert.ok((await send(a, 'draw:kick', { matchId: room.id, targetUserId: C })).ok);
    await sleep(80);
    assert.deepEqual(lc.kicked, [{ by: 'host' }]);
    assert.equal(la.last().players.length, 2);
    assert.equal((await send(c, 'draw:join', { code: room.code, nickname: 'Carol' })).ok, false, 'the removed sat back down');
    assert.equal((await send(c, 'draw:spectate', { code: room.code })).ok, false, 'the removed sat down to watch');

    assert.ok((await send(a, 'draw:kick', { matchId: room.id, targetUserId: W })).ok);
    await sleep(80);
    assert.deepEqual(lw.kicked, [{ by: 'host' }]);
    assert.equal(la.last().spectators.length, 0);

    // Handing over: the host may, to a player.
    assert.ok((await send(a, 'draw:transfer_host', { matchId: room.id, targetUserId: B })).ok);
    await sleep(80);
    assert.equal(lb.last().hostId, B);
  } finally { a.close(); b.close(); c.close(); w.close(); }
});

test('when too few are left the table ends for everyone, and the watcher is told; a watcher who drops is gone', { skip }, async () => {
  const [a, b, w] = await Promise.all([open(A), open(B), open(W)]);
  const la = listen(a), lw = listen(w);
  try {
    const room = ((await send(a, 'draw:create', { nickname: 'Alice' })) as any).data;
    await send(b, 'draw:join', { code: room.code, nickname: 'Bob' });
    // The host leaving the lobby does not close it.
    assert.ok((await send(a, 'draw:leave', { matchId: room.id })).ok);
    await sleep(60);
    assert.equal(S.getMatch(room.id)?.status, 'waiting');
    assert.equal(S.getMatch(room.id)?.hostId, B);
    await send(a, 'draw:join', { code: room.code, nickname: 'Alice' });
    assert.ok((await send(w, 'draw:spectate', { code: room.code })).ok);
    assert.ok((await send(b, 'draw:start', { matchId: room.id })).ok);
    await sleep(60);
    assert.equal(lw.last().status, 'choosing');

    assert.ok((await send(a, 'draw:leave', { matchId: room.id })).ok);
    await sleep(100);
    assert.equal(lw.last().status, 'finished');
    assert.equal(lw.last().dissolved, true, 'the watcher was not told the table closed');

    // A watcher's phone drops: the players are told the audience shrank.
    const room2 = ((await send(a, 'draw:create', { nickname: 'Alice' })) as any).data;
    assert.ok((await send(w, 'draw:spectate', { code: room2.code })).ok);
    await sleep(60);
    assert.equal(la.last().spectators.length, 1);
    w.close();
    await sleep(150);
    assert.equal(la.last().spectators.length, 0);
    const w2 = await open(W);
    try { assert.equal(((await send(w2, 'draw:resume')) as any).data, null, 'a dropped watcher was held a place'); } finally { w2.close(); }
  } finally { a.close(); b.close(); w.close(); }
});
