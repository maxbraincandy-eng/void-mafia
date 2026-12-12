/**
 * ლუდო — the board and the last games. Small tables, made here the first time they are needed:
 *
 *   lk_stats   one row per player for all time and for the month: games, wins, second places, captures, pieces brought home.
 *   lk_games   the last games: the winners and every player's place.
 *
 * Every finished game with a person in it counts, bots or not (at least two seats at the table).
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';

export interface MatchRecord {
  at: number;
  players: Array<{ userId: string; nickname: string; won: boolean; place: number; captures: number; home: number }>;
  winners: string[];
  rows: Array<{ name: string; place: number; color: string; captures: number }>;
}

export interface Totals { matches: number; wins: number; seconds: number; captures: number; home: number }
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null }
export interface Recent { at: number; winners: string[]; rows: MatchRecord['rows'] }
export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; recent: Recent[] }

export const countable = (r: MatchRecord): boolean => r.players.length >= 1 && r.rows.length >= 2;
export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS lk_stats (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0,
          captures INTEGER NOT NULL DEFAULT 0, home INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_lk_stats_wins ON lk_stats (season, wins DESC, matches ASC)`;
      await sql`CREATE TABLE IF NOT EXISTS lk_games (id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, winners TEXT NOT NULL, rows TEXT NOT NULL DEFAULT '[]')`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
const parseJson = <T>(text: unknown, d: T): T => { try { const v = JSON.parse(String(text ?? '')) as unknown; return (v ?? d) as T; } catch { return d; } };

export async function recordMatch(rec: MatchRecord): Promise<void> {
  if (!countable(rec)) return;
  await ensureSchema();
  const ids = rec.players.map(p => p.userId);
  const known = new Set((await sql<Array<{ id: string }>>`SELECT id FROM players WHERE id = ANY(${ids})`).map(r => String(r.id)));
  const season = seasonOf(rec.at);
  await sql.begin(async tx => {
    for (const p of rec.players.filter(x => known.has(x.userId))) {
      for (const s of ['all', season]) {
        await tx`
          INSERT INTO lk_stats (player_id, season, matches, wins, seconds, captures, home, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.place === 2 ? 1 : 0}, ${p.captures}, ${p.home}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = lk_stats.matches + 1, wins = lk_stats.wins + EXCLUDED.wins, seconds = lk_stats.seconds + EXCLUDED.seconds,
            captures = lk_stats.captures + EXCLUDED.captures, home = lk_stats.home + EXCLUDED.home, updated_at = EXCLUDED.updated_at
        `;
      }
    }
    await tx`INSERT INTO lk_games (at, winners, rows) VALUES (${rec.at}, ${JSON.stringify(rec.winners)}, ${JSON.stringify(rec.rows)})`;
    await tx`DELETE FROM lk_games WHERE id NOT IN (SELECT id FROM lk_games ORDER BY id DESC LIMIT 60)`;
  });
}

export async function getBoard(scope: Scope, userId: string | null, now: number = Date.now(), limit = 30): Promise<Board> {
  await ensureSchema();
  const key = seasonOf(now);
  const season = scope === 'season' ? key : 'all';
  const lim = Math.min(100, Math.max(1, limit));
  const shape = (r: Record<string, unknown>): BoardRow => ({
    matches: num(r.matches), wins: num(r.wins), seconds: num(r.seconds), captures: num(r.captures), home: num(r.home),
    rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
    avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
  });
  const query = (filter: 'top' | 'me') => sql<Record<string, unknown>[]>`
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.seconds DESC, s.matches ASC, s.player_id) AS pos
        FROM lk_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  const recent = (await sql<Record<string, unknown>[]>`SELECT * FROM lk_games ORDER BY id DESC LIMIT 20`).map(r => ({
    at: num(r.at), winners: parseJson<string[]>(r.winners, []), rows: parseJson<Recent['rows']>(r.rows, []),
  }));
  return { rows, me, seasonKey: key, recent };
}
