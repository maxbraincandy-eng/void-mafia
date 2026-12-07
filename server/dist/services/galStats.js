/**
 * გალერეა — what each player has made of it, who is first, and the hall of fame.
 *
 *   gal_stats  one row per player for all time and one for the month: matches played and won, points, rounds won
 *              (the drawing with most votes), votes received.
 *   gal_fame   the drawings that won a round and got at least one vote, newest first: the strokes, the prompt, the
 *              author — shown on the board as pictures.
 *
 * Only a match with at least three people is kept, and only for somebody with a profile.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
export const noTotals = () => ({ matches: 0, wins: 0, points: 0, roundsWon: 0, votes: 0, best: 0 });
export const seasonOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
export function countable(r) {
    return r.players.length >= 3 && r.players.some(p => p.score > 0);
}
let ready = null;
export function ensureSchema() {
    if (!ready) {
        ready = (async () => {
            await sql `
        CREATE TABLE IF NOT EXISTS gal_stats (
          player_id  TEXT    NOT NULL,
          season     TEXT    NOT NULL,
          matches    INTEGER NOT NULL DEFAULT 0,
          wins       INTEGER NOT NULL DEFAULT 0,
          points     BIGINT  NOT NULL DEFAULT 0,
          rounds_won INTEGER NOT NULL DEFAULT 0,
          votes      INTEGER NOT NULL DEFAULT 0,
          best       INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT  NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
            await sql `CREATE INDEX IF NOT EXISTS idx_gal_stats_wins ON gal_stats (season, wins DESC, points DESC)`;
            await sql `
        CREATE TABLE IF NOT EXISTS gal_fame (
          id      BIGSERIAL PRIMARY KEY,
          at      BIGINT  NOT NULL,
          prompt  TEXT    NOT NULL,
          twist   TEXT    NOT NULL,
          user_id TEXT    NOT NULL,
          name    TEXT    NOT NULL,
          votes   INTEGER NOT NULL,
          strokes TEXT    NOT NULL
        )
      `;
        })().catch(e => { ready = null; throw e; });
    }
    return ready;
}
const num = (v) => Number(v ?? 0) || 0;
function totals(r) {
    if (!r)
        return noTotals();
    return { matches: num(r.matches), wins: num(r.wins), points: num(r.points), roundsWon: num(r.rounds_won), votes: num(r.votes), best: num(r.best) };
}
export async function recordMatch(rec) {
    if (!countable(rec))
        return;
    await ensureSchema();
    const known = new Set((await sql `SELECT id FROM players WHERE id IN ${sql(rec.players.map(p => p.userId))}`).map(r => String(r.id)));
    const season = seasonOf(rec.at);
    await sql.begin(async (tx) => {
        for (const p of rec.players.filter(x => known.has(x.userId))) {
            for (const s of ['all', season]) {
                await tx `
          INSERT INTO gal_stats (player_id, season, matches, wins, points, rounds_won, votes, best, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.score}, ${p.roundsWon}, ${p.votes}, ${p.score}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = gal_stats.matches + 1, wins = gal_stats.wins + EXCLUDED.wins, points = gal_stats.points + EXCLUDED.points,
            rounds_won = gal_stats.rounds_won + EXCLUDED.rounds_won, votes = gal_stats.votes + EXCLUDED.votes,
            best = GREATEST(gal_stats.best, EXCLUDED.best), updated_at = EXCLUDED.updated_at
        `;
            }
        }
        for (const f of rec.fame.filter(x => known.has(x.userId))) {
            await tx `INSERT INTO gal_fame (at, prompt, twist, user_id, name, votes, strokes) VALUES (${rec.at}, ${f.prompt}, ${f.twist}, ${f.userId}, ${f.nickname}, ${f.votes}, ${JSON.stringify(f.strokes)})`;
        }
        await tx `DELETE FROM gal_fame WHERE id NOT IN (SELECT id FROM gal_fame ORDER BY id DESC LIMIT 40)`;
    });
}
function strokesOf(text) {
    try {
        const a = JSON.parse(String(text ?? '[]'));
        return Array.isArray(a) ? a : [];
    }
    catch {
        return [];
    }
}
export async function getBoard(scope, userId, now = Date.now(), limit = 30) {
    await ensureSchema();
    const key = seasonOf(now);
    const season = scope === 'season' ? key : 'all';
    const lim = Math.min(100, Math.max(1, limit));
    const shape = (r) => ({
        ...totals(r), rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
        avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), r.avatar_url ?? null),
    });
    const query = (filter) => sql `
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.points DESC, s.matches ASC, s.player_id) AS pos
        FROM gal_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql `WHERE r.player_id = ${userId}` : sql `ORDER BY r.pos LIMIT ${lim}`}`;
    const rows = (await query('top')).map(shape);
    let me = null;
    if (userId && !rows.some(r => r.userId === userId)) {
        const [m] = await query('me');
        if (m)
            me = shape(m);
    }
    const fame = (await sql `SELECT * FROM gal_fame ORDER BY id DESC LIMIT 12`).map(r => ({
        at: num(r.at), prompt: String(r.prompt), twist: String(r.twist), userId: String(r.user_id), name: String(r.name), votes: num(r.votes), strokes: strokesOf(r.strokes),
    }));
    return { rows, me, seasonKey: key, fame };
}
//# sourceMappingURL=galStats.js.map