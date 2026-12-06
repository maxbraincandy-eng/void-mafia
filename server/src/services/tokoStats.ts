/**
 * ბადის დერბი — what each player has made of it, and who is first.
 *
 * Three small tables, made here the first time anything needs them rather than in db.ts: the game is self-contained,
 * and one that can be removed by deleting its files should not have left a table behind in the shared schema.
 *
 *   toko_stats  one row per player for all time and one for the month: hands played, rooms won, podiums, points, the
 *               best single round, the longest combo, fish brought up.
 *   toko_best   a player's best single round — with the lake it was played on and the throws that made it, so that
 *               anybody can be raced on it: the same lake, their throws as a ghost.
 *   toko_daily  a player's best round on a given day's lake (the same lake for everybody that day), with its throws.
 *
 * What is stored are throws, not scores: a score is only ever what the lake says those throws came to.
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import type { Award } from './tokoService.js';
import type { Cast } from './derbyCore.js';

export interface Totals { rounds: number; wins: number; silver: number; bronze: number; points: number; best: number; bestCombo: number; fish: number; golden: number }
export const noTotals = (): Totals => ({ rounds: 0, wins: 0, silver: 0, bronze: 0, points: 0, best: 0, bestCombo: 0, fish: 0, golden: 0 });

/**
 * Which board. `day`: the best round on today's lake. `top`: the best single round ever. `all` and `season`: who has
 * won most rooms (and stood on more podiums), for all time and for this month.
 */
export type Scope = 'day' | 'top' | 'all' | 'season';

export interface BoardRow extends Totals {
  rank: number;
  userId: string;
  username: string;
  avatar: string;
  avatarUrl: string | null;
  /** The round the row stands for (day, top): its score, and the day it was played. */
  score: number;
  day: string;
}

/** "2026-12" — the month, in UTC. */
export function seasonOf(now: number = Date.now()): string { return new Date(now).toISOString().slice(0, 7); }

