/**
 * გალერეა — what each player has made of it, who is first, and the hall of fame.
 *
 *   gal_stats  one row per player for all time and one for the month: matches played and won, points, rounds won
 *              (the drawing with most votes), votes received.
 *   gal_fame   the drawings that won a round and got at least one vote, newest first: the strokes, the prompt, the
 *              author — shown on the board as pictures.
 *
 * Only a match with at least three people is kept, and only for somebody with a profile.
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import type { Stroke } from './galService.js';
import type { Twist } from './galPrompts.js';

export interface MatchRecord {
  at: number;
  rounds: number;
  players: Array<{ userId: string; nickname: string; score: number; won: boolean; roundsWon: number; votes: number }>;
  fame: Array<{ prompt: string; twist: Twist; userId: string; nickname: string; votes: number; strokes: Stroke[] }>;
}

export interface Totals { matches: number; wins: number; points: number; roundsWon: number; votes: number; best: number }
export const noTotals = (): Totals => ({ matches: 0, wins: 0, points: 0, roundsWon: 0, votes: 0, best: 0 });
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null }
export interface Fame { at: number; prompt: string; twist: string; userId: string; name: string; votes: number; strokes: Stroke[] }
export interface Board { rows: BoardRow[]; me: BoardRow | null; seasonKey: string; fame: Fame[] }

export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);

export function countable(r: MatchRecord): boolean {
  return r.players.length >= 3 && r.players.some(p => p.score > 0);
}

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS gal_stats (
          player_id  TEXT    NOT NULL,
          season     TEXT    NOT NULL,
          matches    INTEGER NOT NULL DEFAULT 0,
          wins       INTEGER NOT NULL DEFAULT 0,
          points     BIGINT  NOT NULL DEFAULT 0,
          rounds_won INTEGER NOT NULL DEFAULT 0,
          votes      INTEGER NOT NULL DEFAULT 0,
          best       INTEGER NOT NULL DEFAULT 0,
          updated_at BIGINT  NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_gal_stats_wins ON gal_stats (season, wins DESC, points DESC)`;
      await sql`
        CREATE TABLE IF NOT EXISTS gal_fame (
          id      BIGSERIAL PRIMARY KEY,
          at      BIGINT  NOT NULL,
          prompt  TEXT    NOT NULL,
          twist   TEXT    NOT NULL,
          user_id TEXT    NOT NULL,
          name    TEXT    NOT NULL,
          votes   INTEGER NOT NULL,
          strokes TEXT    NOT NULL
        )
      `;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
function totals(r: Record<string, unknown> | undefined): Totals {
  if (!r) return noTotals();
  return { matches: num(r.matches), wins: num(r.wins), points: num(r.points), roundsWon: num(r.rounds_won), votes: num(r.votes), best: num(r.best) };
}

export async function recordMatch(rec: MatchRecord): Promise<void> {
  if (!countable(rec)) return;
  await ensureSchema();
  const known = new Set((await sql<Array<{ id: string }>>`SELECT id FROM players WHERE id IN ${sql(rec.players.map(p => p.userId))}`).map(r => String(r.id)));
  const season = seasonOf(rec.at);
  await sql.begin(async tx => {
    for (const p of rec.players.filter(x => known.has(x.userId))) {
      for (const s of ['all', season]) {
        await tx`
          INSERT INTO gal_stats (player_id, season, matches, wins, points, rounds_won, votes, best, updated_at)
          VALUES (${p.userId}, ${s}, 1, ${p.won ? 1 : 0}, ${p.score}, ${p.roundsWon}, ${p.votes}, ${p.score}, ${rec.at})
          ON CONFLICT (player_id, season) DO UPDATE SET
            matches = gal_stats.matches + 1, wins = gal_stats.wins + EXCLUDED.wins, points = gal_stats.points + EXCLUDED.points,
            rounds_won = gal_stats.rounds_won + EXCLUDED.rounds_won, votes = gal_stats.votes + EXCLUDED.votes,
            best = GREATEST(gal_stats.best, EXCLUDED.best), updated_at = EXCLUDED.updated_at
        `;
      }
    }
    for (const f of rec.fame.filter(x => known.has(x.userId))) {
      await tx`INSERT INTO gal_fame (at, prompt, twist, user_id, name, votes, strokes) VALUES (${rec.at}, ${f.prompt}, ${f.twist}, ${f.userId}, ${f.nickname}, ${f.votes}, ${JSON.stringify(f.strokes)})`;
    }
    await tx`DELETE FROM gal_fame WHERE id NOT IN (SELECT id FROM gal_fame ORDER BY id DESC LIMIT 40)`;
  });
}

function strokesOf(text: unknown): Stroke[] {
  try { const a = JSON.parse(String(text ?? '[]')) as unknown; return Array.isArray(a) ? (a as Stroke[]) : []; } catch { return []; }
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
             ROW_NUMBER() OVER (ORDER BY s.wins DESC, s.points DESC, s.matches ASC, s.player_id) AS pos
        FROM gal_stats s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.matches > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${lim}`}`;
  const rows = (await query('top')).map(shape);
  let me: BoardRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  const fame = (await sql<Record<string, unknown>[]>`SELECT * FROM gal_fame ORDER BY id DESC LIMIT 12`).map(r => ({
    at: num(r.at), prompt: String(r.prompt), twist: String(r.twist), userId: String(r.user_id), name: String(r.name), votes: num(r.votes), strokes: strokesOf(r.strokes),
  }));
  return { rows, me, seasonKey: key, fame };
}
