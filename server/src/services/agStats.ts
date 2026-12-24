/**
 * The village's rankings, kept from finished games of real people (a game with a bot, or one broken off, is not among them):
 * the best lord (estates led to victory), the slyest peasant (grain carried home unnoticed) and the biggest sleepyhead.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import type { AgRecord } from './agService.js';

let ready: Promise<void> | null = null;
export function ensureAgStats(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS ag_stats (player_id TEXT PRIMARY KEY, games INTEGER NOT NULL DEFAULT 0, lord_games INTEGER NOT NULL DEFAULT 0, lord_wins INTEGER NOT NULL DEFAULT 0,
        sly INTEGER NOT NULL DEFAULT 0, stolen INTEGER NOT NULL DEFAULT 0, dozes INTEGER NOT NULL DEFAULT 0, updated_at BIGINT NOT NULL DEFAULT 0)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

export async function recordAgStats(rec: AgRecord): Promise<void> {
  if (rec.bots || !rec.full) return;
  await ensureAgStats();
  for (const p of rec.players.filter(x => x.account)) {
    const lg = p.lord ? 1 : 0, lw = p.lord && p.won ? 1 : 0, sly = p.sly ? 1 : 0;
    await sql`INSERT INTO ag_stats (player_id, games, lord_games, lord_wins, sly, stolen, dozes, updated_at) VALUES (${p.userId}, 1, ${lg}, ${lw}, ${sly}, ${p.stolen}, ${p.dozes}, ${rec.at})
      ON CONFLICT (player_id) DO UPDATE SET games = ag_stats.games + 1, lord_games = ag_stats.lord_games + ${lg}, lord_wins = ag_stats.lord_wins + ${lw},
        sly = ag_stats.sly + ${sly}, stolen = ag_stats.stolen + ${p.stolen}, dozes = ag_stats.dozes + ${p.dozes}, updated_at = ${rec.at}`;
  }
}

export interface AgRank { userId: string; name: string; avatar: string; avatarUrl: string | null; value: number; of: number }
export interface AgRankings { lords: AgRank[]; sly: AgRank[]; sleepy: AgRank[] }

export async function agRankings(limit = 10): Promise<AgRankings> {
  await ensureAgStats();
  const rows = await sql`SELECT s.*, p.username, p.avatar, p.avatar_url FROM ag_stats s JOIN players p ON p.id = s.player_id` as any[];
  const top = (value: (r: any) => number, of: (r: any) => number, tie: (r: any) => number): AgRank[] => rows.filter(r => value(r) > 0)
    .sort((a, b) => value(b) - value(a) || tie(a) - tie(b) || String(a.player_id).localeCompare(String(b.player_id))).slice(0, limit)
    .map(r => ({ userId: String(r.player_id), name: String(r.username), avatar: String(r.avatar ?? ''), avatarUrl: lightAvatar(String(r.player_id), r.avatar_url ?? null), value: value(r), of: of(r) }));
  return {
    lords: top(r => Number(r.lord_wins), r => Number(r.lord_games), r => Number(r.lord_games)),
    sly: top(r => Number(r.stolen), r => Number(r.sly), r => Number(r.games)),
    sleepy: top(r => Number(r.dozes), r => Number(r.games), r => Number(r.games)),
  };
}
