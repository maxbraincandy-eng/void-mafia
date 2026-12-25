/** The staff list shows when somebody was last here — not when they joined. */
import { test } from 'node:test';
import { strict as assert } from 'assert';

const url = process.env.LIVE_TEST_DATABASE_URL;

test('getPlayersFast carries last_seen_at', { skip: url ? false : 'no database' }, async () => {
  process.env.DATABASE_URL = url;
  const db = await import('./db.js');
  await db.initializeDatabase();
  const P = await import('./services/playerService.js');
  const id = `seen_${Date.now()}`;
  const joined = Date.now() - 200 * 86_400_000, seen = Date.now() - 3_600_000;
  await db.sql`INSERT INTO players (id, username, avatar, joined_at, last_seen_at, public_id) VALUES (${id}, 'seen', '🙂', ${joined}, ${seen}, ${900000 + Math.floor(Math.random() * 90000)})`;
  try {
    const row = (await P.getPlayersFast()).find(p => p.id === id);
    assert.equal(row?.lastSeenAt, seen);
  } finally {
    await db.sql`DELETE FROM players WHERE id = ${id}`;
  }
});
