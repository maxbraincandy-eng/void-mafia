/**
 * აუქციონი — the strength list, the board and the winners' list. Three small tables, made here the first time they are
 * needed (the game is self-contained):
 *
 *   auc_strength  one line per player: the key of their name and their strength (1–10). Only the owner may put it in
 *                 (a pasted list), and nobody ever sees the numbers in a room — only the rules use them.
 *   auc_stats     one row per player for all time and for the month: matches, team wins, points, coins spent.
 *   auc_recent    the last matches won: the winning team, its score, its best buy.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import { parseStrengthList, nameKey, clampStrength } from './aucCore.js';
export const noTotals = () => ({ matches: 0, wins: 0, points: 0, spent: 0 });
/** A match worth keeping: two people at least, and the points went somewhere. */
export const countable = (r) => r.players.length >= 2 && r.teams.length >= 2 && r.teams.some(t => t.points > 0);
export const seasonOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
let ready = null;
export function ensureSchema() {
    if (!ready) {
        ready = (async () => {
            await sql `CREATE TABLE IF NOT EXISTS auc_strength (key TEXT PRIMARY KEY, name TEXT NOT NULL, strength INTEGER NOT NULL, updated_at BIGINT NOT NULL DEFAULT 0)`;
            await sql `
        CREATE TABLE IF NOT EXISTS auc_stats (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
          points INTEGER NOT NULL DEFAULT 0, spent INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
            await sql `CREATE INDEX IF NOT EXISTS idx_auc_stats_wins ON auc_stats (season, wins DESC, points DESC)`;
            await sql `
        CREATE TABLE IF NOT EXISTS auc_recent (
          id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, winners TEXT NOT NULL, points INTEGER NOT NULL,
          best_buy TEXT NOT NULL DEFAULT '', teams TEXT NOT NULL DEFAULT '[]'
        )
      `;
        })().catch(e => { ready = null; throw e; });
    }
    return ready;
}
/**
 * The owner's pasted list goes in. A name already there is kept as it was (the first line wins), so pasting the same list
 * twice changes nothing. Returns how many were kept, and how many lines were not readable or were repeated.
 */
export async function importStrength(text, now = Date.now()) {
    await ensureSchema();
    const { entries, duplicates, skipped } = parseStrengthList(text);
    let saved = 0;
    for (const e of entries) {
        const r = await sql `
      INSERT INTO auc_strength (key, name, strength, updated_at) VALUES (${e.key}, ${e.name.slice(0, 60)}, ${clampStrength(e.strength)}, ${now})
      ON CONFLICT (key) DO NOTHING
    `;
        saved += r.count ?? 0;
    }
    return { saved, duplicates, skipped };
}
/** The strengths of some people, by their name. Anybody not on the list is the middle of the scale. */
export async function strengthsFor(names) {
    const out = new Map();
    const keys = [...new Set(names.map(nameKey).filter(Boolean))];
    if (keys.length === 0)
        return out;
    await ensureSchema();
    const rows = await sql `SELECT key, strength FROM auc_strength WHERE key = ANY(${keys})`;
    for (const r of rows)
        out.set(r.key, clampStrength(r.strength));
    return out;
}
export async function strengthCount() {
    await ensureSchema();
    const [r] = await sql `SELECT COUNT(*)::int AS n FROM auc_strength`;
    return Number(r?.n ?? 0);
}
const num = (v) => Number(v ?? 0) || 0;
const totals = (r) => (r ? { matches: num(r.matches), wins: num(r.wins), points: num(r.points), spent: num(r.spent) } : noTotals());
const parseJson = (text, d) => { try {
    const v = JSON.parse(String(text ?? ''));
    return (v ?? d);
}
catch {
    return d;
} };
/** Keep one finished match: each player's row for all time and for the month, and the winners' list. */
export async function recordMatch(rec) {
    await ensureSchema();
    const ids = rec.players.map(p => p.userId);
    const known = new Set((await sql `SELECT id FROM players WHERE id = ANY(${ids})`).map(r => String(r.id)));
    const season = seasonOf(rec.at);
    await sql.begin(async (tx) => {
        for (const p of rec.players.filter(x => known.has(x.userId))) {
            for (const s of ['all', season]) {
                await tx `
          INSERT INTO auc_stats (player_id, season, matches, wins, points, spent, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.points}, ${p.spent}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = auc_stats.matches + 1, wins = auc_stats.wins + EXCLUDED.wins,
            points = auc_stats.points + EXCLUDED.points, spent = auc_stats.spent + EXCLUDED.spent, updated_at = EXCLUDED.updated_at
        `;
            }
        }
        const best = Math.max(0, ...rec.teams.filter(t => rec.winners.includes(t.captain)).map(t => t.points));
        await tx `
      INSERT INTO auc_recent (at, winners, points, best_buy, teams)
      VALUES (${rec.at}, ${JSON.stringify(rec.winners)}, ${best}, ${JSON.stringify(rec.bestBuy)}, ${JSON.stringify(rec.teams)})
    `;
        await tx `DELETE FROM auc_recent WHERE id NOT IN (SELECT id FROM auc_recent ORDER BY id DESC LIMIT 60)`;
    });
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
        FROM auc_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql `WHERE r.player_id = ${userId}` : sql `ORDER BY r.pos LIMIT ${lim}`}`;
    const rows = (await query('top')).map(shape);
    let me = null;
    if (userId && !rows.some(r => r.userId === userId)) {
        const [m] = await query('me');
        if (m)
            me = shape(m);
    }
    const recent = (await sql `SELECT * FROM auc_recent ORDER BY id DESC LIMIT 20`).map(r => ({
        at: num(r.at), winners: parseJson(r.winners, []), points: num(r.points),
        bestBuy: parseJson(r.best_buy, null), teams: parseJson(r.teams, []),
    }));
    return { rows, me, seasonKey: key, recent };
}
//# sourceMappingURL=aucStats.js.map