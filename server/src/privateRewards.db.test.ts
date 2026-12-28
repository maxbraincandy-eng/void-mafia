/**
 * Private rooms against the database: a real game of classic mafia over sockets, played to its end in a closed room
 * and in an open one, and poker's statistics. (The match games are in services/privateRewards.test.ts.)
 *
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/privateRewards.db.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';
import { createServer, type Server as HttpServer } from 'http';
import { Server } from 'socket.io';
import { io as connect, type Socket as ClientSocket } from 'socket.io-client';
import { setPrivateRoomsAllowed } from './services/tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the private rewards check';
if (url) process.env.DATABASE_URL = url;

let http: HttpServer;
let server: Server;
let port: number;
let db: typeof import('./db.js');
let rooms: typeof import('./services/roomService.js');
let roles: typeof import('./services/roleService.js');

before(async () => {
  if (!url) return;
  const { attachSocketHandlers, setDbReady } = await import('./socket.js');
  db = await import('./db.js');
  rooms = await import('./services/roomService.js');
  roles = await import('./services/roleService.js');
  await db.initializeDatabase();
  await (await import('./services/kingStats.js')).ensureSchema();   // made on first use otherwise
  setDbReady(true);
  http = createServer();
  server = new Server(http);
  attachSocketHandlers(server as any);
  await new Promise<void>(r => http.listen(0, () => r()));
  port = (http.address() as { port: number }).port;
});

// Everything written here is taken out again: other files count ranks and backfill ids over the same database.
after(async () => {
  if (url) {
    const gone = (table: string, column: string) => db.sql`DELETE FROM ${db.sql(table)} WHERE ${db.sql(column)} LIKE 'pr\\_%'`.catch(() => {});
    await db.sql`DELETE FROM game_history WHERE id IN (SELECT game_id FROM game_players WHERE player_id LIKE 'pr\\_%')`.catch(() => {});
    for (const [t, c] of [['game_players', 'player_id'], ['king_points', 'player_id'], ['king_daily', 'player_id'], ['player_ratings', 'player_id'], ['player_achievements', 'player_id'],
      ['daily_completions', 'player_id'], ['player_pets', 'player_id'], ['legacy_xp_events', 'user_id'], ['legacy_xp_grants', 'user_id'], ['poker_stats', 'player_id'],
      ['poker_hand_players', 'player_id'], ['poker_hands', 'session_id'], ['players', 'id']] as const) await gone(t, c);
  }
  setTimeout(() => process.exit(0), 50).unref();
});

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const send = (s: ClientSocket, ev: string, d?: unknown): Promise<{ ok: boolean; data?: any; error?: string }> => new Promise(r => {
  const t = setTimeout(() => r({ ok: false, error: 'TIMEOUT' }), 4000);
  const cb = (x: any) => { clearTimeout(t); r(x); };
  if (d === undefined) s.emit(ev, cb); else s.emit(ev, d, cb);
});

/** Four accounts play a game that the town wins, in a room with these settings. Returns what was written about them. */
async function mafia(tag: string, settings: Record<string, unknown>) {
  const deal = ['citizen', 'mafia', 'citizen', 'citizen'] as const;
  const ids = deal.map((_, i) => `pr_${tag}_${Date.now().toString(36)}_${i}`);
  const seats: Array<{ s: ClientSocket; got: Record<string, any[]> }> = [];
  let code = '';
  for (let i = 0; i < ids.length; i++) {
    // A public id of its own, far from the ones the start-up backfill hands out.
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, public_id) VALUES (${ids[i]!}, ${`${tag}${i}`}, '🎩', ${Date.now()}, ${Date.now()}, ${Math.floor(1_000_000_000 + Math.random() * 900_000_000)})`;
    const got: Record<string, any[]> = {};
    const s = connect(`http://localhost:${port}`, { transports: ['websocket'], forceNew: true });
    s.onAny((ev: string, data: any) => { (got[ev] ??= []).push(data); });
    await new Promise<void>((res, rej) => { s.on('connect', () => res()); s.on('connect_error', rej); });
    server.sockets.sockets.get(s.id!)!.data.profileId = ids[i]!;
    const name = `${tag}${i}`;
    const r = i === 0
      ? await send(s, 'room:create', { name, settings: { startWithNight: true, hostSkipPrivilege: true, dynamicEvents: { enabled: false, frequency: 'low', allowed: {} }, ranked: true, ...settings } })
      : await send(s, 'room:join', { code, name, password: settings.password ?? '' });
    assert.equal(r.ok, true, r.error);
    if (i === 0) code = r.data.code;
    seats.push({ s, got });
  }
  const room = rooms.getRoomByCode(code)!;
  assert.equal((await send(seats[0]!.s, 'game:start')).ok, true);
  const players = ids.map(id => [...room.players.values()].find(p => p.profileId === id)!);
  players.forEach((p, i) => { p.role = deal[i]!; p.team = roles.getTeam(deal[i]!); });
  // The room cannot be opened while the game is on.
  assert.equal((await send(seats[0]!.s, 'room:settings', { settings: { isPrivate: false, password: '' } })).ok, false);
  await send(seats[0]!.s, 'game:skip');           // role reveal → night
  players[1]!.isAlive = false;                    // the only mafia is gone: the town has won
  room.startedAt = Date.now() - 120_000;          // long enough to be ranked
  await send(seats[0]!.s, 'game:skip');
  for (let i = 0; i < 100 && !seats[3]!.got['game:over']; i++) await sleep(50);
  assert.ok(seats[3]!.got['game:over'], 'the game ended');
  await sleep(1500);                              // the writes after the result

  const count = async (table: string, column: string) =>
    Number((await db.sql`SELECT COUNT(*)::int AS n FROM ${db.sql(table)} WHERE ${db.sql(column)} = ANY(${ids})`)[0]!.n);
  const [p] = await db.sql`SELECT COALESCE(SUM(xp),0)::int AS xp, COALESCE(SUM(wins + losses),0)::int AS games, COALESCE(SUM(coins),0)::int AS coins FROM players WHERE id = ANY(${ids})`;
  const out = {
    xp: Number(p!.xp), games: Number(p!.games),
    history: await count('game_players', 'player_id'), king: await count('king_points', 'player_id'),
    ratings: await count('player_ratings', 'player_id'), achievements: await count('player_achievements', 'player_id'),
    quests: await count('daily_completions', 'player_id'), pets: await count('player_pets', 'player_id'),
    toasts: seats.reduce((n, x) => n + (x.got['xp:gained']?.length ?? 0), 0),
  };
  seats.forEach(x => x.s.disconnect());
  return out;
}

