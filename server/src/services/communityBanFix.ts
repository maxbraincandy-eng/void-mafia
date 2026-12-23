import { sql } from '../db.js';

/**
 * One-time repair of feed bans that came out 1000 times too long: until v841 the moderation panel's button sent
 * milliseconds where the server expects seconds („1 hour“ was 41 days).
 *
 * Which rows: issued before the fix went live, timed (not permanent), and longer than 30 days. The only other way to
 * make a feed ban (report handling) refuses anything over 30 days, so a correct ban cannot match. The old end is kept
 * in `expires_before_fix`, and a repaired row is never touched again.
 */
export const FIXED_SINCE = Date.parse('2026-12-23T05:23:00Z');   // v841 started serving
const THIRTY_DAYS_MS = 30 * 86_400_000;

export async function repairInflatedCommunityBans(now = Date.now()): Promise<{ fixed: number; ended: number }> {
  await sql`ALTER TABLE community_bans ADD COLUMN IF NOT EXISTS expires_before_fix BIGINT`;
  const rows = await sql`
    UPDATE community_bans
       SET expires_before_fix = expires_at,
           expires_at = issued_at + ((expires_at - issued_at) / 1000)
     WHERE expires_before_fix IS NULL
       AND issued_at < ${FIXED_SINCE}
       AND expires_at > 0
       AND expires_at - issued_at > ${THIRTY_DAYS_MS}
    RETURNING expires_at, active` as any[];
  return { fixed: rows.length, ended: rows.filter(r => Number(r.active) === 1 && Number(r.expires_at) <= now).length };
}
