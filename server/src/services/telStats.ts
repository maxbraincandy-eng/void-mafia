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
import type { Stroke } from './galService.js';

export interface FameChain { ownerName: string; laughs: number; entries: Array<{ nickname: string; kind: 'text' | 'draw'; text: string; strokes: Stroke[] }> }
export interface MatchRecord {
  at: number;
  steps: number;
  players: Array<{ userId: string; nickname: string; score: number; won: boolean }>;
  fame: FameChain | null;
}

export interface Totals { matches: number; wins: number; laughs: number; best: number }
export const noTotals = (): Totals => ({ matches: 0, wins: 0, laughs: 0, best: 0 });
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null }
export interface Fame extends FameChain { at: number }
export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; fame: Fame[] }

export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);
export const countable = (r: MatchRecord): boolean => r.players.length >= 4 && r.players.some(p => p.score > 0);

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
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
      await sql`CREATE INDEX IF NOT EXISTS idx_tel_stats_wins ON tel_stats (season, wins DESC, laughs DESC)`;
      await sql`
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

const num = (v: unknown): number => Number(v ?? 0) || 0;
const totals = (r: Record<string, unknown> | undefined): Totals => (r ? { matches: num(r.matches), wins: num(r.wins), laughs: num(r.laughs), best: num(r.best) } : noTotals());

export async function recordMatch(rec: MatchRecord): Promise<void> {
  if (!countable(rec)) return;
  await ensureSchema();
  const known = new Set((await sql<Array<{ id: string }>>`SELECT id FROM players WHERE id IN ${sql(rec.players.map(p => p.userId))}`).map(r => String(r.id)));
  const season = seasonOf(rec.at);
  await sql.begin(async tx => {
    for (const p of rec.players.filter(x => known.has(x.userId))) {
      for (const s of ['all', season]) {
        await tx`
          INSERT INTO tel_stats (player_id, season, matches, wins, laughs, best, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.score}, ${p.score}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = tel_stats.matches + 1, wins = tel_stats.wins + EXCLUDED.wins, laughs = tel_stats.laughs + EXCLUDED.laughs,
            best = GREATEST(tel_stats.best, EXCLUDED.best), updated_at = EXCLUDED.updated_at
        `;
      }
    }
    if (rec.fame) {
      await tx`INSERT INTO tel_fame (at, owner, laughs, entries) VALUES (${rec.at}, ${rec.fame.ownerName}, ${rec.fame.laughs}, ${JSON.stringify(rec.fame.entries)})`;
      await tx`DELETE FROM tel_fame WHERE id NOT IN (SELECT id FROM tel_fame ORDER BY id DESC LIMIT 30)`;
    }
  });
}

function entriesOf(text: unknown): FameChain['entries'] {
  try { const a = JSON.parse(String(text ?? '[]')) as unknown; return Array.isArray(a) ? (a as FameChain['entries']) : []; } catch { return []; }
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
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.laughs DESC, s.matches ASC, s.player_id) AS pos
        FROM tel_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  const fame = (await sql<Record<string, unknown>[]>`SELECT * FROM tel_fame ORDER BY id DESC LIMIT 8`).map(r => ({ at: num(r.at), ownerName: String(r.owner), laughs: num(r.laughs), entries: entriesOf(r.entries) }));
  return { rows, me, seasonKey: key, fame };
}