test('classic mafia: a private or password room writes nothing about anybody', { skip }, async () => {
  const nothing = { xp: 0, games: 0, history: 0, king: 0, ratings: 0, achievements: 0, quests: 0, pets: 0, toasts: 0 };
  assert.deepEqual(await mafia('shut', { isPrivate: true }), nothing);
  assert.deepEqual(await mafia('pass', { password: 'abc' }), nothing);
  const open = await mafia('open', {});
  assert.ok(open.xp > 0 && open.toasts === 4, `XP in the open: ${JSON.stringify(open)}`);
  assert.equal(open.games, 4);
  assert.equal(open.history, 4);
  assert.equal(open.king, 8, 'all time and this month');
  assert.ok(open.ratings > 0 && open.achievements > 0);
});

test('poker: a hand at a private table counts for no statistic', { skip }, async () => {
  const P = await import('./poker/services/persistence.js');
  await P.initializePokerSchema();
  const run = Date.now().toString(36);
  const hand = (n: number, closed: boolean) => ({
    handId: `pr_h_${run}_${n}`, sessionId: `pr_s_${run}`, tableId: 't_pr', handNo: n, buttonSeat: 0, smallBlind: 10, bigBlind: 20, ante: 0,
    board: ['As', 'Kd', '7h'], actions: [], potTotal: 200, deckHash: 'a'.repeat(64), deckSeed: 'x', deckOrder: ['As'], startedAt: n, endedAt: n + 1, closed,
    players: [`pr_pk_${run}_a`, `pr_pk_${run}_b`].map((playerId, i) => ({ playerId, seat: i, holeCards: ['Ah', 'Kh'], contributed: 100, won: i ? 0 : 200, net: i ? -100 : 100, showed: true, handRank: null })),
  });
  const played = async () => (await P.getStats(`pr_pk_${run}_a`)).handsPlayed;
  P.recordHand(hand(1, true));
  await sleep(600);
  assert.equal(await played(), 0);
  P.recordHand(hand(2, false));
  await sleep(600);
  assert.equal(await played(), 1);
});
