/**
 * ბალისტიქსი — what each player has made of it, and who is first.
 *
 * Two small tables, made here the first time anything needs them (the game is self-contained, and one that can be
 * removed by deleting its files should not leave a table behind in the shared schema):
 *
 *   bx_stats   one row per player for all time and one for the month: matches played, matches won, goals, own goals,
 *              the best combo, the longest winning streak.
 *   bx_recent  the last matches that were won, newest first: who won, the score, the arena — the winners' list.
 *
 * Only a match between at least two people on different sides is kept, and only for somebody with a profile: a match
 * against computer players alone, or a guest's, would be a board anybody could fill. Games on one phone are not kept.
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';

export interface MatchRecord {
  at: number;
  mode: 'solo' | 'duo';
  target: number;
  arena: string;
  /** Points by side, as they ended. */
  scores: number[];
  players: Array<{ userId: string; nickname: string; char: string; team: number; won: boolean; goals: number; own: number; bestCombo: number }>;
}

export interface Totals { matches: number; wins: number; goals: number; own: number; bestCombo: number; bestStreak: number; streak: number }
export const noTotals = (): Totals => ({ matches: 0, wins: 0, goals: 0, own: 0, bestCombo: 0, bestStreak: 0, streak: 0 });
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null }
export interface Recent { at: number; mode: string; target: number; arena: string; score: string; winners: Array<{ userId: string; name: string; char: string }>; losers: Array<{ name: string; char: string }> }
export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; recent: Recent[] }

/** "2026-12" — the month, in UTC. */
export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);

/** Whether a match is worth keeping: two people on different sides, and it was played for a while. */
export function countable(r: MatchRecord): boolean {
  const humans = r.players.filter(p => !p.userId.startsWith('bot:'));
  return new Set(humans.map(p => p.team)).size >= 2 && r.scores.some(s => s > 0);
}

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS bx_stats (
          player_id   TEXT    NOT NULL,
          season      TEXT    NOT NULL,
          matches     INTEGER NOT NULL DEFAULT 0,
          wins        INTEGER NOT NULL DEFAULT 0,
          goals       INTEGER NOT NULL DEFAULT 0,
          own         INTEGER NOT NULL DEFAULT 0,
          best_combo  INTEGER NOT NULL DEFAULT 0,
          streak      INTEGER NOT NULL DEFAULT 0,
          best_streak INTEGER NOT NULL DEFAULT 0,
          updated_at  BIGINT  NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_bx_stats_wins ON bx_stats (season, wins DESC, goals DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS bx_recent (
          id      BIGSERIAL PRIMARY KEY,
          at      BIGINT NOT NULL,
          mode    TEXT   NOT NULL,
          target  INTEGER NOT NULL,
          arena   TEXT   NOT NULL,
          score   TEXT   NOT NULL,
          winners TEXT   NOT NULL,
          losers  TEXT   NOT NULL
        )
      `;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
function totals(r: Record<string, unknown> | undefined): Totals {
  if (!r) return noTotals();
  return { matches: num(r.matches), wins: num(r.wins), goals: num(r.goals), own: num(r.own), bestCombo: num(r.best_combo), bestStreak: num(r.best_streak), streak: num(r.streak) };
}

/** Keep one finished match: each person's row for all time and for the month, and the winners' list. */
export async function recordMatch(rec: MatchRecord): Promise<void> {
  if (!countable(rec)) return;
  await ensureSchema();
  const humans = rec.players.filter(p => !p.userId.startsWith('bot:'));
  // only somebody with a profile keeps anything
  const known = new Set((await sql<Array<{ id: string }>>`SELECT id FROM players WHERE id IN ${sql(humans.map(p => p.userId))}`).map(r => String(r.id)));
  const keep = humans.filter(p => known.has(p.userId));
  const season = seasonOf(rec.at);
  await sql.begin(async tx => {
    for (const p of keep) {
      for (const s of ['all', season]) {
        await tx`
          INSERT INTO bx_stats (player_id, season, matches, wins, goals, own, best_combo, streak, best_streak, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.goals}, ${p.own}, ${p.bestCombo}, ${p.won ? 1 : 0}, ${p.won ? 1 : 0}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = bx_stats.matches + 1,
            wins = bx_stats.wins + EXCLUDED.wins,
            goals = bx_stats.goals + EXCLUDED.goals,
            own = bx_stats.own + EXCLUDED.own,
            best_combo = GREATEST(bx_stats.best_combo, EXCLUDED.best_combo),
            streak = CASE WHEN EXCLUDED.wins = 1 THEN bx_stats.streak + 1 ELSE 0 END,
            best_streak = GREATEST(bx_stats.best_streak, CASE WHEN EXCLUDED.wins = 1 THEN bx_stats.streak + 1 ELSE 0 END),
            updated_at = EXCLUDED.updated_at
        `;
      }
    }
    const winners = rec.players.filter(p => p.won).map(p => ({ userId: p.userId, name: p.nickname, char: p.char }));
    const losers = rec.players.filter(p => !p.won).map(p => ({ name: p.nickname, char: p.char }));
    if (winners.length) {
      const top = Math.max(...rec.scores), low = Math.min(...rec.scores.slice(0, new Set(rec.players.map(p => p.team)).size));
      await tx`
        INSERT INTO bx_recent (at, mode, target, arena, score, winners, losers)
        VALUES (${rec.at}, ${rec.mode}, ${rec.target}, ${rec.arena}, ${`${top}:${low}`}, ${JSON.stringify(winners)}, ${JSON.stringify(losers)})
      `;
      await tx`DELETE FROM bx_recent WHERE id NOT IN (SELECT id FROM bx_recent ORDER BY id DESC LIMIT 60)`;
    }
  });
}

function parse<T>(text: unknown): T[] {
  try { const a = JSON.parse(String(text ?? '[]')) as unknown; return Array.isArray(a) ? (a as T[]) : []; } catch { return []; }
}

/** The board: most matches won first, then most goals. `me` is added if they are not among the first. `recent` is the winners' list. */
export async function getBoard(scope: Scope, userId: string | null, now: number = Date.now(), limit = 30): Promise<Board> {
  await ensureSchema();
  const key = seasonOf(now);
  const season = scope === 'season' ? key : 'all';
  const lim = Math.min(100, Math.max(1, limit));
  const shape = (r: Record<string, unknown>): BoardRow => ({
    ...totals(r), rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
    avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
  });
  const query = (filter: 'top' | 'me') => sql<Record<string, unknown>[]>`
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.goals DESC, s.matches ASC, s.player_id) AS pos
        FROM bx_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  const recent = (await sql<Record<string, unknown>[]>`SELECT * FROM bx_recent ORDER BY id DESC LIMIT 20`).map(r => ({
    at: num(r.at), mode: String(r.mode), target: num(r.target), arena: String(r.arena), score: String(r.score),
    winners: parse<{ userId: string; name: string; char: string }>(r.winners), losers: parse<{ name: string; char: string }>(r.losers),
  }));
  return { rows, me, seasonKey: key, recent };
}
