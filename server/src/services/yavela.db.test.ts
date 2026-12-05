/**
 * ყაველას თავგადასავალი — medals, cups and the board, against a real database.
 *
 * "Who is more Yavela" is a sentence with an order in it — cups first, then medals, then points —
 * and the order is in a SQL expression nobody reads twice. So it is written down here: the player
 * with fewer medals does not overtake the one with more cups, however many points they have, and a
 * month that is over does not leak into the new one. The TOP board has an order of its own: the best
 * single run, whenever it was.
 *
 *   YAVELA_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/livetest \
 *     npx tsx --test src/services/yavela.db.test.ts
 */

import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

const url = process.env.YAVELA_TEST_DATABASE_URL;
const skip = url ? false : 'set YAVELA_TEST_DATABASE_URL to run the ყაველა tests';
if (url) process.env.DATABASE_URL = url;

type Stats = typeof import('./yavelaStats.js');
type Db = typeof import('../db.js');
let S: Stats;
let db: Db;

const A = 'ytu_alice', B = 'ytu_bob', C = 'ytu_carol';
const aw = (userId: string, o: Partial<{ bronze: number; silver: number; gold: number; cups: number; points: number; won: boolean }> = {}) =>
  ({ userId, bronze: 0, silver: 0, gold: 0, cups: 0, points: 0, won: false, ...o });
/** Noon on the 15th of a month: well clear of any boundary. */
const inMonth = (y: number, m: number) => Date.UTC(y, m - 1, 15, 12);

before(async () => {
  if (!url) return;
  db = await import('../db.js');
  // The players table is all this needs from the shared schema; build it only on an empty database.
  const [{ ok }] = await db.sql<{ ok: boolean }[]>`SELECT to_regclass('public.players') IS NOT NULL AS ok`;
  if (!ok) await db.initializeDatabase();
  S = await import('./yavelaStats.js');
  await S.ensureSchema();
});

after(async () => {
  if (!url) return;
  await clean();
  await db.sql.end({ timeout: 1 });
});

beforeEach(async () => {
  if (!url) return;
  await clean();
  for (const [id, name] of [[A, 'Alice'], [B, 'Bob'], [C, 'Carol']]) {
    await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🙂', ${Date.now()}, ${Date.now()})`;
  }
});

async function clean(): Promise<void> {
  await db.sql`DELETE FROM yavela_stats WHERE player_id LIKE 'ytu\\_%'`;
  await db.sql`DELETE FROM players WHERE id LIKE 'ytu\\_%'`;
}

test('a round is added to all time and to the month, and the best is the best', { skip }, async () => {
  const now = inMonth(2026, 12);
  await S.recordRound(aw(A, { bronze: 3, silver: 1, gold: 1, cups: 1, points: 21, won: true }), now);
  await S.recordRound(aw(A, { bronze: 2, points: 2 }), now + 1000);
  const mine = await S.getMine(A, now);
  for (const t of [mine.all, mine.season]) {
    assert.deepEqual(t, { rounds: 2, wins: 1, cups: 1, bronze: 5, silver: 1, gold: 1, points: 23, best: 21 });
  }
  assert.equal(mine.seasonKey, '2026-12');
  assert.deepEqual(await S.getMine('ytu_nobody', now), { all: S.noTotals(), season: S.noTotals(), seasonKey: '2026-12' });
});

test('a month that is over stays in all time and out of the new month', { skip }, async () => {
  await S.recordRound(aw(A, { cups: 2, bronze: 9, points: 40 }), inMonth(2026, 11));
  const dec = inMonth(2026, 12);
  await S.recordRound(aw(A, { cups: 1, points: 10 }), dec);
  const mine = await S.getMine(A, dec);
  assert.equal(mine.all.cups, 3);
  assert.equal(mine.season.cups, 1);
  assert.equal(mine.all.rounds, 2);
  assert.equal(mine.season.rounds, 1);
  const board = await S.getBoard('season', null, dec);
  assert.equal(board.rows.find(r => r.userId === A)?.cups, 1, 'last month\'s cups are on this month\'s board');
  assert.equal((await S.getBoard('all', null, dec)).rows.find(r => r.userId === A)?.cups, 3);
});

