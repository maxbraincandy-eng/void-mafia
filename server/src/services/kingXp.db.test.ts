/**
 * King points → XP, and friend suggestions, against a real PostgreSQL:
 *   LIVE_TEST_DATABASE_URL=postgres://… npx tsx --test src/services/kingXp.db.test.ts
 */
import { test, before, after, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the db checks';
if (url) process.env.DATABASE_URL = url;

let db: typeof import('../db.js');
let K: typeof import('./kingStats.js');
let F: typeof import('./friendService.js');
let S: typeof import('./profileSummary.js');
let stealth: typeof import('../lib/stealth.js');
let L: typeof import('./playLog.js');
let GP: typeof import('./gameProgressService.js');
let A: typeof import('./kingAdapters.js');
let G: typeof import('./giftService.js');

const P = 'kx_test_';
const id = (n: string) => P + n;
const AT = Date.UTC(2026, 10, 10, 12);

before(async () => {
  if (!url) return;
  db = await import('../db.js'); await db.initializeDatabase();
  K = await import('./kingStats.js'); await K.ensureSchema();
  F = await import('./friendService.js');
  S = await import('./profileSummary.js');
  stealth = await import('../lib/stealth.js');
  L = await import('./playLog.js'); await L.ensurePlaySchema();
  GP = await import('./gameProgressService.js');
  A = await import('./kingAdapters.js');
  G = await import('./giftService.js');
});
async function clean() {
  const like = P + '%';
  for (const q of [
    db.sql`DELETE FROM king_points WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM king_daily WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM legacy_xp_events WHERE user_id LIKE ${like}`,
    db.sql`DELETE FROM friendships WHERE from_id LIKE ${like} OR to_id LIKE ${like}`,
    db.sql`DELETE FROM bans WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM community_privacy_settings WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM game_players WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM game_history WHERE id LIKE ${like}`,
    db.sql`DELETE FROM play_matches WHERE match_key LIKE ${'%' + P + '%'}`,
    db.sql`DELETE FROM play_match_players WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM legacy_xp_grants WHERE user_id LIKE ${like}`,
    db.sql`DELETE FROM daily_completions WHERE player_id LIKE ${like}`,
    db.sql`DELETE FROM user_gifts WHERE to_user LIKE ${like}`,
    db.sql`DELETE FROM players WHERE id LIKE ${like}`,
  ]) await q;
}
async function player(n: string, xp = 0, level = 1) {
  await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, xp, level) VALUES (${id(n)}, ${n}, '🕵', ${Date.now()}, ${Date.now()}, ${xp}, ${level})`;
}
const xpOf = async (n: string) => { const [r] = await db.sql`SELECT xp, level FROM players WHERE id = ${id(n)}`; return { xp: Number(r!.xp), level: Number(r!.level) }; };
const ledger = async (n: string) => (await db.sql`SELECT source, SUM(amount)::int AS xp FROM legacy_xp_events WHERE user_id = ${id(n)} GROUP BY source ORDER BY source`).map(r => [r.source, Number(r.xp)]);
/** Points as they were kept before they were worth XP. */
async function oldPoints(n: string, byGame: Record<string, number>) {
  const total = Object.values(byGame).reduce((a, b) => a + b, 0);
  await db.sql`INSERT INTO king_points (player_id, season, points, games, wins, by_game, updated_at) VALUES (${id(n)}, 'all', ${total}, 3, 1, ${JSON.stringify(byGame)}, ${AT})`;
}

beforeEach(async () => { if (url) await clean(); });
after(async () => { if (!url) return; await clean(); await db.sql.end({ timeout: 1 }); });

test('king xp: a game pays 3 XP a point, with its ledger row', { skip }, async () => {
  await player('a'); await player('b');
  await K.awardKingMatch('lk', [{ userId: id('a'), place: 1 }, { userId: id('b'), place: 2 }], { at: AT });
  assert.deepEqual(await xpOf('a'), { xp: 36, level: 1 });
  assert.deepEqual(await xpOf('b'), { xp: 24, level: 1 });
  await K.awardKing({ userId: id('a'), game: 'trust', place: 1, at: AT });
  assert.equal((await xpOf('a')).xp, 72);
  assert.deepEqual(await ledger('a'), [['lk', 36], ['trust', 36]]);
  assert.equal(await K.convertKingXp(id('a')), 0);
});

test('king xp: backfill pays the collected points once, also when run at the same moment', { skip }, async () => {
  await player('a', 50); await oldPoints('a', { lk: 100, gal: 20, vor: 40 });
  const [x, y] = await Promise.all([K.backfillKingXp(), K.backfillKingXp()]);
  assert.ok(x.xp + y.xp >= 360);
  assert.deepEqual(await xpOf('a'), { xp: 410, level: 3 });   // 50 + 120 points * 3; ვოროვსკოი already pays as ალიასი
  await K.backfillKingXp();
  assert.equal((await xpOf('a')).xp, 410);
  assert.deepEqual(await ledger('a'), [['gal', 60], ['lk', 300]]);
  // a later game pays only itself
  await K.awardKing({ userId: id('a'), game: 'lk', place: 1, at: AT });
  assert.equal((await xpOf('a')).xp, 446);
});

test('king xp: concurrent games are all paid exactly once', { skip }, async () => {
  await player('a'); await oldPoints('a', { lk: 12 });
  await Promise.all([K.convertKingXp(id('a')), K.convertKingXp(id('a')), K.awardKing({ userId: id('a'), game: 'lk', place: 1, at: AT }), K.backfillKingXp()]);
  assert.equal((await xpOf('a')).xp, 72);
});

test('king xp: nothing ever goes down', { skip }, async () => {
  await player('a', 10, 9); await oldPoints('a', { lk: 10 });
  await K.backfillKingXp();
  assert.deepEqual(await xpOf('a'), { xp: 40, level: 9 });
});

test('profile summary: XP, level, standing; daily state only for yourself', { skip }, async () => {
  await player('a'); await player('b');
  await K.awardKing({ userId: id('a'), game: 'lk', place: 1 });
  const mine = (await S.getProfileSummary(id('a'), id('a')))!;
  assert.equal(mine.xp, 36);
  assert.equal(mine.level, 1);
  assert.equal(mine.king.all!.points, 12);
  assert.ok(mine.king.season!.rank >= 1);
  assert.equal(mine.daily!.claimed, false);
  const theirs = (await S.getProfileSummary(id('a'), id('b')))!;
  assert.equal(theirs.daily, null);
  assert.equal((await S.getProfileSummary(id('b'), id('b')))!.king.all, null);
  assert.equal(await S.getProfileSummary(id('nobody'), null), null);
});

test('friend suggestions: friends of friends and table-mates, never anyone who must not be shown', { skip }, async () => {
  const names = ['me', 'f1', 'f2', 'two', 'one', 'mate', 'pend_out', 'pend_in', 'banned', 'nofr', 'secret', 'offline', 'ghost', 'oldmate'];
  for (const n of names) await player(n);
  const fr = async (a: string, b: string, status = 'accepted') => db.sql`INSERT INTO friendships (id, from_id, to_id, status, created_at) VALUES (${id(a + b)}, ${id(a)}, ${id(b)}, ${status}, ${Date.now()})`;
  await fr('me', 'f1'); await fr('f2', 'me');
  await fr('f1', 'two'); await fr('two', 'f2'); await fr('one', 'f1');
  for (const n of ['pend_out', 'pend_in', 'banned', 'nofr', 'secret', 'offline', 'ghost']) await fr('f1', n);
  await fr('me', 'pend_out', 'pending'); await fr('pend_in', 'me', 'pending');
  await db.sql`INSERT INTO bans (id, player_id, banned_by, banned_by_name, issued_at, expires_at, active) VALUES (${id('ban')}, ${id('banned')}, 'x', 'x', ${Date.now()}, ${Date.now() + 1e7}, 1)`;
  await db.sql`INSERT INTO community_privacy_settings (player_id, allow_friend_requests) VALUES (${id('nofr')}, false)`;
  await db.sql`INSERT INTO community_privacy_settings (player_id, profile_mode) VALUES (${id('secret')}, 'secret')`;
  await db.sql`UPDATE players SET appear_offline = TRUE WHERE id = ${id('offline')}`;
  stealth.setInvisible(id('ghost'), true);
  const game = async (g: string, at: number, who: string[]) => {
    await db.sql`INSERT INTO game_history (id, room_code, started_at, ended_at) VALUES (${id(g)}, 'AAAAAA', ${at}, ${at})`;
    for (const n of who) await db.sql`INSERT INTO game_players (game_id, player_id) VALUES (${id(g)}, ${id(n)})`;
  };
  await game('g1', Date.now() - 1000, ['me', 'mate', 'f1', 'offline', 'ghost', 'banned']);
  await game('g2', Date.now() - 90 * 86_400_000, ['me', 'oldmate']);
  try {
    const out = await F.getFriendSuggestions(id('me'));
    assert.deepEqual(out.map(s => [s.username, s.mutualCount, s.playedTogether]), [['two', 2, 0], ['one', 1, 0], ['mate', 0, 1]]);
    assert.ok(out.every(s => !('isOnline' in s) && !('playerStatus' in s)));
  } finally { stealth.setInvisible(id('ghost'), false); }
});

const points = async (n: string) => Number((await db.sql`SELECT points FROM king_points WHERE player_id = ${id(n)} AND season = 'all'`)[0]?.points ?? 0);
const table = (key: string, game: string, seats: Array<[string, number]>, extra: Record<string, unknown> = {}) =>
  K.finishTable({ key: P + key, game, seats: seats.map(([n, score]) => ({ userId: n.startsWith('bot') ? n : id(n), score })), ...extra });

test('funnel: ranks by the server result, once per match, and counts the pair', { skip }, async () => {
  await player('a'); await player('b');
  assert.equal((await table('m1', 'uno', [['a', 1], ['b', -4]])).size, 2);
  assert.equal((await table('m1', 'uno', [['a', 1], ['b', -4]])).size, 0, 'the same match again');
  assert.equal(await points('a'), 12);
  assert.equal(await points('b'), 8);
  await table('m2', 'www', [['a', 0], ['b', 0]]);
  const t = await L.playedTogether(id('a'), id('b'));
  assert.equal(t.total, 2);
  assert.deepEqual(t.games.map(g => [g.game, g.count]), [['uno', 1], ['www', 1]]);
  assert.ok(t.since > 0);
  assert.equal((await S.getProfileSummary(id('b'), id('a')))!.together!.total, 2);
  assert.equal((await S.getProfileSummary(id('a'), id('a')))!.together, null);
  assert.equal((await S.getProfileSummary(id('a'), null))!.together, null);
});

test('funnel: nothing for bot tables, one account, guests or a game nobody lost', { skip }, async () => {
  await player('a'); await player('b');
  await table('bot', 'ice', [['a', 1], ['b', 0], ['bot:x', 0]]);
  await table('alone', 'ice', [['a', 1]]);
  await table('twice', 'ice', [['a', 1], ['a', 0]]);
  await table('guest', 'ice', [['a', 1], ['nobody', 0]]);
  await K.finishTable({ key: P + 'team', game: 'codenames', team: true, seats: [{ userId: id('a'), won: true }, { userId: id('b'), won: true }] });
  await K.finishTable({ key: P + 'gone', game: 'uno', seats: [{ userId: id('a'), score: 1 }, { userId: id('b'), score: 0, present: false }] });
  assert.equal(await points('a'), 0);
  assert.equal((await xpOf('a')).xp, 0);
  // a bot table is still a game two people played together; nothing else above is
  assert.equal((await L.playedTogether(id('a'), id('b'))).total, 2);
});

test('funnel: games that pay their own XP count in the ranking and get no XP twice', { skip }, async () => {
  await player('a'); await player('b');
  for (const g of ['checkers', 'joker', 'ludo', 'mafia', 'vor']) await table(g, g, [['a', 1], ['b', 0]], g === 'mafia' ? { log: false } : {});
  assert.equal(await points('a'), 60);
  assert.equal((await xpOf('a')).xp, 0);
  await K.backfillKingXp();
  assert.equal((await xpOf('a')).xp, 0);
});

test('funnel: a party game is paid in King XP, not the flat amount on top', { skip }, async () => {
  await player('a'); await player('b');
  const uno = { id: P + 'uno1', status: 'active', winnerId: null as string | null, hands: { [id('a')]: [], [id('b')]: [1, 2] },
    players: [{ userId: id('a'), connected: true }, { userId: id('b'), connected: true }] };
  GP.__resetTracking();
  GP.observe(GP.ADAPTERS.uno as any, uno as any, Date.now() - 120_000);
  GP.trackCompletion(GP.ADAPTERS.uno as any, { ...uno, status: 'finished', winnerId: id('a') } as any);
  for (let i = 0; i < 50 && (await xpOf('a')).xp < 36; i++) await new Promise(r => setTimeout(r, 40));
  await new Promise(r => setTimeout(r, 200));
  assert.equal((await xpOf('a')).xp, 36);
  assert.equal((await xpOf('b')).xp, 24);
  assert.deepEqual(await ledger('a'), [['uno', 36]]);
});

test('king adapters: each reads the finish from the server state', { skip }, () => {
  const ice = { status: 'results', players: [{ userId: 'x', connected: true }, { userId: 'y', connected: true }],
    results: [{ userId: 'x', won: true, rank: 1, bot: false, left: false }, { userId: 'y', won: false, rank: 2, bot: false, left: true }] };
  assert.deepEqual(A.KING_ADAPTERS.ice.seats(ice as any).map(s => [s.userId, s.score, s.present]), [['x', -1, true], ['y', -2, false]]);
  const www = { status: 'finished', dissolved: false, scores: { team_a: 3, team_b: 1 }, teams: [{ id: 'team_a', playerIds: ['x'] }, { id: 'team_b', playerIds: ['y'] }],
    players: { x: { connected: true }, y: { connected: true }, host: { connected: true } } };
  assert.deepEqual(A.KING_ADAPTERS.www.seats(www as any).map(s => [s.userId, s.won]), [['x', true], ['y', false]]);
  assert.equal(A.KING_ADAPTERS.sxvamafia.completed({ dissolved: true, winner: null } as any), false);
  const xm = { winner: 'mafia', seats: [{ userId: 'x', role: 'don', cult: false, connected: true }, { userId: 'bot_1', role: 'citizen', cult: false, connected: true }] };
  assert.deepEqual(A.KING_ADAPTERS.sxvamafia.seats(xm as any).map(s => [s.won, s.bot]), [[true, false], [false, true]]);
});

test('favourite gifts: own, shown, at most three; hiding takes one down', { skip }, async () => {
  await player('a'); await player('b');
  const gid = (await db.sql`SELECT id FROM gift_catalog LIMIT 1`)[0]!.id as string;
  for (let i = 1; i <= 5; i++) {
    await db.sql`INSERT INTO user_gifts (id, gift_id, from_user, to_user, message, anonymous, created_at, opened_at, hidden, coin_cost, sender_name)
      VALUES (${P + 'g' + i}, ${gid}, ${id('b')}, ${id('a')}, '', ${i === 1}, ${i}, ${i === 5 ? null : i}, false, 0, 'b')`;
  }
  await assert.rejects(G.setGiftPinned(id('b'), P + 'g1', true), /ვერ მოიძებნა/);
  await assert.rejects(G.setGiftPinned(id('a'), P + 'g5', true), /ვერ მოიძებნა/);
  const tries = await Promise.allSettled([1, 2, 3, 4].map(i => G.setGiftPinned(id('a'), P + 'g' + i, true, 100 + i)));
  assert.equal(tries.filter(t => t.status === 'fulfilled').length, 3);
  assert.equal((await G.getPinnedGifts(id('a'), id('b'))).length, 3);
  const first = (await G.getPinnedGifts(id('a'), null))[0]!;
  await G.setGiftHidden(id('a'), first.id, true);
  assert.equal((await G.getPinnedGifts(id('a'), id('a'))).length, 2);
  await G.setGiftHidden(id('a'), first.id, false);
  assert.equal((await G.getPinnedGifts(id('a'), id('a'))).length, 2, 'showing again does not pin again');
  await G.setGiftHidden(id('a'), first.id, true);
  await assert.rejects(G.setGiftPinned(id('a'), first.id, true), /დამალული/);
  // a stranger is not told who sent an anonymous one
  assert.ok((await S.getProfileSummary(id('a'), id('nobody')))!.favorites.every(g => g.id !== P + 'g1' || g.senderId === null));
});
