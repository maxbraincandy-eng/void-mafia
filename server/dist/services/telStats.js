/**
 * გატეხილი ტელეფონი — what each player has made of it, who is first, and the hall of fame of the funniest chains.
 *
 *   tel_stats  one row per player for all time and one for the month: matches, matches won (most laughs), laughs got, best.
 *   tel_fame   the funniest chain of a match (the most laughs), newest first: its phrases and drawings, shown as a story.
 *
 * Only a match with at least four people is kept, and only for somebody with a profile.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
export const noTotals = () => ({ matches: 0, wins: 0, laughs: 0, best: 0 });
export const seasonOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
export const countable = (r) => r.players.length >= 4 && r.players.some(p => p.score > 0);
let ready = null;
export function ensureSchema() {
    if (!ready) {
        ready = (async () => {
            await sql `
        CREATE TABLE IF NOT EXISTS tel_stats (
          player_id  TEXT    NOT NULL,
          season     TEXT    NOT NULL,
          matches    INTEGER NOT NULL DEFAULT 0,
          wins       INTEGER NOT NULL DEFAULT 0,
          laughs     INTEGER NOT NULL DEFAULT 0,
          best       INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT  NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
            await sql `CREATE INDEX IF NOT EXISTS idx_tel_stats_wins ON tel_stats (season, wins DESC, laughs DESC)`;
            await sql `
        CREATE TABLE IF NOT EXISTS tel_fame (
          id      BIGSERIAL PRIMARY KEY,
          at      BIGINT  NOT NULL,
          owner   TEXT    NOT NULL,
          laughs  INTEGER NOT NULL,
          entries TEXT    NOT NULL
        )
      `;
        })().catch(e => { ready = null; throw e; });
    }
    return ready;
}
const num = (v) => Number(v ?? 0) || 0;
const totals = (r) => (r ? { matches: num(r.matches), wins: num(r.wins), laughs: num(r.laughs), best: num(r.best) } : noTotals());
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
          INSERT INTO tel_stats (player_id, season, matches, wins, laughs, best, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.score}, ${p.score}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = tel_stats.matches + 1, wins = tel_stats.wins + EXCLUDED.wins, laughs = tel_stats.laughs + EXCLUDED.laughs,
            best = GREATEST(tel_stats.best, EXCLUDED.best), updated_at = EXCLUDED.updated_at
        `;
            }
        }
        if (rec.fame) {
            await tx `INSERT INTO tel_fame (at, owner, laughs, entries) VALUES (${rec.at}, ${rec.fame.ownerName}, ${rec.fame.laughs}, ${JSON.stringify(rec.fame.entries)})`;
            await tx `DELETE FROM tel_fame WHERE id NOT IN (SELECT id FROM tel_fame ORDER BY id DESC LIMIT 30)`;
        }
    });
}
function entriesOf(text) {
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
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.laughs DESC, s.matches ASC, s.player_id) AS pos
        FROM tel_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql `WHERE r.player_id = ${userId}` : sql `ORDER BY r.pos LIMIT ${lim}`}`;
    const rows = (await query('top')).map(shape);
    let me = null;
    if (userId && !rows.some(r => r.userId === userId)) {
        const [m] = await query('me');
        if (m)
            me = shape(m);
    }
    const fame = (await sql `SELECT * FROM tel_fame ORDER BY id DESC LIMIT 8`).map(r => ({ at: num(r.at), ownerName: String(r.owner), laughs: num(r.laughs), entries: entriesOf(r.entries) }));
    return { rows, me, seasonKey: key, fame };
}
//# sourceMappingURL=telStats.js.map