test('more Yavela: cups, then medals, then points — not the other way round', { skip }, async () => {
  const now = inMonth(2026, 12);
  await S.recordRound(aw(A, { cups: 1, bronze: 1, points: 11 }), now);                    // one cup, one medal, few points
  await S.recordRound(aw(B, { cups: 0, bronze: 30, silver: 10, gold: 5, points: 999 }), now);  // no cups, a mountain of medals and points
  await S.recordRound(aw(C, { cups: 1, bronze: 4, points: 14 }), now);                    // the same cup, more medals
  const rows = (await S.getBoard('season', null, now)).rows.filter(r => r.userId.startsWith('ytu_'));
  assert.deepEqual(rows.map(r => r.userId), [C, A, B]);
  assert.deepEqual(rows.map(r => r.username), ['Carol', 'Alice', 'Bob']);
  assert.ok(rows.every((r, i, all) => i === 0 || r.rank > all[i - 1]!.rank), 'ranks are not in order');
});

test('somebody outside the top is still shown their own place, and the rank star counts hands, not wins', { skip }, async () => {
  const now = inMonth(2026, 12);
  await S.recordRound(aw(A, { cups: 5, points: 50 }), now);
  await S.recordRound(aw(B, { cups: 4, points: 40 }), now);
  await S.recordRound(aw(C, { cups: 0, points: 1 }), now);
  for (let i = 0; i < 6; i++) await S.recordRound(aw(C), now + i);
  const board = await S.getBoard('season', C, now, 1);
  assert.equal(board.rows.length, 1);
  assert.equal(board.me?.userId, C);
  assert.ok(board.me!.rank > board.rows[0]!.rank);
  assert.equal(board.me!.totalRounds, 7, 'the star is drawn from hands played, wherever the board is looking');
  assert.equal((await S.getBoard('season', A, now, 1)).me, null, 'somebody in the top was listed twice');
});

test('two rounds ending at once both count', { skip }, async () => {
  const now = inMonth(2026, 12);
  await Promise.all([1, 2, 3, 4, 5].map(i => S.recordRound(aw(A, { bronze: 1, points: i }), now + i)));
  const mine = await S.getMine(A, now);
  assert.equal(mine.all.rounds, 5);
  assert.equal(mine.all.bronze, 5);
  assert.equal(mine.all.points, 15);
  assert.equal(mine.all.best, 5);
});

test('TOP ქულა: the best single run ever, then cups — and somebody who never scored is not on it', { skip }, async () => {
  const now = inMonth(2026, 12);
  await S.recordRound(aw(A, { points: 30, cups: 1 }), now);                 // her best is 30…
  await S.recordRound(aw(A, { points: 12 }), now + 1);                      // …and a worse run does not take it away
  await S.recordRound(aw(B, { points: 31 }), now);
  await S.recordRound(aw(B, { points: 44 }), inMonth(2026, 11));            // last month's record is still a record
  await S.recordRound(aw(C, { points: 0 }), now);                           // played, never scored
  const top = (await S.getBoard('top', null, now)).rows.filter(r => r.userId.startsWith('ytu_'));
  assert.deepEqual(top.map(r => [r.userId, r.best]), [[B, 44], [A, 30]]);
  assert.ok(top.every((r, i, all) => i === 0 || r.rank > all[i - 1]!.rank));
  // The same players on the other board are in another order: that one is about cups.
  const all = (await S.getBoard('all', null, now)).rows.filter(r => r.userId.startsWith('ytu_'));
  assert.equal(all[0]!.userId, A, 'the cups board put the record holder first');
});

test('TOP ქულა: a tie on the best run is settled by cups, and somebody outside the shown few is told their own place', { skip }, async () => {
  const now = inMonth(2026, 12);
  await S.recordRound(aw(A, { points: 25, cups: 0 }), now);
  await S.recordRound(aw(B, { points: 25, cups: 2 }), now);
  await S.recordRound(aw(C, { points: 10 }), now);
  const board = await S.getBoard('top', C, now, 1);
  assert.equal(board.rows.length, 1);
  assert.equal(board.me?.userId, C, 'somebody below the shown few was not told where they stand');
  assert.equal(board.me!.best, 10);
  assert.ok(board.me!.rank > board.rows[0]!.rank);
  const full = (await S.getBoard('top', null, now)).rows.filter(r => r.userId.startsWith('ytu_'));
  assert.deepEqual(full.map(r => r.userId), [B, A, C]);
  assert.equal((await S.getBoard('top', B, now, 100)).me, null, 'somebody in the list was listed twice');
});
