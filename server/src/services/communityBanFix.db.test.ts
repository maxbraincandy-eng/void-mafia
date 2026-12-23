import { test, after } from 'node:test';
import assert from 'node:assert/strict';

const url = process.env.LIVE_TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;
const db = url ? await import('../db.js') : null as any;
const fx = url ? await import('./communityBanFix.js') : null as any;
const cs = url ? await import('./communityService.js') : null as any;
const stamp = Date.now().toString(36);
after(async () => { if (!url) return; await db.sql`DELETE FROM community_bans WHERE id LIKE ${'fx_%_' + stamp}`; await db.sql.end({ timeout: 1 }); });

const HOUR = 3_600_000;

test('only the 1000-times-too-long feed bans are shortened, once', { skip: !url }, async () => {
  await db.initializeDatabase();
  const old = fx.FIXED_SINCE - 2 * 86_400_000;
  const add = (k: string, issued: number, length: number) => db.sql`
    INSERT INTO community_bans (id, player_id, banned_by, reason, issued_at, expires_at, active)
    VALUES (${`fx_${k}_${stamp}`}, ${`fxp_${k}_${stamp}`}, 'mod', 'x', ${issued}, ${length ? issued + length : 0}, 1)`;
  const end = async (k: string) => Number((await db.sql`SELECT expires_at FROM community_bans WHERE id = ${`fx_${k}_${stamp}`}`)[0]!.expires_at);
  await add('hour', old, HOUR * 1000);              // „1 hour“ from the button
  await add('long', old, 2000 * HOUR * 1000);       // a long one: still more than 30 days after the repair
  await add('report', old, 30 * 24 * HOUR);         // report handling: 30 days, correct
  await add('forever', old, 0);
  await add('new', fx.FIXED_SINCE + 1000, 365 * 24 * HOUR);   // given after the fix: correct

  const r = await fx.repairInflatedCommunityBans();
  assert.ok(r.fixed >= 2 && r.ended >= 1);
  assert.equal(await end('hour'), old + HOUR);
  assert.equal(await end('long'), old + 2000 * HOUR);
  assert.equal(await end('report'), old + 30 * 24 * HOUR);
  assert.equal(await end('forever'), 0);
  assert.equal(await end('new'), fx.FIXED_SINCE + 1000 + 365 * 24 * HOUR);

  assert.equal((await fx.repairInflatedCommunityBans()).fixed, 0, 'a second run shortened something again');
  assert.equal(await end('long'), old + 2000 * HOUR);
  assert.equal(await cs.getActiveCommunityBan(`fxp_hour_${stamp}`), null, 'an hour-long ban from days ago is over');
  assert.ok(await cs.getActiveCommunityBan(`fxp_forever_${stamp}`));
});
