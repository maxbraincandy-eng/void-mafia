import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';
import { kingPoints, capDaily, daysLeft, seasonOf, DAILY_CAP, SEASON_PRIZES } from './kingStats.js';

test('king points table: participation 2 + 10/6/4/2 by place', () => {
  assert.deepEqual([1, 2, 3, 4, 7].map(p => kingPoints({ place: p })), [12, 8, 6, 4, 4]);
});
test('king team games: winners 10 (+2), losers 3 (+2)', () => {
  assert.equal(kingPoints({ team: true, won: true }), 12);
  assert.equal(kingPoints({ team: true, won: false }), 5);
});
test('king ties share the average of the occupied places (rounded up)', () => {
  assert.equal(kingPoints({ place: 1, tied: 2 }), 2 + 8);   // (10+6)/2
  assert.equal(kingPoints({ place: 2, tied: 2 }), 2 + 5);   // (6+4)/2
  assert.equal(kingPoints({ place: 1, tied: 4 }), 2 + 6);   // (10+6+4+2)/4 = 5.5 -> 6
});
test('king daily cap', () => {
  assert.equal(DAILY_CAP, 800);
  assert.equal(capDaily(0, 12), 12);
  assert.equal(capDaily(795, 12), 5);
  assert.equal(capDaily(800, 12), 0);
  assert.equal(capDaily(850, 12), 0);
});
test('king season helpers and prizes', () => {
  assert.equal(seasonOf(Date.UTC(2026, 11, 15)), '2026-12');
  assert.equal(daysLeft(Date.UTC(2026, 11, 30, 12)), 2);
  assert.equal(daysLeft(Date.UTC(2026, 11, 31, 23)), 1);
  assert.deepEqual([...SEASON_PRIZES], [1000, 600, 300]);
});

// ---- against a real PostgreSQL: KING_TEST_DATABASE_URL=postgres://… npx tsx --test src/services/kingStats.test.ts
const url = process.env.KING_TEST_DATABASE_URL;
const skip = url ? false : 'set KING_TEST_DATABASE_URL to run the king db checks';
if (url) process.env.DATABASE_URL = url;
type K = typeof import('./kingStats.js');
let K: K; let db: typeof import('../db.js');
const U = ['kg_test_a', 'kg_test_b', 'kg_test_c', 'kg_test_d'];
const AT = Date.UTC(2026, 10, 10, 12);

before(async () => {
  if (!url) return;
  db = await import('../db.js'); await db.initializeDatabase(); K = await import('./kingStats.js'); await K.ensureSchema();
});
after(async () => { if (!url) return; await clean(); await db.sql.end({ timeout: 1 }); });
beforeEach(async () => {
  if (!url) return;
  await clean();
  for (const id of U) await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, xp, level) VALUES (${id}, ${id}, '🕵', ${Date.now()}, ${Date.now()}, 0, 1)`;
});
async function clean() {
  await db.sql`DELETE FROM king_points WHERE player_id LIKE 'kg_test_%'`;
  await db.sql`DELETE FROM king_daily WHERE player_id LIKE 'kg_test_%'`;
  await db.sql`DELETE FROM king_settled WHERE season = '2026-10'`;
  await db.sql`DELETE FROM players WHERE id LIKE 'kg_test_%'`;
}

test('king db: match awards, board ranks, bots and unknown users skipped, totals add up', { skip }, async () => {
  await K.awardKingMatch('lk', [{ userId: 'kg_test_a', place: 1 }, { userId: 'kg_test_b', place: 2 }, { userId: 'bot:x', place: 3 }, { userId: 'ghost', place: 4 }], { at: AT });
  const b = await K.getKingBoard('season', 'kg_test_b', AT);
  const mine = b.rows.filter(r => r.userId.startsWith('kg_test_'));
  assert.deepEqual(mine.map(r => [r.userId, r.points]), [['kg_test_a', 12], ['kg_test_b', 8]]);
  assert.equal(mine[0]!.byGame.lk, 12);
  for (let i = 0; i < 30; i++) await K.awardKing({ userId: 'kg_test_c', game: 'trust', place: 1, at: AT });
  const c = await K.getKingBoard('all', 'kg_test_c', AT, 100);
  assert.equal([...c.rows, c.me].find(r => r?.userId === 'kg_test_c')!.points, 30 * 12);   // under the 800 a day
});

test('king db: settle pays top 3 once, idempotent', { skip }, async () => {
  const paid: Array<[string, number]> = [];
  const OCT = Date.UTC(2026, 9, 20);
  await K.awardKing({ userId: 'kg_test_a', game: 'lk', place: 1, at: OCT });
  await K.awardKing({ userId: 'kg_test_b', game: 'lk', place: 2, at: OCT });
  await K.awardKing({ userId: 'kg_test_c', game: 'lk', place: 3, at: OCT });
  await db.sql`DELETE FROM king_points WHERE season = '2026-10' AND player_id NOT LIKE 'kg_test_%'`;
  const now = Date.UTC(2026, 10, 2);
  const r = await K.settleKingSeason(async (p, n) => { paid.push([p, n]); }, undefined, now);
  assert.equal(r?.season, '2026-10');
  assert.deepEqual(paid, [['kg_test_a', 1000], ['kg_test_b', 600], ['kg_test_c', 300]]);
  assert.equal(await K.settleKingSeason(async (p, n) => { paid.push([p, n]); }, undefined, now), null);
  assert.equal(paid.length, 3);
  await db.sql`DELETE FROM king_points WHERE season = '2026-10'`;
});
