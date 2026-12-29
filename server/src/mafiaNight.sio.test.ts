/**
 * Classic Mafia through the real socket handlers: one-tap and lockable night
 * moves, the early end of the night, and a serial killer outliving the mafia.
 *
 *   LIVE_TEST_DATABASE_URL=postgres://postgres@localhost:5432/livetest \
 *     npx tsx --test src/mafiaNight.sio.test.ts
 */

import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import type { Room, Player, RoleKey } from './types/index.js';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the mafia night test';
if (url) process.env.DATABASE_URL = url;

let http: HttpServer;
let server: Server;
let port: number;
let rooms: typeof import('./services/roomService.js');
let roles: typeof import('./services/roleService.js');

before(async () => {
  if (!url) return;
  const { attachSocketHandlers, setDbReady } = await import('./socket.js');
  const db = await import('./db.js');
  rooms = await import('./services/roomService.js');
  roles = await import('./services/roleService.js');
  await db.initializeDatabase();
  setDbReady(true);
  http = createServer();
  server = new Server(http);
  attachSocketHandlers(server as any);
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});

after(() => { setTimeout(() => process.exit(0), 50).unref(); });

type Ack = { ok: boolean; data?: any; error?: string };
type Seat = { s: ClientSocket; name: string; view: any; got: Record<string, any[]>; p: Player };
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const send = (s: ClientSocket, ev: string, d?: unknown): Promise<Ack> => new Promise(r => {
  const t = setTimeout(() => r({ ok: false, error: 'TIMEOUT' }), 4000);
  const cb = (x: Ack) => { clearTimeout(t); r(x); };
  if (d === undefined) s.emit(ev, cb); else s.emit(ev, d, cb);
});
const ok = async (seat: Seat, ev: string, d?: unknown) => {
  const r = await send(seat.s, ev, d);
  assert.equal(r.ok, true, `${seat.name} ${ev}: ${r.error}`);
  return r.data;
};
async function until(what: string, cond: () => boolean, ms = 8000) {
  for (let i = 0; i < ms / 50; i++) { if (cond()) return; await sleep(50); }
  assert.fail(`timed out: ${what}`);
}

async function socketFor(): Promise<{ s: ClientSocket; got: Record<string, any[]> }> {
  const got: Record<string, any[]> = {};
  const s = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
  s.onAny((ev: string, data: any) => { (got[ev] ??= []).push(data); });
  await new Promise<void>((res, rej) => { s.on('connect', () => res()); s.on('connect_error', rej); });
  return { s, got };
}

/** A started table with exactly these roles, standing in night 1. */
async function game(deal: RoleKey[]): Promise<{ room: Room; seats: Seat[] }> {
  const seats: Seat[] = [];
  let code = '';
  for (let i = 0; i < deal.length; i++) {
    const { s, got } = await socketFor();
    const name = `N${i}`;
    const seat = { s, got, name } as Seat;
    s.on('room:update', (v: any) => { seat.view = v; });
    if (i === 0) {
      const r = await send(s, 'room:create', { name, settings: { startWithNight: true, hostSkipPrivilege: true, ranked: false, dynamicEvents: { enabled: false, frequency: 'low', allowed: {} } } });
      assert.equal(r.ok, true, r.error);
      code = r.data.code; seat.view = r.data;
    } else {
      const r = await send(s, 'room:join', { code, name });
      assert.equal(r.ok, true, r.error);
      seat.view = r.data;
    }
    seats.push(seat);
  }
  const room = rooms.getRoomByCode(code)!;
  for (const seat of seats) seat.p = [...room.players.values()].find(p => p.name === seat.name)!;
  await ok(seats[0]!, 'game:start');
  seats.forEach((seat, i) => { seat.p.role = deal[i]!; seat.p.team = roles.getTeam(deal[i]!); });
  await ok(seats[0]!, 'game:skip');          // role reveal → night
  assert.equal(room.phase, 'night');
  return { room, seats };
}

const close = (seats: Seat[]) => seats.forEach(x => x.s.disconnect());

/** Day → a vote on `target` → through the last words, by the host's skip and everyone's ballots. */
async function voteOut(room: Room, seats: Seat[], target: Seat | null) {
  const host = seats[0]!;
  await ok(host, 'game:skip');               // day → speech
  if (target) room.nominations.set(host.p.id, target.p.id);
  while (room.phase === 'speech') await ok(host, 'game:skip');
  if (!target) return;                       // no nomination: straight to night
  assert.equal(room.phase, 'voting');
  for (const v of seats.filter(x => x.p.isAlive)) {
    await ok(v, 'game:vote', { targetId: v === target ? null : target.p.id });
  }
  await until('final words', () => room.phase === 'final_words');
  await ok(host, 'game:skip');
}

