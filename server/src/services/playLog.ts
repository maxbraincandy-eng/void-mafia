/**
 * Who has played with whom: one row per finished game and one per player in it, written at the shared funnel
 * (kingStats.kingRecord / finishTable). Players only — watchers, seen or unseen, never appear here, and nothing
 * about the room is kept.
 *
 * Classic mafia is not written here: game_players already has all of its history. For every other game the count
 * starts when this table was first made (`play_since`), and the profile says so.
 */
import { sql } from '../db.js';

let ready: Promise<void> | null = null;
export function ensurePlaySchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`CREATE TABLE IF NOT EXISTS play_matches (match_key TEXT PRIMARY KEY, game TEXT NOT NULL, at BIGINT NOT NULL)`;
      await sql`CREATE TABLE IF NOT EXISTS play_match_players (match_key TEXT NOT NULL, player_id TEXT NOT NULL, PRIMARY KEY (match_key, player_id))`;
      await sql`CREATE INDEX IF NOT EXISTS idx_play_match_players ON play_match_players (player_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_play_matches_at ON play_matches (at)`;
      await sql`CREATE TABLE IF NOT EXISTS play_since (id INTEGER PRIMARY KEY, at BIGINT NOT NULL)`;
      await sql`INSERT INTO play_since (id, at) VALUES (1, ${Date.now()}) ON CONFLICT (id) DO NOTHING`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

/** Writes a finished game down once. False when this key was already written. */
export async function recordPlayed(matchKey: string, game: string, userIds: readonly string[], at: number): Promise<boolean> {
  await ensurePlaySchema();
  const ids = [...new Set(userIds)];
  return sql.begin(async tx => {
    const claimed = await tx`INSERT INTO play_matches (match_key, game, at) VALUES (${matchKey}, ${game}, ${at}) ON CONFLICT DO NOTHING RETURNING match_key`;
    if (claimed.length === 0) return false;
    for (const id of ids) await tx`INSERT INTO play_match_players (match_key, player_id) VALUES (${matchKey}, ${id}) ON CONFLICT DO NOTHING`;
    return true;
  });
}

export interface PlayedTogether {
  total: number;
  games: Array<{ game: string; count: number }>;
  /** From when games other than mafia are counted. */
  since: number;
}

export async function playedTogether(me: string, other: string): Promise<PlayedTogether> {
  await ensurePlaySchema();
  const rows = await sql`
    SELECT m.game, COUNT(*)::int AS n
      FROM play_match_players a
      JOIN play_match_players b ON b.match_key = a.match_key AND b.player_id = ${other}
      JOIN play_matches m ON m.match_key = a.match_key
     WHERE a.player_id = ${me}
     GROUP BY m.game`;
  const [mafia] = await sql`
    SELECT COUNT(*)::int AS n
      FROM game_players a
      JOIN game_players b ON b.game_id = a.game_id AND b.player_id = ${other}
      JOIN game_history h ON h.id = a.game_id
     WHERE a.player_id = ${me}`;
  const [since] = await sql`SELECT at FROM play_since WHERE id = 1`;
  const games = rows.map(r => ({ game: String(r.game), count: Number(r.n) }));
  if (Number(mafia?.n ?? 0) > 0) games.push({ game: 'mafia', count: Number(mafia!.n) });
  games.sort((a, b) => b.count - a.count || a.game.localeCompare(b.game));
  return { total: games.reduce((s, g) => s + g.count, 0), games, since: Number(since?.at ?? 0) };
}
