/**
 * Finding a player by name, one way everywhere: story tags, @-mentions, gifts, invites, community search.
 *
 * A name is matched as it reads, not as it is stored: capitals (Georgian Mtavruli included), double or missing spaces,
 * invisible characters and look-alike letter forms do not stop "ბატონი მაქსი" from being found. "#412" finds by number.
 * Only what every profile already shows leaves this file.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';

const MTAVRULI = String.fromCharCode(...[...range(0x1c90, 0x1cba), ...range(0x1cbd, 0x1cbf)]);
const MKHEDRULI = String.fromCharCode(...[...range(0x10d0, 0x10fa), ...range(0x10fd, 0x10ff)]);
// Spaces of every kind, zero-width joiners and the blank "filler" letters that names are padded with.
const BLANKS = '\u00a0\u00ad\u115f\u1160\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2800\u3000\u3164\ufeff\uffa0';

function range(a: number, b: number): number[] { return Array.from({ length: b - a + 1 }, (_, i) => a + i); }

/** The form names are compared in. Mirrored in client/src/utils/nameKey.ts. */
export function nameKey(s: string): string {
  return s.normalize('NFKC')
    .replace(/[\u1c90-\u1cba\u1cbd-\u1cbf]/g, c => MKHEDRULI[MTAVRULI.indexOf(c)]!)
    .toLowerCase()
    .replace(new RegExp(`[\\s${BLANKS}]+`, 'g'), '');
}

/** The same form, in SQL, for a players.username column. */
const keyOf = (column: string) =>
  sql`regexp_replace(lower(translate(normalize(${sql(column)}, NFKC), ${MTAVRULI}, ${MKHEDRULI})), ${`[[:space:]${BLANKS}]+`}, '', 'g')`;

const esc = (s: string) => s.replace(/[\\%_]/g, m => '\\' + m);

/** What was typed, ready to match: the name key, and the player number when it is one. */
export function parseNameQuery(q: unknown): { key: string; num: string } {
  const text = String(q ?? '').trim().slice(0, 40).replace(/^@+/, '');
  const num = /^#?\d{1,9}$/.test(text) ? text.replace('#', '') : '';
  return { key: nameKey(text), num };
}

/** `WHERE` fragment: the row matches what was typed. */
export function nameMatches(q: unknown, column = 'username', numberColumn = 'public_id') {
  const { key, num } = parseNameQuery(q);
  if (!key) return sql`FALSE`;
  return sql`(${keyOf(column)} LIKE ${'%' + esc(key) + '%'} OR CAST(${sql(numberColumn)} AS TEXT) = ${num})`;
}

/** Accounts nobody can pick: bots, frozen accounts and players who are banned right now. `alias` is the players row. */
export function pickable(alias = 'p') {
  return sql`${sql(alias)}.id NOT LIKE 'bot\\_%' AND COALESCE(${sql(alias)}.account_frozen, 0) = 0
    AND NOT EXISTS (SELECT 1 FROM bans b WHERE b.player_id = ${sql(alias)}.id AND b.active = 1 AND b.expires_at > ${Date.now()})`;
}

export interface PlayerHit {
  id: string; username: string; avatar: string; avatarUrl: string | null; publicId: number | null;
  relation: 'self' | 'following' | 'follower' | 'none';
}

/**
 * With nothing typed: a list to browse — me, the people I follow and my friends, my followers, then everyone else by name.
 * With something typed: every player whose name matches; the exact name first, then my people, then names that start so.
 */
export async function findPlayers(
  viewerId: string, q: unknown, opts: { limit?: number; offset?: number; includeSelf?: boolean } = {},
): Promise<{ people: PlayerHit[]; hasMore: boolean }> {
  const limit = Math.min(50, Math.max(1, Math.floor(Number(opts.limit) || 30)));
  const offset = Math.min(100_000, Math.max(0, Math.floor(Number(opts.offset) || 0)));
  const includeSelf = opts.includeSelf !== false;
  const typed = String(q ?? '').trim();
  const { key } = parseNameQuery(typed);
  if (typed && !key) return { people: [], hasMore: false };

  const rows = await sql`
    WITH mine AS (
      SELECT following_id AS id, 3 AS rank FROM follows WHERE follower_id = ${viewerId}
      UNION ALL
      SELECT CASE WHEN from_id = ${viewerId} THEN to_id ELSE from_id END, 3 FROM friendships
        WHERE (from_id = ${viewerId} OR to_id = ${viewerId}) AND status = 'accepted'
      UNION ALL
      SELECT follower_id, 2 FROM follows WHERE following_id = ${viewerId}
    ), known AS (SELECT id, MAX(rank) AS rank FROM mine GROUP BY id)
    SELECT p.id, p.username, p.avatar, p.avatar_url, p.public_id,
           CASE WHEN p.id = ${viewerId} THEN 4 ELSE COALESCE(k.rank, 0) END AS rank
      FROM players p LEFT JOIN known k ON k.id = p.id
     WHERE ${pickable('p')}
       ${includeSelf ? sql`` : sql`AND p.id <> ${viewerId}`}
       ${key ? sql`AND ${nameMatches(typed, 'p.username', 'p.public_id')}` : sql``}
     ORDER BY
       ${key ? sql`(${keyOf('p.username')} = ${key}) DESC,` : sql``}
       rank DESC,
       ${key ? sql`(${keyOf('p.username')} LIKE ${esc(key) + '%'}) DESC,` : sql``}
       lower(p.username), p.id
     LIMIT ${limit + 1} OFFSET ${offset}
  ` as any[];

  return {
    hasMore: rows.length > limit,
    people: rows.slice(0, limit).map(r => ({
      id: r.id, username: r.username, avatar: r.avatar, avatarUrl: lightAvatar(r.id, r.avatar_url),
      publicId: r.public_id != null ? Number(r.public_id) : null,
      relation: Number(r.rank) === 4 ? 'self' : Number(r.rank) === 3 ? 'following' : Number(r.rank) === 2 ? 'follower' : 'none',
    })),
  };
}

// ── A small allowance per player: typing is never cut off, a script cannot walk the whole table. ──
const BURST = 20, PER_SECOND = 4;
const buckets = new Map<string, { left: number; at: number }>();

export function allowSearch(playerId: string, now = Date.now()): boolean {
  const b = buckets.get(playerId) ?? { left: BURST, at: now };
  b.left = Math.min(BURST, b.left + ((now - b.at) / 1000) * PER_SECOND);
  b.at = now;
  if (buckets.size > 5000) buckets.clear();
  buckets.set(playerId, b);
  if (b.left < 1) return false;
  b.left -= 1;
  return true;
}