test('one-tap and lockable moves, early end, and a serial killer outliving the mafia', { skip, timeout: 60_000 }, async () => {
  const { room, seats } = await game(['mafia', 'maniac', 'doctor', 'sheriff', 'citizen', 'citizen']);
  const [mafia, maniac, doctor, sheriff, c1, c2] = seats as [Seat, Seat, Seat, Seat, Seat, Seat];

  // The sheriff: one tap, answered at once, never twice, to nobody else.
  await ok(sheriff, 'game:action', { targetId: mafia.p.id });
  await until('investigation', () => !!sheriff.got['game:investigation']);
  assert.equal(sheriff.got['game:investigation']![0].result, 'suspicious');
  assert.equal((await send(sheriff.s, 'game:action', { targetId: maniac.p.id })).ok, false);
  assert.equal((await send(sheriff.s, 'game:night_skip', {})).ok, false);
  assert.ok(seats.every(x => x === sheriff || !x.got['game:investigation']));

  // The doctor: free to change until skip.
  await ok(mafia, 'game:action', { targetId: c1.p.id });
  await ok(doctor, 'game:action', { targetId: c2.p.id });
  await until('view', () => doctor.view.myNight?.targetId === c2.p.id);
  assert.equal(doctor.view.myNight.done, false);
  await ok(doctor, 'game:action', { targetId: c1.p.id });
  await ok(doctor, 'game:night_skip', {});
  await until('view', () => doctor.view.myNight?.done === true);
  assert.equal((await send(doctor.s, 'game:action', { targetId: c2.p.id })).ok, false);
  assert.equal(c2.view.myNight, null);

  // Maniac passes; the night still waits for the unlocked mafia.
  await ok(maniac, 'game:night_skip', {});
  await sleep(3500);
  assert.equal(room.phase, 'night');
  await ok(mafia, 'game:night_skip', {});
  assert.equal(room.phase, 'night', 'a short pause before it closes');
  await until('early end', () => room.phase !== 'night', 5000);
  assert.equal(room.phase, 'day');
  assert.equal(c1.p.isAlive, true, 'the doctor\'s final choice saved them');

  // The whole mafia is voted out: the serial killer is alive, so the game goes on.
  await voteOut(room, seats, mafia);
  assert.equal(mafia.p.isAlive, false);
  assert.equal(room.phase, 'night');
  assert.equal(room.winner, null);
  assert.equal((await send(mafia.s, 'game:action', { targetId: c1.p.id })).ok, false, 'dead players cannot act');

  // Night 2: the maniac kills.
  await ok(maniac, 'game:action', { targetId: c1.p.id });
  await ok(maniac, 'game:night_skip', {});
  await ok(doctor, 'game:night_skip', {});
  await ok(sheriff, 'game:night_skip', {});
  await until('night 2 ends', () => room.phase === 'final_words', 5000);
  await ok(seats[0]!, 'game:skip');
  assert.equal(room.phase, 'day');

  // Night 3 and 4: down to the maniac and one other.
  await voteOut(room, seats, null);
  await ok(maniac, 'game:action', { targetId: c2.p.id });
  await ok(maniac, 'game:night_skip', {});
  await ok(doctor, 'game:night_skip', {});
  await ok(sheriff, 'game:night_skip', {});
  await until('night 3 ends', () => room.phase === 'final_words', 5000);
  await ok(seats[0]!, 'game:skip');
  await voteOut(room, seats, null);
  await ok(maniac, 'game:action', { targetId: sheriff.p.id });
  await ok(maniac, 'game:night_skip', {});
  await ok(doctor, 'game:night_skip', {});
  await ok(sheriff, 'game:night_skip', {});
  await until('the maniac wins', () => !!maniac.got['game:over'], 8000);
  const over = maniac.got['game:over']![0];
  assert.equal(over.winner, 'neutral');
  assert.deepEqual(over.winnerIds, [maniac.p.id]);
  close(seats);
});