let ready: Promise<void> | null = null;
/** Create the tables once per process. A failure is not remembered: the next call tries again. */
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS toko_stats (
          player_id  TEXT    NOT NULL,
          season     TEXT    NOT NULL,
          rounds     INTEGER NOT NULL DEFAULT 0,
          wins       INTEGER NOT NULL DEFAULT 0,
          silver     INTEGER NOT NULL DEFAULT 0,
          bronze     INTEGER NOT NULL DEFAULT 0,
          points     BIGINT  NOT NULL DEFAULT 0,
          best       INTEGER NOT NULL DEFAULT 0,
          best_combo INTEGER NOT NULL DEFAULT 0,
          fish       INTEGER NOT NULL DEFAULT 0,
          golden     INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT  NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_toko_stats_wins ON toko_stats (season, wins DESC, silver DESC, bronze DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS toko_best (
          player_id TEXT    PRIMARY KEY,
          score     INTEGER NOT NULL,
          seed      BIGINT  NOT NULL,
          casts     TEXT    NOT NULL,
          day       TEXT    NOT NULL,
          at        BIGINT  NOT NULL
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_toko_best_score ON toko_best (score DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS toko_daily (
          day       TEXT    NOT NULL,
          player_id TEXT    NOT NULL,
          score     INTEGER NOT NULL,
          seed      BIGINT  NOT NULL,
          casts     TEXT    NOT NULL,
          at        BIGINT  NOT NULL,
          PRIMARY KEY (day, player_id)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_toko_daily_score ON toko_daily (day, score DESC)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
function totals(r: Record<string, unknown> | undefined): Totals {
  if (!r) return noTotals();
  return {
    rounds: num(r.rounds), wins: num(r.wins), silver: num(r.silver), bronze: num(r.bronze), points: num(r.points), best: num(r.best),
    bestCombo: num(r.best_combo), fish: num(r.fish), golden: num(r.golden),
  };
}

/** Throws, kept small: [[t, x, y], …]. */
const pack = (casts: readonly Cast[]): string => JSON.stringify(casts.map(c => [c.t, c.x, c.y]));
function unpack(text: unknown): Cast[] {
  try {
    const a = JSON.parse(String(text ?? '[]')) as unknown;
    if (!Array.isArray(a)) return [];
    return a.filter(x => Array.isArray(x) && x.length >= 3).map(x => ({ t: Number(x[0]), x: Number(x[1]), y: Number(x[2]) }));
  } catch { return []; }
}

/** Add one finished round to a player's all-time row and this month's; keep it if it is their best. */
export async function recordRound(a: Award, now: number = Date.now(), day?: string): Promise<{ newBest: boolean; previousBest: number }> {
  await ensureSchema();
  return sql.begin(async tx => {
    for (const season of ['all', seasonOf(now)]) {
      await tx`
        INSERT INTO toko_stats (player_id, season, rounds, wins, silver, bronze, points, best, best_combo, fish, golden, updated_at)
        VALUES (${a.userId}, ${season}, 1, ${a.won ? 1 : 0}, ${a.podium === 2 ? 1 : 0}, ${a.podium === 3 ? 1 : 0}, ${a.score}, ${a.score}, ${a.bestCombo}, ${a.fish}, ${a.golden}, ${now})
        ON CONFLICT (player_id, season) DO UPDATE SET
          rounds = toko_stats.rounds + 1,
          wins = toko_stats.wins + EXCLUDED.wins,
          silver = toko_stats.silver + EXCLUDED.silver,
          bronze = toko_stats.bronze + EXCLUDED.bronze,
          points = toko_stats.points + EXCLUDED.points,
          best = GREATEST(toko_stats.best, EXCLUDED.best),
          best_combo = GREATEST(toko_stats.best_combo, EXCLUDED.best_combo),
          fish = toko_stats.fish + EXCLUDED.fish,
          golden = toko_stats.golden + EXCLUDED.golden,
          updated_at = EXCLUDED.updated_at
      `;
    }
    const [prev] = await tx<Record<string, unknown>[]>`SELECT score FROM toko_best WHERE player_id = ${a.userId}`;
    const previousBest = num(prev?.score);
    const newBest = a.score > previousBest;
    if (newBest) {
      await tx`
        INSERT INTO toko_best (player_id, score, seed, casts, day, at)
        VALUES (${a.userId}, ${a.score}, ${a.seed}, ${pack(a.casts)}, ${day ?? new Date(now + 4 * 3600_000).toISOString().slice(0, 10)}, ${now})
        ON CONFLICT (player_id) DO UPDATE SET score = EXCLUDED.score, seed = EXCLUDED.seed, casts = EXCLUDED.casts, day = EXCLUDED.day, at = EXCLUDED.at
      `;
    }
    return { newBest, previousBest };
  });
}

let prunedAt = 0;
/** A player's best round on a day's lake. Returns what they hold for that day now, whether this beat it, and where it stands. */
export async function recordDaily(day: string, userId: string, score: number, seed: number, casts: readonly Cast[], now: number = Date.now()): Promise<{ best: number; improved: boolean; rank: number; players: number }> {
  await ensureSchema();
  const [prev] = await sql<Record<string, unknown>[]>`SELECT score FROM toko_daily WHERE day = ${day} AND player_id = ${userId}`;
  const before = num(prev?.score);
  const improved = score > before;
  if (improved) {
    await sql`
      INSERT INTO toko_daily (day, player_id, score, seed, casts, at) VALUES (${day}, ${userId}, ${score}, ${seed}, ${pack(casts)}, ${now})
      ON CONFLICT (day, player_id) DO UPDATE SET score = EXCLUDED.score, seed = EXCLUDED.seed, casts = EXCLUDED.casts, at = EXCLUDED.at
    `;
  }
  const best = Math.max(before, score);
  const [r] = await sql<Record<string, unknown>[]>`SELECT COUNT(*) FILTER (WHERE score > ${best}) AS above, COUNT(*) AS n FROM toko_daily WHERE day = ${day}`;
  // Old days are of no use to anybody: a day's lake is not asked for again once it is over.
  if (now - prunedAt > 3600_000) {
    prunedAt = now;
    const cutoff = new Date(now + 4 * 3600_000 - 10 * 86400_000).toISOString().slice(0, 10);
    void sql`DELETE FROM toko_daily WHERE day < ${cutoff}`.catch(() => {});
  }
  return { best, improved, rank: num(r?.above) + 1, players: num(r?.n) };
}

export interface Mine { all: Totals; season: Totals; seasonKey: string; best: { score: number; day: string } | null; today: { day: string; score: number; rank: number; players: number } | null }

/** What one player holds, for all time and this month; their best round; and where they stand today. */
export async function getMine(userId: string, now: number = Date.now()): Promise<Mine> {
  await ensureSchema();
  const key = seasonOf(now);
  const day = new Date(now + 4 * 3600_000).toISOString().slice(0, 10);
  const [rows, best, today] = await Promise.all([
    sql<Record<string, unknown>[]>`SELECT * FROM toko_stats WHERE player_id = ${userId} AND season IN ('all', ${key})`,
    sql<Record<string, unknown>[]>`SELECT score, day FROM toko_best WHERE player_id = ${userId}`,
    sql<Record<string, unknown>[]>`
      SELECT d.score, (SELECT COUNT(*) FROM toko_daily x WHERE x.day = d.day AND x.score > d.score) + 1 AS rank, (SELECT COUNT(*) FROM toko_daily x WHERE x.day = d.day) AS n
        FROM toko_daily d WHERE d.day = ${day} AND d.player_id = ${userId}`,
  ]);
  return {
    all: totals(rows.find(r => r.season === 'all')), season: totals(rows.find(r => r.season === key)), seasonKey: key,
    best: best[0] ? { score: num(best[0].score), day: String(best[0].day) } : null,
    today: today[0] ? { day, score: num(today[0].score), rank: num(today[0].rank), players: num(today[0].n) } : null,
  };
}

export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; day: string }

/**
 * The board. `day` and `top`: the best round, highest first (the earlier one first on a tie). `all` and `season`:
 * rooms won, then second places, then third. `me` is added if they are not among the first.
 */
export async function getBoard(scope: Scope, userId: string | null, now: number = Date.now(), limit = 30): Promise<Board> {
  await ensureSchema();
  const key = seasonOf(now);
  const day = new Date(now + 4 * 3600_000).toISOString().slice(0, 10);
  const lim = Math.min(100, Math.max(1, limit));
  const shape = (r: Record<string, unknown>): BoardRow => ({
    ...totals(r), rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
    avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
    score: num(r.round_score), day: String(r.round_day ?? ''),
  });

  // Each board is one query that numbers the rows; asking for "me" is the same query filtered, so the number is the same.
  let query: (filter: 'top' | 'me') => Promise<Record<string, unknown>[]>;
  if (scope === 'day') {
    query = filter => sql<Record<string, unknown>[]>`
      SELECT * FROM (
        SELECT d.player_id, d.score AS round_score, d.day AS round_day, p.username, p.avatar, p.avatar_url,
               ROW_NUMBER() OVER (ORDER BY d.score DESC, d.at ASC, d.player_id) AS pos
          FROM toko_daily d LEFT JOIN players p ON p.id = d.player_id WHERE d.day = ${day}
      ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  } else if (scope === 'top') {
    query = filter => sql<Record<string, unknown>[]>`
      SELECT * FROM (
        SELECT b.player_id, b.score AS round_score, b.day AS round_day, p.username, p.avatar, p.avatar_url,
               ROW_NUMBER() OVER (ORDER BY b.score DESC, b.at ASC, b.player_id) AS pos
          FROM toko_best b LEFT JOIN players p ON p.id = b.player_id
      ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  } else {
    const season = scope === 'season' ? key : 'all';
    query = filter => sql<Record<string, unknown>[]>`
      SELECT * FROM (
        SELECT s.*, s.best AS round_score, '' AS round_day, p.username, p.avatar, p.avatar_url,
               ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.silver DESC, s.bronze DESC, s.best DESC, s.player_id) AS pos
          FROM toko_stats s LEFT JOIN players p ON p.id = s.player_id
         WHERE s.season = ${season} AND (s.wins + s.silver + s.bronze) > 0
      ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  }
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) {
    const [mine] = await query('me');
    if (mine) me = shape(mine);
  }
  return { rows, me, seasonKey: key, day };
}

export interface Ghost { userId: string; username: string; avatar: string; avatarUrl: string | null; score: number; seed: number; day: string; casts: Cast[] }

/** Somebody's best round, or their best on today's lake, with the throws that made it — to be raced. */
export async function getGhost(targetId: string, kind: 'best' | 'day', now: number = Date.now()): Promise<Ghost | null> {
  await ensureSchema();
  const day = new Date(now + 4 * 3600_000).toISOString().slice(0, 10);
  const [r] = kind === 'day'
    ? await sql<Record<string, unknown>[]>`
        SELECT d.player_id, d.score, d.seed, d.casts, d.day, p.username, p.avatar, p.avatar_url FROM toko_daily d LEFT JOIN players p ON p.id = d.player_id
         WHERE d.day = ${day} AND d.player_id = ${targetId}`
    : await sql<Record<string, unknown>[]>`
        SELECT b.player_id, b.score, b.seed, b.casts, b.day, p.username, p.avatar, p.avatar_url FROM toko_best b LEFT JOIN players p ON p.id = b.player_id
         WHERE b.player_id = ${targetId}`;
  if (!r) return null;
  return {
    userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'), avatar: String(r.avatar ?? ''),
    avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
    score: num(r.score), seed: num(r.seed), day: String(r.day), casts: unpack(r.casts),
  };
}
