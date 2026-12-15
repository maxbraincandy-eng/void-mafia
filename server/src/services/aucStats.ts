/**
 * მაფიის აუქციონი — the list of players, the board and the last matches. Small tables, made here the first time they
 * are needed (the game is self-contained):
 *
 *   auc_pool     the owner's list: one line per player, the name exactly as written and its strength (1–10). Every lot
 *                of a match comes from here. Only the owner may change it, and only the owner may read the numbers.
 *   auc_rating   one row per player for all time and for the month: matches, wins, teams beaten, coins spent.
 *   auc_games    the last matches: the winners, and every team with its place and what it paid.
 *
 * (auc_strength, auc_stats and auc_recent were the first version's, and are no longer read.)
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import { parsePoolList, clampStrength, poolName, type PoolEntry } from './aucCore.js';

export interface MatchRecord {
  /** A bot sat at it: practice, not counted. */
  bots?: boolean;
  at: number;
  players: Array<{ userId: string; nickname: string; won: boolean; beaten: number; spent: number; place: number }>;
  winners: string[];
  /** The host's settings, in a few words. */
  mode?: string;
  teams: Array<{ captain: string; place: number; spent: number; members: Array<{ name: string; price: number }> }>;
  dearest: { name: string; price: number; captain: string } | null;
  /** Every lot sold at auction in the match (not handed out, not the price of a theft): the market's history. */
  sales?: Array<{ name: string; price: number }>;
}

/** 📊 What the room has paid for a player, over all matches: how often, on average, at most. */
export interface MarketStat { count: number; avg: number; max: number }
export interface MarketRow extends MarketStat { name: string; last: number }

export interface Totals { matches: number; wins: number; beaten: number; spent: number }
export const noTotals = (): Totals => ({ matches: 0, wins: 0, beaten: 0, spent: 0 });
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null }
export interface Recent { at: number; winners: string[]; mode: string; teams: MatchRecord['teams']; dearest: MatchRecord['dearest'] }
export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; recent: Recent[] }

/** A match worth keeping: two captains at least. */
export const countable = (r: MatchRecord): boolean => !r.bots && r.players.length >= 2 && r.teams.length >= 2;

