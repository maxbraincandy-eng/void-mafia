/**
 * ნდობა თუ ღალატი — the board and the last games. Small tables, made here the first time they are needed:
 *
 *   trust_stats   one row per player for all time and for the month: games, wins, points, how often they trusted.
 *   trust_games   the last games: the winners and every player's place, points and trust.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
export const countable = (r) => !r.bots && r.players.filter(p => !p.userId.startsWith('bot:')).length >= 2;
export const seasonOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
let ready = null;
export function ensureSchema() {
    if (!ready) {
        ready = (async () => {
            await sql `
        CREATE TABLE IF NOT EXISTS trust_stats (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, points INTEGER NOT NULL DEFAULT 0,
          splits INTEGER NOT NULL DEFAULT 0, steals INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
            await sql `CREATE INDEX IF NOT EXISTS idx_trust_stats_wins ON trust_stats (season, wins DESC, points DESC)`;
            await sql `CREATE TABLE IF NOT EXISTS trust_games (id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, winners TEXT NOT NULL, rows TEXT NOT NULL DEFAULT '[]')`;
        })().catch(e => { ready = null; throw e; });
    }
    return ready;
}
const num = (v) => Number(v ?? 0) || 0;
const parseJson = (text, d) => { try {
    const v = JSON.parse(String(text ?? ''));
    return (v ?? d);
}
catch {
    return d;
} };
export async function recordMatch(rec) {
    if (!countable(rec))
        return;
    await ensureSchema();
    const ids = rec.players.map(p => p.userId);
    const known = new Set((await sql `SELECT id FROM players WHERE id = ANY(${ids})`).map(r => String(r.id)));
    const season = seasonOf(rec.at);
    await sql.begin(async (tx) => {
        for (const p of rec.players.filter(x => known.has(x.userId))) {
            for (const s of ['all', season]) {
                await tx `
          INSERT INTO trust_stats (player_id, season, matches, wins, points, splits, steals, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${Math.round(p.points)}, ${p.splits}, ${p.steals}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = trust_stats.matches + 1, wins = trust_stats.wins + EXCLUDED.wins, points = trust_stats.points + EXCLUDED.points,
            splits = trust_stats.splits + EXCLUDED.splits, steals = trust_stats.steals + EXCLUDED.steals, updated_at = EXCLUDED.updated_at
        `;
            }
        }
        await tx `INSERT INTO trust_games (at, winners, rows) VALUES (${rec.at}, ${JSON.stringify(rec.winners)}, ${JSON.stringify(rec.rows)})`;
        await tx `DELETE FROM trust_games WHERE id NOT IN (SELECT id FROM trust_games ORDER BY id DESC LIMIT 60)`;
    });
}
export async function getBoard(scope, userId, now = Date.now(), limit = 30) {
    await ensureSchema();
    const key = seasonOf(now);
    const season = scope === 'season' ? key : 'all';
    const lim = Math.min(100, Math.max(1, limit));
    const shape = (r) => {
        const splits = num(r.splits), steals = num(r.steals);
        return {
            matches: num(r.matches), wins: num(r.wins), points: num(r.points), splits, steals,
            trust: splits + steals ? Math.round((splits / (splits + steals)) * 100) : null,
            rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
            avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), r.avatar_url ?? null),
        };
    };
    const query = (filter) => sql `
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.points DESC, s.matches ASC, s.player_id) AS pos
        FROM trust_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql `WHERE r.player_id = ${userId}` : sql `ORDER BY r.pos LIMIT ${lim}`}`;
    const rows = (await query('top')).map(shape);
    let me = null;
    if (userId && !rows.some(r => r.userId === userId)) {
        const [m] = await query('me');
        if (m)
            me = shape(m);
    }
    // the most trusting and the most treacherous, among those with a few games behind them
    const by = (dir) => sql `
    SELECT s.*, p.username, p.avatar, p.avatar_url, 0 AS pos FROM trust_stats s LEFT JOIN players p ON p.id = s.player_id
     WHERE s.season = ${season} AND s.matches >= 2 AND (s.splits + s.steals) > 0
     ORDER BY ${dir === 'saint' ? sql `(s.splits::float / (s.splits + s.steals)) DESC` : sql `(s.steals::float / (s.splits + s.steals)) DESC`}, s.matches DESC LIMIT 5`;
    const saints = (await by('saint')).map(shape);
    const snakes = (await by('snake')).map(shape);
    const recent = (await sql `SELECT * FROM trust_games ORDER BY id DESC LIMIT 20`).map(r => ({
        at: num(r.at), winners: parseJson(r.winners, []), rows: parseJson(r.rows, []),
    }));
    return { rows, me, seasonKey: key, recent, saints, snakes };
}
//# sourceMappingURL=trustStats.js.map