test('a disconnect does not stall the night, but gets a grace first; rejoin restores role and choice', { skip, timeout: 60_000 }, async () => {
  const { room, seats } = await game(['mafia', 'sheriff', 'doctor', 'citizen', 'citizen']);
  const [, sheriff, doctor, c1] = seats as [Seat, Seat, Seat, Seat, Seat];
  await ok(seats[0]!, 'game:action', { targetId: c1.p.id });
  await ok(seats[0]!, 'game:night_skip', {});

  // The doctor reloads mid-choice.
  await ok(doctor, 'game:action', { targetId: c1.p.id });
  doctor.s.disconnect();
  await until('gone', () => !doctor.p.isConnected);
  const back = await socketFor();
  const r = await send(back.s, 'room:join', { code: room.code, name: doctor.name });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.data.myNight.targetId, c1.p.id);
  assert.equal(r.data.myNight.done, false);
  await until('role again', () => !!back.got['game:role']);
  assert.equal(back.got['game:role']![0].role.key, 'doctor');

  // Then drops for good: everyone else is done.
  await ok(sheriff, 'game:action', { targetId: c1.p.id });
  back.s.disconnect();
  await sleep(5000);
  assert.equal(room.phase, 'night', 'still inside the grace');
  await until('night closes without the doctor', () => room.phase !== 'night', 6000);
  assert.equal(c1.p.isAlive, true, 'the choice made before leaving still counts');
  close(seats);
});

test('a restart during the pause before dawn leaves nothing behind', { skip, timeout: 40_000 }, async () => {
  const { room, seats } = await game(['mafia', 'sheriff', 'citizen', 'citizen']);
  await ok(seats[0]!, 'game:action', { targetId: seats[2]!.p.id });
  await ok(seats[0]!, 'game:night_skip', {});
  await ok(seats[1]!, 'game:action', { targetId: seats[0]!.p.id });
  await ok(seats[0]!, 'game:restart');
  await sleep(3500);
  assert.equal(room.phase, 'lobby');
  assert.equal(seats[2]!.p.isAlive, true);
  close(seats);
});

test('paused: the night does not close until the game resumes', { skip, timeout: 40_000 }, async () => {
  const { room, seats } = await game(['mafia', 'sheriff', 'citizen', 'citizen']);
  await ok(seats[0]!, 'game:pause');
  await ok(seats[0]!, 'game:action', { targetId: seats[2]!.p.id });
  await ok(seats[0]!, 'game:night_skip', {});
  await ok(seats[1]!, 'game:night_skip', {});
  await sleep(3500);
  assert.equal(room.phase, 'night');
  await ok(seats[0]!, 'game:pause');
  await until('closes after resume', () => room.phase !== 'night', 5000);
  close(seats);
});

test('the dawn summary does not count night actions', { skip, timeout: 40_000 }, async () => {
  const { room, seats } = await game(['mafia', 'sheriff', 'citizen', 'citizen', 'citizen']);
  await ok(seats[0]!, 'game:night_skip', {});
  await ok(seats[1]!, 'game:action', { targetId: seats[0]!.p.id });
  await until('dawn', () => room.phase !== 'night', 5000);
  await until('summary', () => !!seats[2]!.got['game:night_summary']);
  assert.deepEqual(Object.keys(seats[2]!.got['game:night_summary']![0]).sort(), ['day', 'eliminated', 'saved']);
  close(seats);
});

