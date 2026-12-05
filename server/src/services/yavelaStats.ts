/**
 * ყაველას თავგადასავალი — what each player has collected, and who is more Yavela.
 *
 * Two rows per player: one for all time and one for the month, so the board can say who holds this
 * season's cup and who holds it for good. A round — played alone or in a room — is added to both in
 * one transaction.
 *
 * The table is made here, the first time anything needs it, rather than in db.ts: the game is
 * self-contained, and a game that can be removed by deleting its files should not have left a table
 * definition behind in the shared schema. Poker does the same.
 *
 * "More Yavela" is, as the saying goes, whoever has more cups and medals: cups first, then medals,
 * then points. How many hands were played counts for the rank star and nothing else.
 */

import { sql } from '../db.js';
import type { Award } from './yavelaService.js';

export interface Totals { rounds: number; wins: number; cups: number; bronze: number; silver: number; gold: number; points: number; best: number }
export const noTotals = (): Totals => ({ rounds: 0, wins: 0, cups: 0, bronze: 0, silver: 0, gold: 0, points: 0, best: 0 });

export interface BoardRow extends Totals {
  rank: number;
  userId: string;
  username: string;
  avatar: string;
  avatarUrl: string | null;
  /** Hands played, ever — the rank star is drawn from this, even on the season's board. */
  totalRounds: number;
}

/**
 * Which board. `top`: who scored most in one single run, ever. `all`: who holds the most, added up over
 * every hand. `season` (this month, added up) is no longer shown, but a phone that has not been
 * reloaded since it was could still ask for it, so it is still answered.
 */
export type Scope = 'top' | 'season' | 'all';

/** "2026-12" — the month, in UTC. */
export function seasonOf(now: number = Date.now()): string { return new Date(now).toISOString().slice(0, 7); }

let ready: Promise<void> | null = null;
/** Create the table once per process. A failure is not remembered: the next call tries again. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS yavela_stats (
          player_id  TEXT    NOT NULL,
          season     TEXT    NOT NULL,
          rounds     INTEGER NOT NULL DEFAULT 0,
          wins       INTEGER NOT NULL DEFAULT 0,
          cups       INTEGER NOT NULL DEFAULT 0,
          bronze     INTEGER NOT NULL DEFAULT 0,
          silver     INTEGER NOT NULL DEFAULT 0,
          gold       INTEGER NOT NULL DEFAULT 0,
          points     INTEGER NOT NULL DEFAULT 0,
          best       INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT  NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_yavela_board ON yavela_stats (season, cups DESC, points DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_yavela_top ON yavela_stats (season, best DESC)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
function totals(r: Record<string, unknown> | undefined): Totals {
  if (!r) return noTotals();
  return {
    rounds: num(r.rounds), wins: num(r.wins), cups: num(r.cups), bronze: num(r.bronze), silver: num(r.silver),
    gold: num(r.gold), points: num(r.points), best: num(r.best),
  };
}

/** Add one finished round to a player's all-time row and this month's. */
export async function recordRound(a: Award, now: number = Date.now()): Promise<void> {
  await ensureSchema();
  await sql.begin(async tx => {
    for (const season of ['all', seasonOf(now)]) {
      await tx`
        INSERT INTO yavela_stats (player_id, season, rounds, wins, cups, bronze, silver, gold, points, best, updated_at)
        VALUES (${a.userId}, ${season}, 1, ${a.won ? 1 : 0}, ${a.cups}, ${a.bronze}, ${a.silver}, ${a.gold}, ${a.points}, ${a.points}, ${now})
        ON CONFLICT (player_id, season) DO UPDATE SET
          rounds = yavela_stats.rounds + 1,
          wins = yavela_stats.wins + EXCLUDED.wins,
          cups = yavela_stats.cups + EXCLUDED.cups,
          bronze = yavela_stats.bronze + EXCLUDED.bronze,
          silver = yavela_stats.silver + EXCLUDED.silver,
          gold = yavela_stats.gold + EXCLUDED.gold,
          points = yavela_stats.points + EXCLUDED.points,
          best = GREATEST(yavela_stats.best, EXCLUDED.best),
          updated_at = EXCLUDED.updated_at
      `;
    }
  });
}

/** What one player holds, for all time and this month. */
export async function getMine(userId: string, now: number = Date.now()): Promise<{ all: Totals; season: Totals; seasonKey: string }> {
  await ensureSchema();
  const key = seasonOf(now);
  const rows = await sql<Record<string, unknown>[]>`
    SELECT * FROM yavela_stats WHERE player_id = ${userId} AND season IN ('all', ${key})
  `;
  return {
    all: totals(rows.find(r => r.season === 'all')),
    season: totals(rows.find(r => r.season === key)),
    seasonKey: key,
  };
}

/**
 * The board. `top`: the best single run, then cups, then points. `all` and `season`: cups, then medals,
 * then points. `me` is added if they are not in the top.
 */
export async function getBoard(scope: Scope, userId: string | null, now: number = Date.now(), limit = 30): Promise<{ rows: BoardRow[]; me: BoardRow | null; seasonKey: string }> {
  await ensureSchema();
  const key = seasonOf(now);
  const top = scope === 'top';
  const season = scope === 'season' ? key : 'all';
  const order = top
    ? sql`s.best DESC, s.cups DESC, s.points DESC, s.rounds DESC, s.player_id`
    : sql`s.cups DESC, (s.bronze + s.silver + s.gold) DESC, s.points DESC, s.rounds DESC, s.player_id`;
  // Somebody who has never scored is not on the TOP board at all.
  const where = top ? sql`s.season = 'all' AND s.best > 0` : sql`s.season = ${season}`;
  const rows = await sql<Record<string, unknown>[]>`
    SELECT s.*, p.username, p.avatar, p.avatar_url, a.rounds AS total_rounds,
           ROW_NUMBER() OVER (ORDER BY ${order}) AS pos
      FROM yavela_stats s
      LEFT JOIN players p ON p.id = s.player_id
      LEFT JOIN yavela_stats a ON a.player_id = s.player_id AND a.season = 'all'
     WHERE ${where}
     ORDER BY pos
     LIMIT ${Math.min(100, Math.max(1, limit))}
  `;
  const shape = (r: Record<string, unknown>): BoardRow => ({
    ...totals(r), rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
    avatar: String(r.avatar ?? ''), avatarUrl: (r.avatar_url as string | null | undefined) ?? null, totalRounds: num(r.total_rounds),
  });
  const out = rows.map(shape);
  let me: BoardRow | null = null;
  if (userId && !out.some(r => r.userId === userId)) {
    const [mine] = await sql<Record<string, unknown>[]>`
      SELECT * FROM (
        SELECT s.*, p.username, p.avatar, p.avatar_url, a.rounds AS total_rounds,
               ROW_NUMBER() OVER (ORDER BY ${order}) AS pos
          FROM yavela_stats s
          LEFT JOIN players p ON p.id = s.player_id
          LEFT JOIN yavela_stats a ON a.player_id = s.player_id AND a.season = 'all'
         WHERE ${where}
      ) ranked WHERE player_id = ${userId}
    `;
    if (mine) me = shape(mine);
  }
  return { rows: out, me, seasonKey: key };
}
