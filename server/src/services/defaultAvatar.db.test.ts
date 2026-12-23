import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.LIVE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const db = url ? await import('../db.js') : null as any;
const da = url ? await import('./defaultAvatar.js') : null as any;
const ps = url ? await import('./playerService.js') : null as any;
const coins = url ? await import('./coinService.js') : null as any;
after(async () => { if (!url) return; await db.sql`DELETE FROM players WHERE id LIKE ${'da_%_' + stamp}`; await db.sql.end({ timeout: 1 }); });

const PHOTO = 'data:image/jpeg;base64,AAAA';
const stamp = Date.now().toString(36);
let n = 0;
const add = async (id: string, avatarUrl: string | null) => {
  // public_id is set: initializeDatabase (re-run by other test files) numbers any player without one
  await db.sql`INSERT INTO players (id, username, avatar, public_id, joined_at, last_seen_at, avatar_url) VALUES (${id}, ${id}, '🕵', ${8_000_000 + (Date.now() % 900_000) + n++}, ${Date.now()}, ${Date.now()}, ${avatarUrl})`;
};
const urlOf = async (id: string): Promise<string> => (await db.sql`SELECT avatar_url FROM players WHERE id = ${id}`)[0]!.avatar_url;

test('only players without a picture get a portrait; an uploaded one is never touched', { skip: !url }, async () => {
  await db.initializeDatabase();
  await db.sql`DROP TRIGGER IF EXISTS players_default_avatar ON players`;
  const own = `da_own_${stamp}`, none = `da_none_${stamp}`, blank = `da_blank_${stamp}`;
  await add(own, PHOTO); await add(none, null); await add(blank, '');
  const legacy = `da_link_${stamp}`;
  await add(legacy, null);
  await db.sql`UPDATE players SET avatar = 'https://example.com/me.jpg' WHERE id = ${legacy}`;
  assert.ok(await da.ensureDefaultAvatars() >= 2);
  assert.equal(await urlOf(own), PHOTO);
  assert.equal(await urlOf(legacy), null, 'an old account with a picture link was given a portrait');
  for (const id of [none, blank]) assert.match(await urlOf(id), /^\/avatars\/void-(0[1-9]|1[01])\.webp$/);
  assert.equal(await da.ensureDefaultAvatars(), 0);
  const c = await da.avatarCounts();
  assert.ok(c.own >= 1 && c.portraits >= 2 && c.total >= c.own + c.portraits);

  // a new account has one at once; removing a photo brings the same portrait back
  const fresh = `da_new_${stamp}`;
  await add(fresh, null);
  const first = await urlOf(fresh);
  assert.ok(da.isDefaultAvatar(first));
  await ps.updateAvatarUrl(fresh, PHOTO);
  assert.equal(await urlOf(fresh), PHOTO);
  await ps.updateAvatarUrl(fresh, null);
  assert.equal(await urlOf(fresh), first);
});

test('a portrait is not "a photo" for the profile-completion coins', { skip: !url }, async () => {
  const id = `da_bonus_${stamp}`;
  await add(id, null);
  await db.sql`UPDATE players SET community_cover_url = ${PHOTO} WHERE id = ${id}`;
  assert.equal((await coins.checkProfileCompletionBonus(id)).awarded, false);
});