test('a moderator removes a player mid-game: out, no way back, winner judged again', { skip, timeout: 60_000 }, async () => {
  const { sql } = await import('./db.js');
  const modId = `mn${Date.now().toString(36)}`;
  await sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, is_moderator, moderator_level, public_id)
    VALUES (${modId}, ${modId}, 'x', ${Date.now()}, ${Date.now()}, 1, 'moderator', ${1_900_000_000 + Math.floor(Math.random() * 90_000_000)})`;
  const { room, seats } = await game(['mafia', 'sheriff', 'citizen', 'citizen', 'citizen', 'mafia']);
  const [host, sheriff, c1, , , m2] = seats as [Seat, Seat, Seat, Seat, Seat, Seat];
  server.sockets.sockets.get(sheriff.s.id!)!.data.profileId = modId;

  await ok(sheriff, 'room:kick', { playerId: c1.p.id });
  assert.equal(c1.p.isAlive, false);
  assert.ok(c1.got['kicked']);
  const back = await socketFor();
  const r = await send(back.s, 'room:join', { code: room.code, name: c1.name });
  assert.equal(r.error, 'GAME_ALREADY_STARTED_CHOOSE_MODE', 'a newcomer again, never back into the old seat');
  const watching = await send(back.s, 'room:join', { code: room.code, name: c1.name, joinMode: 'spectator' });
  assert.equal(watching.ok, true, watching.error);
  const mine = [...room.players.values()].filter(p => p.name === c1.name);
  assert.equal(mine.length, 2);
  assert.equal(mine.filter(p => p.isSpectator).length, 1);
  assert.equal(c1.p.isAlive, false, 'the old seat stays out');

  // The host is removed: the role passes on, the game goes on.
  await ok(sheriff, 'room:kick', { playerId: host.p.id });
  assert.notEqual(room.hostId, host.p.id);
  assert.equal(room.players.get(room.hostId)!.isHost, true);
  assert.equal(room.phase, 'night');

  // The last mafia member is removed: the town has won.
  await ok(sheriff, 'room:kick', { playerId: m2.p.id });
  await until('over', () => !!sheriff.got['game:over']);
  assert.equal(sheriff.got['game:over']![0].winner, 'town');
  back.s.disconnect();
  close(seats);
});

test('the host leaving a running game hands the role on; the room closes only when nobody is left', { skip, timeout: 90_000 }, async () => {
  const { room, seats } = await game(['mafia', 'sheriff', 'citizen', 'citizen', 'citizen']);
  const [host, b, c, d, e] = seats as [Seat, Seat, Seat, Seat, Seat];
  await ok(host, 'room:leave');
  await until('passed on', () => room.hostId === b.p.id);
  assert.equal(rooms.getRoom(room.id), room);

  // A dropped host keeps the role through the grace, then loses it.
  b.s.disconnect();
  await sleep(5000);
  assert.equal(room.hostId, b.p.id, 'still inside the grace');
  await until('passed on after the grace', () => room.hostId !== b.p.id, 32_000);
  assert.equal(room.hostId, c.p.id);

  d.s.disconnect(); e.s.disconnect();
  await ok(c, 'room:leave');
  await until('closed', () => !rooms.getRoom(room.id), 5000);
  close(seats);
});

test('three quiet cycles end in a draw that everyone is told about', { skip, timeout: 60_000 }, async () => {
  const { room, seats } = await game(['mafia', 'sheriff', 'citizen', 'citizen']);
  const host = seats[0]!;
  for (let cycle = 0; cycle < 3; cycle++) {
    assert.equal(room.phase, 'night');
    for (let i = 0; i < 30 && (room.phase as string) !== 'night'; i++) await ok(host, 'game:skip');
    await ok(host, 'game:skip');                       // night → day
    for (let i = 0; i < 30 && !['night', 'game_over'].includes(room.phase); i++) await ok(host, 'game:skip');
  }
  assert.equal(room.phase, 'game_over');
  await until('over', () => !!host.got['game:over']);
  assert.equal(host.got['game:over']![0].winner, 'draw');
  assert.equal(host.got['game:over']![0].reason, 'quiet');
  assert.ok((host.got['chat:new'] ?? []).some(m => String(m.text).includes('ფრე')));
  close(seats);
});

test('don mode: the Sheriff checking does not cut the step short', { skip, timeout: 40_000 }, async () => {
  const { room, seats } = await game(['don', 'sheriff', 'citizen', 'citizen']);
  const sheriff = seats[1]!;
  room.settings.donMode = true;
  room.donModeState = { mafiaKillVotes: {}, tieCandidates: [], defenseQueue: [] } as any;
  const { setPhase } = await import('./services/gameService.js');
  setPhase(room, 'sheriff_check');
  await ok(sheriff, 'game:sheriff_check', { targetId: seats[0]!.p.id });
  await until('answer', () => !!sheriff.got['game:sheriff_check_result']);
  await sleep(1500);
  assert.equal(room.phase, 'sheriff_check');
  close(seats);
});

test('auto-start with a setup that cannot be dealt says so instead of crashing', { skip, timeout: 40_000 }, async () => {
  const host = await socketFor();
  const r = await send(host.s, 'room:create', { name: 'H', settings: { roles: { mafia: 3 } } });
  assert.equal(r.ok, true, r.error);
  const socks = [host.s];
  for (let i = 1; i < 4; i++) {
    const x = await socketFor();
    assert.equal((await send(x.s, 'room:join', { code: r.data.code, name: `A${i}` })).ok, true);
    socks.push(x.s);
  }
  for (const s of socks) assert.equal((await send(s, 'room:ready')).ok, true);
  await until('refusal', () => (host.got['chat:new'] ?? []).some(m => String(m.text).includes('Invalid role balance')), 14_000);
  assert.equal(rooms.getRoomByCode(r.data.code)!.phase, 'lobby');
  socks.forEach(s => s.disconnect());
});