export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS auc_pool (name TEXT PRIMARY KEY, strength NUMERIC(4,1) NOT NULL, pos INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0)`;
      // the first version kept whole numbers: the same column now keeps tenths (7.4)
      const [col] = await sql<Array<{ data_type: string }>>`SELECT data_type FROM information_schema.columns WHERE table_name = 'auc_pool' AND column_name = 'strength'`;
      if (col && col.data_type === 'integer') await sql`ALTER TABLE auc_pool ALTER COLUMN strength TYPE NUMERIC(4,1)`;
      await sql`
        CREATE TABLE IF NOT EXISTS auc_rating (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          matches INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
          beaten INTEGER NOT NULL DEFAULT 0, spent INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_auc_rating_wins ON auc_rating (season, wins DESC, beaten DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS auc_games (
          id BIGSERIAL PRIMARY KEY, at BIGINT NOT NULL, winners TEXT NOT NULL, teams TEXT NOT NULL DEFAULT '[]', dearest TEXT NOT NULL DEFAULT 'null'
        )
      `;
      await sql`ALTER TABLE auc_games ADD COLUMN IF NOT EXISTS mode TEXT NOT NULL DEFAULT ''`;
      await sql`
        CREATE TABLE IF NOT EXISTS auc_prices (
          name TEXT PRIMARY KEY, buys INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
          max_price INTEGER NOT NULL DEFAULT 0, last_price INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0
        )
      `;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

export type ImportMode = 'merge' | 'replace';
export interface ImportResult { added: number; updated: number; removed: number; duplicates: string[]; skipped: string[]; total: number }

/**
 * The owner's pasted list goes in. "merge": new names are added and the strength of a name already there is changed.
 * "replace": the list becomes the whole list (anybody not on it is taken off). Lines that cannot be read change nothing.
 */
export async function importPool(text: string, mode: ImportMode, now: number = Date.now()): Promise<ImportResult> {
  await ensureSchema();
  const { entries, duplicates, skipped } = parsePoolList(text);
  let added = 0, updated = 0, removed = 0;
  await sql.begin(async tx => {
    if (mode === 'replace' && entries.length > 0) {
      const r = await tx`DELETE FROM auc_pool WHERE NOT (name = ANY(${entries.map(e => e.name)}))`;
      removed = r.count ?? 0;
    }
    const before = new Map((await tx<Array<{ name: string; strength: number }>>`SELECT name, strength FROM auc_pool`).map(r => [r.name, Number(r.strength)]));
    let pos = before.size;
    for (const [i, e] of entries.entries()) {
      const had = before.get(e.name);
      if (had === undefined) {
        await tx`INSERT INTO auc_pool (name, strength, pos, updated_at) VALUES (${e.name}, ${clampStrength(e.strength)}, ${mode === 'replace' ? i : pos++}, ${now})`;
        added++;
      } else {
        if (had !== e.strength) updated++;
        if (mode === 'replace') await tx`UPDATE auc_pool SET strength = ${clampStrength(e.strength)}, pos = ${i}, updated_at = ${now} WHERE name = ${e.name}`;
        else await tx`UPDATE auc_pool SET strength = ${clampStrength(e.strength)}, updated_at = ${now} WHERE name = ${e.name}`;
      }
    }
  });
  return { added, updated, removed, duplicates, skipped, total: await poolCount() };
}

/** The whole list, for a match (and for the owner's eyes). */
export async function loadPool(): Promise<PoolEntry[]> {
  await ensureSchema();
  const rows = await sql<Array<{ name: string; strength: number }>>`SELECT name, strength FROM auc_pool ORDER BY pos, name`;
  return rows.map(r => ({ name: String(r.name), strength: clampStrength(r.strength) }));
}

export async function poolCount(): Promise<number> {
  await ensureSchema();
  const [r] = await sql<Array<{ n: number }>>`SELECT COUNT(*)::int AS n FROM auc_pool`;
  return Number(r?.n ?? 0);
}

/** Changes one player's strength (1–10) and nothing else; false when there is no such player on the list. */
export async function setStrength(name: string, strength: unknown, now: number = Date.now()): Promise<boolean> {
  await ensureSchema();
  const r = await sql`UPDATE auc_pool SET strength = ${clampStrength(strength)}, updated_at = ${now} WHERE name = ${name}`;
  return (r.count ?? 0) > 0;
}

/** Adds one player (or corrects his strength if he is already there), at the end of the list. */
export async function addToPool(name: string, strength: unknown, now: number = Date.now()): Promise<'added' | 'updated' | 'bad'> {
  await ensureSchema();
  const clean = poolName(name);
  if (!clean) return 'bad';
  if (await setStrength(clean, strength, now)) return 'updated';
  const [r] = await sql<Array<{ n: number }>>`SELECT COALESCE(MAX(pos), -1)::int + 1 AS n FROM auc_pool`;
  await sql`INSERT INTO auc_pool (name, strength, pos, updated_at) VALUES (${clean}, ${clampStrength(strength)}, ${Number(r?.n ?? 0)}, ${now})`;
  return 'added';
}

export async function removeFromPool(name: string): Promise<boolean> {
  await ensureSchema();
  const r = await sql`DELETE FROM auc_pool WHERE name = ${name}`;
  return (r.count ?? 0) > 0;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
const totals = (r: Record<string, unknown> | undefined): Totals => (r ? { matches: num(r.matches), wins: num(r.wins), beaten: num(r.beaten), spent: num(r.spent) } : noTotals());
const parseJson = <T>(text: unknown, d: T): T => { try { const v = JSON.parse(String(text ?? '')) as unknown; return (v ?? d) as T; } catch { return d; } };

/** Keep one finished match: each player's row for all time and for the month, and the match in the list of the last ones. */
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
          INSERT INTO auc_rating (player_id, season, matches, wins, beaten, spent, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.beaten}, ${p.spent}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = auc_rating.matches + 1, wins = auc_rating.wins + EXCLUDED.wins,
            beaten = auc_rating.beaten + EXCLUDED.beaten, spent = auc_rating.spent + EXCLUDED.spent, updated_at = EXCLUDED.updated_at
        `;
      }
    }
    await tx`INSERT INTO auc_games (at, winners, teams, dearest, mode) VALUES (${rec.at}, ${JSON.stringify(rec.winners)}, ${JSON.stringify(rec.teams)}, ${JSON.stringify(rec.dearest)}, ${rec.mode ?? ''})`;
    await tx`DELETE FROM auc_games WHERE id NOT IN (SELECT id FROM auc_games ORDER BY id DESC LIMIT 60)`;
    for (const s of rec.sales ?? []) {
      if (!(s.price > 0)) continue;
      await tx`
        INSERT INTO auc_prices (name, buys, total, max_price, last_price, updated_at) VALUES (${s.name}, 1, ${s.price}, ${s.price}, ${s.price}, ${rec.at})
        ON CONFLICT (name) DO UPDATE SET buys = auc_prices.buys + 1, total = auc_prices.total + EXCLUDED.total,
          max_price = GREATEST(auc_prices.max_price, EXCLUDED.max_price), last_price = EXCLUDED.last_price, updated_at = EXCLUDED.updated_at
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
    ...totals(r), rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'),
    avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
  });
  const query = (filter: 'top' | 'me') => sql<Record<string, unknown>[]>`
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.beaten DESC, s.matches ASC, s.player_id) AS pos
        FROM auc_rating s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  const recent = (await sql<Record<string, unknown>[]>`SELECT * FROM auc_games ORDER BY id DESC LIMIT 20`).map(r => ({
    at: num(r.at), winners: parseJson<string[]>(r.winners, []), mode: String(r.mode ?? ''), teams: parseJson<Recent['teams']>(r.teams, []), dearest: parseJson<Recent['dearest']>(r.dearest, null),
  }));
  return { rows, me, seasonKey: key, recent };
}

const stat = (r: Record<string, unknown>): MarketStat => {
  const count = num(r.buys);
  return { count, avg: count ? Math.round((num(r.total) / count) * 10) / 10 : 0, max: num(r.max_price) };
};

/** 📊 The market's history of some players, by name (for a match's lots). */
export async function marketFor(names: string[]): Promise<Map<string, MarketStat>> {
  const out = new Map<string, MarketStat>();
  if (names.length === 0) return out;
  await ensureSchema();
  const rows = await sql<Record<string, unknown>[]>`SELECT * FROM auc_prices WHERE name = ANY(${names})`;
  for (const r of rows) out.set(String(r.name), stat(r));
  return out;
}

/** 📊 The market: everybody on the list who has ever been bought, dearest on average first. */
export async function getMarket(limit = 200): Promise<MarketRow[]> {
  await ensureSchema();
  const rows = await sql<Record<string, unknown>[]>`
    SELECT p.* FROM auc_prices p JOIN auc_pool l ON l.name = p.name
     WHERE p.buys > 0 ORDER BY (p.total::float / p.buys) DESC, p.max_price DESC, p.name LIMIT ${Math.min(500, Math.max(1, limit))}`;
  return rows.map(r => ({ name: String(r.name), ...stat(r), last: num(r.last_price) }));
}
