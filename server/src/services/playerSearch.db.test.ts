/**
 * Finding players by name, story tags and the invite search, against a real PostgreSQL.
 *
 *   LIVE_TEST_DATABASE_URL=postgres://vm:vm@localhost:5432/searchtest npx tsx --test src/services/playerSearch.db.test.ts
 */
import { test, before, after } from 'node:test';
import { strict as assert } from 'assert';

const url = process.env.LIVE_TEST_DATABASE_URL;
const skip = url ? false : 'set LIVE_TEST_DATABASE_URL to run the player search tests';
if (url) process.env.DATABASE_URL = url;

let db: typeof import('../db.js');
let S: typeof import('./playerSearch.js');
let C: typeof import('./communityService.js');
let F: typeof import('./friendService.js');

const PEOPLE: [string, string][] = [
  ['ps_me', 'ბატონი მაქსი'], ['ps_followed', 'ნინო'], ['ps_fan', 'ზურა'], ['ps_stranger', 'ალექსი'],
  ['ps_like', 'მაქსიმე'], ['ps_banned', 'მაქსი ბანი'], ['ps_frozen', 'მაქსი ყინული'], ['bot_ps', 'მაქსი ბოტი'], ['ps_pct', '100%_Max'],
];

async function clean() {
  const ids = PEOPLE.map(p => p[0]);
  for (let i = 0; i < 40; i++) ids.push(`ps_crowd${i}`);
  await db.sql`DELETE FROM community_stories WHERE author_id IN ${db.sql(ids)}`;
  await db.sql`DELETE FROM follows WHERE follower_id IN ${db.sql(ids)} OR following_id IN ${db.sql(ids)}`;
  await db.sql`DELETE FROM bans WHERE player_id IN ${db.sql(ids)}`;
  await db.sql`DELETE FROM players WHERE id IN ${db.sql(ids)}`;
}

before(async () => {
  if (!url) return;
  db = await import('../db.js');
  await db.initializeDatabase();
  S = await import('./playerSearch.js');
  C = await import('./communityService.js');
  F = await import('./friendService.js');
  await clean();
  const now = Date.now();
  for (const [id, name] of PEOPLE) await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${id}, ${name}, '🎩', ${now}, ${now})`;
  for (let i = 0; i < 40; i++) await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at) VALUES (${`ps_crowd${i}`}, ${`ხალხი ${String(i).padStart(2, '0')}`}, '🎩', ${now}, ${now})`;
  await db.sql`UPDATE players SET account_frozen = 1 WHERE id = 'ps_frozen'`;
  await db.sql`UPDATE players SET public_id = 990412 WHERE id = 'ps_stranger'`;
  await db.sql`INSERT INTO bans (id, player_id, banned_by, banned_by_name, reason, issued_at, expires_at, active) VALUES ('ps_ban', 'ps_banned', 'x', 'x', '', ${now}, ${now + 1e9}, 1)`;
  await db.sql`INSERT INTO follows (follower_id, following_id, created_at) VALUES ('ps_me', 'ps_followed', ${now}), ('ps_fan', 'ps_me', ${now})`;
});

after(async () => {
  if (!url) return;
  await clean();
  await db.sql.end({ timeout: 1 });
});

const ids = async (q: string, opts = {}) => (await S.findPlayers('ps_me', q, opts)).people.map(p => p.id);

test('your own Georgian name finds you, however it is typed', { skip }, async () => {
  for (const q of ['ბატონი მაქსი', '  ბატონი   მაქსი ', 'ბატონიმაქსი', 'ᲑᲐᲢᲝᲜᲘ ᲛᲐᲥᲡᲘ', 'ბატონი\u00a0მაქსი', '@ბატონი მაქ']) {
    assert.equal((await ids(q))[0], 'ps_me', JSON.stringify(q));
  }
});

test('banned, frozen and bot accounts are not offered; LIKE signs are only letters', { skip }, async () => {
  assert.deepEqual(await ids('მაქსი'), ['ps_me', 'ps_like']);
  assert.deepEqual(await ids('0%_m'), ['ps_pct']);
  assert.deepEqual(await ids('%'), ['ps_pct']);
  assert.deepEqual(await ids('#990412'), ['ps_stranger']);
});

