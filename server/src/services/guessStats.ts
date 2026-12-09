/**
 * გამოიცანი მოთამაშე — the board, and how well the community knows each name. Small tables, made the first time:
 *
 *   guess_stats   one row per player for all time and for the month: games, wins, names described, guessed, stolen.
 *   guess_names   one row per name on the list: how often it came up, how often it was guessed, how fast.
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';

export interface MatchRecord {
  at: number;
  players: Array<{ userId: string; nickname: string; won: boolean; described: number; guessed: number; steals: number }>;
  score: { red: number; blue: number };
  winner: 'red' | 'blue' | null;
  names: Array<{ name: string; guessed: boolean; ms: number }>;
}

export type Scope = 'all' | 'season';
export interface BoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; described: number; guessed: number; steals: number }
export interface NameRow { name: string; shown: number; guessed: number; rate: number; avgSecs: number | null }
export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; known: NameRow[]; unknown: NameRow[] }

export const countable = (r: MatchRecord): boolean => r.players.length >= 4;
export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS guess_stats (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0, described INTEGER NOT NULL DEFAULT 0,
          guessed INTEGER NOT NULL DEFAULT 0, steals INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS guess_names (
          name TEXT PRIMARY KEY, shown INTEGER NOT NULL DEFAULT 0, guessed INTEGER NOT NULL DEFAULT 0,
          total_ms BIGINT NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0
        )
      `;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;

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
          INSERT INTO guess_stats (player_id, season, matches, wins, described, guessed, steals, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.described}, ${p.guessed}, ${p.steals}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = guess_stats.matches + 1, wins = guess_stats.wins + EXCLUDED.wins, described = guess_stats.described + EXCLUDED.described,
            guessed = guess_stats.guessed + EXCLUDED.guessed, steals = guess_stats.steals + EXCLUDED.steals, updated_at = EXCLUDED.updated_at
        `;
      }
    }
    for (const n of rec.names) {
      await tx`
        INSERT INTO guess_names (name, shown, guessed, total_ms, updated_at) VALUES (${n.name}, 1, ${n.guessed ? 1 : 0}, ${n.guessed ? Math.round(n.ms) : 0}, ${rec.at})
        ON CONFLICT (name) DO UPDATE SET shown = guess_names.shown + 1, guessed = guess_names.guessed + EXCLUDED.guessed,
          total_ms = guess_names.total_ms + EXCLUDED.total_ms, updated_at = EXCLUDED.updated_at
      `;
    }
  });
}

export async function getBoard(scope: Scope, userId: string | null, now: number = Date.now(), limit = 30): Promise<Board> {
  await ensureSchema();
  const key = seasonOf(now);
  const season = scope === 'season' ? key : 'all';
  const lim = Math.min(100, Math.max(1, limit));
  const shape = (r: Record<string, unknown>): BoardRow => ({
    rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
    avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
    matches: num(r.matches), wins: num(r.wins), described: num(r.described), guessed: num(r.guessed), steals: num(r.steals),
  });
  const query = (filter: 'top' | 'me') => sql<Record<string, unknown>[]>`
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, (s.described + s.guessed + s.steals) DESC, s.matches ASC, s.player_id) AS pos
        FROM guess_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  const nameRow = (r: Record<string, unknown>): NameRow => {
    const shown = num(r.shown), guessed = num(r.guessed);
    return { name: String(r.name), shown, guessed, rate: shown ? Math.round((guessed / shown) * 100) : 0, avgSecs: guessed ? Math.round(num(r.total_ms) / guessed / 100) / 10 : null };
  };
  const known = (await sql<Record<string, unknown>[]>`
    SELECT * FROM guess_names WHERE shown >= 2 AND guessed > 0
     ORDER BY (guessed::float / shown) DESC, (total_ms::float / guessed) ASC LIMIT 10`).map(nameRow);
  const unknown = (await sql<Record<string, unknown>[]>`
    SELECT * FROM guess_names WHERE shown >= 2
     ORDER BY (guessed::float / shown) ASC, shown DESC LIMIT 10`).map(nameRow);
  return { rows, me, seasonKey: key, known, unknown };
}