test('the list opens with me, my people, then everyone, page by page, with nothing private in it', { skip }, async () => {
  const first = await S.findPlayers('ps_me', '', { limit: 30 });
  assert.deepEqual(first.people.slice(0, 3).map(p => [p.id, p.relation]), [['ps_me', 'self'], ['ps_followed', 'following'], ['ps_fan', 'follower']]);
  assert.equal(first.hasMore, true);
  assert.deepEqual(Object.keys(first.people[0]!).sort(), ['avatar', 'avatarUrl', 'id', 'publicId', 'relation', 'username']);
  const all: string[] = [];
  for (let offset = 0, more = true; more; offset += 30) {
    const page = await S.findPlayers('ps_me', '', { offset, limit: 30 });
    all.push(...page.people.map(p => p.id));
    more = page.hasMore;
  }
  assert.equal(new Set(all).size, all.length);
  for (const id of ['ps_stranger', 'ps_crowd39']) assert.ok(all.includes(id), id);
  for (const id of ['ps_banned', 'ps_frozen', 'bot_ps']) assert.ok(!all.includes(id), id);
});

test('mentions use the same search, yourself included', { skip }, async () => {
  assert.equal((await C.searchMentionable('ps_me', 'ბატონიმაქსი'))[0]?.id, 'ps_me');
  assert.deepEqual(await C.searchMentionable('ps_me', '   '), []);
});

test('invites find by the same reading of a name, and still never offer yourself', { skip }, async () => {
  const found = (await F.getPeopleToInvite('ps_followed', 'ბატონიმაქსი')).map(p => p.profileId);
  assert.deepEqual(found, ['ps_me']);
  assert.deepEqual((await F.getPeopleToInvite('ps_me', 'ბატონიმაქსი')).map(p => p.profileId), []);
});

test('story tags are real players under their real names, yourself allowed', { skip }, async () => {
  const story = await C.createStory('ps_me', 'data:image/jpeg;base64,' + 'A'.repeat(300), 'x', [
    { id: 'ps_me', username: 'ყალბი' }, { id: 'ps_followed', username: 'ყალბი' }, { id: 'ps_followed', username: 'ყალბი' },
    { id: 'ps_banned', username: 'მაქსი ბანი' }, { id: 'nobody', username: 'არავინ' },
  ]);
  assert.deepEqual(story.tags, [{ id: 'ps_me', username: 'ბატონი მაქსი' }, { id: 'ps_followed', username: 'ნინო' }]);
  await db.sql`UPDATE players SET username = 'ნინა' WHERE id = 'ps_followed'`;
  const shown = (await C.listActiveStories('ps_me')).flatMap(g => g.stories).find(s => s.id === story.id);
  assert.deepEqual(shown?.tags?.map(t => t.username), ['ბატონი მაქსი', 'ნინა']);
});

test('a story kept from before, with its old tags, still lists', { skip }, async () => {
  const now = Date.now();
  await db.sql`INSERT INTO community_stories (id, author_id, image_url, caption, created_at, expires_at, tags)
    VALUES ('ps_old', 'ps_me', 'data:image/jpeg;base64,AAAA', 'ძველი', ${now}, ${now + 60_000}, '[{"id":"ps_stranger","username":"ძველი სახელი"},{"id":"gone","username":"x"}]')`;
  const old = (await C.listActiveStories('ps_me')).flatMap(g => g.stories).find(s => s.id === 'ps_old');
  assert.deepEqual(old?.tags, [{ id: 'ps_stranger', username: 'ალექსი' }]);
});

test('typing is allowed, a flood is not', () => {
  return import('./playerSearch.js').then(P => {
    let ok = 0;
    for (let i = 0; i < 100; i++) if (P.allowSearch('flood', 1000)) ok++;
    assert.equal(ok, 20);
    assert.equal(P.allowSearch('flood', 2000), true);
  });
});
