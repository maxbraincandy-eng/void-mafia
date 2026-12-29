/**
 * თამაშების მეფე (King of Games) — ONE monthly ranking across every table game.
 *
 * Scoring (per finished game that the game's own stats count — each game's `countable`):
 *   participation  +2
 *   by place       1st +10, 2nd +6, 3rd +4, everyone else +2
 *   team games     winners +10 each, losers +3 (winner-less draw: everybody +3)
 *   ties           players on the same place share: the average of the places they occupy, rounded up
 *   daily cap      at most DAILY_CAP (800) points per player per UTC day, so nobody can farm it
 * Bots earn nothing and unknown users (guests) are skipped.
 *
 * XP: every King point is also worth XP_PER_KING_POINT account XP (convertKingXp). `king_points.xp_done` on the
 * all-time row remembers, per game, how many points were already paid, so the live path and the start-up backfill
 * can run any number of times. ვოროვსკოი is left out: its tables already pay XP as ალიასი tables (gameProgressService).
 *
 * Tables, made here the first time they are needed:
 *   king_points   one row per player for all time ('all') and for the month ('YYYY-MM'): points, games, wins, by_game JSON
 *   king_daily    points granted per player per UTC day (the cap)
 *   king_settled  the months whose prizes were paid (claimed before paying — safe on restart, never twice)
 * Season end: the first run after the month changes pays the top 3 coins (1000/600/300). No profile frame — the
 * cosmetic system has no per-user seasonal frame hook, so it is coins only.
 */

import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
import { grantInTx, afterGrant } from './legacyService.js';
import { recordPlayed } from './playLog.js';

export type Scope = 'all' | 'season';
export const DAILY_CAP = 800;
export const PARTICIPATION = 2;
export const PLACE_BONUS = [10, 6, 4] as const;
export const OTHER_BONUS = 2;
export const TEAM_WIN = 10;
export const TEAM_LOSS = 3;
export const SEASON_PRIZES = [1000, 600, 300] as const;

export const seasonOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 7);
export const dayOf = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 10);
/** Whole days (rounded up) until the UTC month ends. */
export const daysLeft = (now: number = Date.now()): number => {
  const d = new Date(now);
  return Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now) / 86_400_000));
};
const prevSeason = (now: number): string => { const d = new Date(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };

const slotBonus = (place: number): number => PLACE_BONUS[place - 1] ?? OTHER_BONUS;

/** Points for one player of one game, before the daily cap. `tied` = how many players share this place. */
export function kingPoints(o: { place?: number; tied?: number; team?: boolean; won?: boolean }): number {
  if (o.team) return PARTICIPATION + (o.won ? TEAM_WIN : TEAM_LOSS);
  const place = Math.max(1, Math.floor(o.place ?? 99)), tied = Math.max(1, Math.floor(o.tied ?? 1));
  let sum = 0;
  for (let i = 0; i < tied; i++) sum += slotBonus(place + i);
  return PARTICIPATION + Math.ceil(sum / tied);
}

/** What is still allowed today. */
export const capDaily = (used: number, pts: number, cap: number = DAILY_CAP): number => Math.max(0, Math.min(pts, cap - used));

let ready: Promise<void> | null = null;
export function ensureSchema(): Promise<void> {
  if (!ready) {
    ready = (async () => {
      await sql`
        CREATE TABLE IF NOT EXISTS king_points (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          points INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
          by_game TEXT NOT NULL DEFAULT '{}', updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )`;
      await sql`ALTER TABLE king_points ADD COLUMN IF NOT EXISTS xp_done TEXT NOT NULL DEFAULT '{}'`;
      await sql`CREATE INDEX IF NOT EXISTS idx_king_points_rank ON king_points (season, points DESC)`;
      await sql`CREATE TABLE IF NOT EXISTS king_daily (player_id TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, day))`;
      await sql`CREATE TABLE IF NOT EXISTS king_settled (season TEXT PRIMARY KEY, settled_at BIGINT NOT NULL)`;
    })().catch(e => { ready = null; throw e; });
  }
  return ready;
}

const num = (v: unknown): number => Number(v ?? 0) || 0;
const parseJson = (t: unknown): Record<string, number> => { try { const v = JSON.parse(String(t ?? '{}')); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

export interface KingAward {
  userId: string; game: string;
  /** 1-based place; ignored for team games. */
  place?: number; tied?: number; players?: number;
  team?: boolean; won?: boolean; at?: number;
}

/** Give one player the points of one game. Returns the points actually granted (after the daily cap). */
export async function awardKing(a: KingAward): Promise<number> {
  if (!a.userId || a.userId.startsWith('bot:')) return 0;
  await ensureSchema();
  const at = a.at ?? Date.now();
  const won = a.won ?? (!a.team && a.place === 1);
  const raw = kingPoints(a);
  const granted = await sql.begin(async tx => {
    const [known] = await tx`SELECT id FROM players WHERE id = ${a.userId}`;
    if (!known) return 0;
    const [d] = await tx`SELECT points FROM king_daily WHERE player_id = ${a.userId} AND day = ${dayOf(at)} FOR UPDATE`;
    const pts = capDaily(num(d?.points), raw);
    if (d) await tx`UPDATE king_daily SET points = points + ${pts} WHERE player_id = ${a.userId} AND day = ${dayOf(at)}`;
    else await tx`INSERT INTO king_daily (player_id, day, points) VALUES (${a.userId}, ${dayOf(at)}, ${pts}) ON CONFLICT (player_id, day) DO UPDATE SET points = king_daily.points + ${pts}`;
    if (pts <= 0) return 0;
    for (const s of ['all', seasonOf(at)]) {
      const [row] = await tx`SELECT by_game FROM king_points WHERE player_id = ${a.userId} AND season = ${s} FOR UPDATE`;
      const by = parseJson(row?.by_game);
      by[a.game] = num(by[a.game]) + pts;
      await tx`
        INSERT INTO king_points (player_id, season, points, games, wins, by_game, updated_at)
        VALUES (${a.userId}, ${s}, ${pts}, 1, ${won ? 1 : 0}, ${JSON.stringify(by)}, ${at})
        ON CONFLICT (player_id, season) DO UPDATE SET points = king_points.points + ${pts}, games = king_points.games + 1,
          wins = king_points.wins + ${won ? 1 : 0}, by_game = ${JSON.stringify(by)}, updated_at = ${at}`;
    }
    return pts;
  });
  // After the points are committed. A failure leaves them unconverted, and the next game or restart pays them.
  if (granted > 0) await convertKingXp(a.userId).catch(e => console.warn('[king] xp not converted:', (e as Error)?.message ?? e));
  return granted;
}

export const XP_PER_KING_POINT = 3;
/** Games whose XP is paid elsewhere already (award() in their own code; ვოროვსკოი as an ალიასი table). */
export const KING_XP_EXCLUDED: ReadonlySet<string> = new Set(['vor', 'checkers', 'joker', 'ludo', 'mafia']);

export interface TableSeat {
  userId: string;
  won?: boolean;
  /** Higher is better; used to rank when the game is not a team game. Equal scores share the place. */
  score?: number;
  /** False for somebody who was not at the table at the end. */
  present?: boolean;
  bot?: boolean;
}
export interface FinishedTable {
  /** One game, the same every time it is reported. */
  key: string;
  game: string;
  seats: TableSeat[];
  team?: boolean;
  at?: number;
  /** False: classic mafia, whose history is already in game_players. */
  log?: boolean;
}

const isBotSeat = (s: TableSeat): boolean => !!s.bot || /^(bot|lkbot)/i.test(s.userId);

/**
 * The funnel for a finished game that has no recorder of its own: the game's own server-side result in, at most
 * once per key. Returns the players who were given King points.
 *
 * Points need two different accounts still at the table, no computer player anywhere at it, and — for team
 * games — somebody who won and somebody who did not.
 */
export async function finishTable(t: FinishedTable): Promise<Set<string>> {
  const paid = new Set<string>();
  const seats = t.seats.filter(s => s.present !== false && !isBotSeat(s));
  if (seats.length < 2) return paid;
  const known = new Set((await sql`SELECT id FROM players WHERE id = ANY(${seats.map(s => s.userId)})`).map(r => String(r.id)));
  const people = [...new Map(seats.filter(s => known.has(s.userId)).map(s => [s.userId, s])).values()];
  if (people.length < 2) return paid;
  const at = t.at ?? Date.now();
  if (t.log !== false && !(await recordPlayed(t.key, t.game, people.map(p => p.userId), at))) return paid;
  if (t.seats.some(isBotSeat)) return paid;
  if (t.team && !(people.some(p => p.won) && people.some(p => !p.won))) return paid;
  for (const p of people) {
    const place = t.team ? undefined : 1 + seats.filter(q => (q.score ?? 0) > (p.score ?? 0)).length;
    const tied = t.team ? 1 : seats.filter(q => (q.score ?? 0) === (p.score ?? 0)).length;
    const pts = await awardKing({ userId: p.userId, game: t.game, place, tied, team: t.team, won: p.won, at }).catch(() => 0);
    if (pts > 0) paid.add(p.userId);
  }
  return paid;
}

/** The points per game that have not been turned into XP yet. */
export function pendingKingXp(byGame: Record<string, number>, done: Record<string, number>): Array<{ game: string; points: number }> {
  return Object.entries(byGame)
    .filter(([g]) => !KING_XP_EXCLUDED.has(g))
    .map(([game, v]) => ({ game, points: Math.floor(num(v) - num(done[game])) }))
    .filter(x => x.points > 0);
}

/**
 * Pays one player's unconverted King points as XP. Claim and payment are one transaction. Returns the XP paid.
 * `pay: false` (the start-up backfill): levels reached this way bring no coins.
 */
export async function convertKingXp(userId: string, opts: { pay?: boolean } = {}): Promise<number> {
  await ensureSchema();
  const out = await sql.begin(async tx => {
    const none = { xp: 0, res: null as Awaited<ReturnType<typeof grantInTx>> | null };
    // The player first, then the row: the same order for everybody, so two games ending together take turns.
    const [player] = await tx`SELECT id FROM players WHERE id = ${userId} FOR UPDATE`;
    if (!player) return none;
    const [row] = await tx`SELECT by_game, xp_done FROM king_points WHERE player_id = ${userId} AND season = 'all' FOR UPDATE`;
    if (!row) return none;
    const done = parseJson(row.xp_done);
    const pending = pendingKingXp(parseJson(row.by_game), done);
    if (pending.length === 0) return none;
    for (const p of pending) done[p.game] = num(done[p.game]) + p.points;
    await tx`UPDATE king_points SET xp_done = ${JSON.stringify(done)} WHERE player_id = ${userId} AND season = 'all'`;
    const res = await grantInTx(tx, userId, pending.map(p => ({ source: p.game, amount: p.points * XP_PER_KING_POINT, reason: 'king' })), opts);
    return { xp: pending.reduce((n, p) => n + p.points, 0) * XP_PER_KING_POINT, res };
  });
  if (out.res) await afterGrant(userId, out.res);
  return out.xp;
}

/** Start-up: turns all the King points collected so far into XP, once. Safe to run again. */
export async function backfillKingXp(): Promise<{ players: number; xp: number }> {
  await ensureSchema();
  const rows = await sql`SELECT player_id, by_game, xp_done FROM king_points WHERE season = 'all' AND points > 0`;
  let players = 0, xp = 0;
  for (const r of rows) {
    if (pendingKingXp(parseJson(r.by_game), parseJson(r.xp_done)).length === 0) continue;
    // Old points turned into XP: a backfill never pays level coins.
    try { const got = await convertKingXp(String(r.player_id), { pay: false }); if (got > 0) { players++; xp += got; } }
    catch (e) { console.warn('[king] backfill failed for one player:', (e as Error)?.message ?? e); }
  }
  return { players, xp };
}

export interface KingStanding { points: number; rank: number; games: number; wins: number; byGame: Record<string, number> }
/** One player's own line for all time and for this month, with the rank; null when they have no points there. */
export async function getKingStanding(userId: string, now: number = Date.now()): Promise<{ all: KingStanding | null; season: KingStanding | null; seasonKey: string; daysLeft: number }> {
  await ensureSchema();
  const one = async (season: string): Promise<KingStanding | null> => {
    const [r] = await sql`
      SELECT * FROM (
        SELECT player_id, points, games, wins, by_game,
               ROW_NUMBER() OVER (ORDER BY points DESC, wins DESC, games ASC, player_id) AS pos
          FROM king_points WHERE season = ${season} AND points > 0
      ) r WHERE r.player_id = ${userId}`;
    return r ? { points: num(r.points), rank: num(r.pos), games: num(r.games), wins: num(r.wins), byGame: parseJson(r.by_game) } : null;
  };
  const [all, season] = await Promise.all([one('all'), one(seasonOf(now))]);
  return { all, season, seasonKey: seasonOf(now), daysLeft: daysLeft(now) };
}

interface Seat { userId: string; place?: number; won?: boolean }

/** Ranks seats (same place = tie) and awards everybody. Players list = every human and bot at the table. */
export async function awardKingMatch(game: string, seats: Seat[], opts: { team?: boolean; at?: number } = {}): Promise<void> {
  const n = seats.length;
  for (const s of seats) {
    const tied = opts.team ? 1 : seats.filter(x => x.place === s.place).length;
    await awardKing({ userId: s.userId, game, place: s.place, tied, players: n, team: opts.team, won: s.won, at: opts.at }).catch(() => 0);
  }
}

/** Dense-free ranking by score (higher is better): equal scores share the place. */
const byScore = <T extends { userId: string; score: number; won?: boolean }>(ps: T[]): Seat[] =>
  ps.map(p => ({ userId: p.userId, won: p.won, place: 1 + ps.filter(q => q.score > p.score).length }));

/**
 * The one line each game calls from its match recorder: `void kingRecord('lk', rec)`.
 * Mirrors each game's own `countable` (the caller already checked it inside recordMatch, so this repeats the rule).
 */
export async function kingRecord(game: 'lk' | 'trust' | 'one' | 'gsp' | 'mfn' | 'bnk' | 'auc' | 'gal' | 'tel' | 'guess' | 'bx' | 'vor' | 'court' | 'ag' | 'identity' | 'decode' | 'ring' | 'mine', rec: any): Promise<void> {
  const ps: any[] = Array.isArray(rec?.players) ? rec.players : [];
  const at = Number(rec?.at) || Date.now();
  // Played together: people only, once per finished game (also when the table had a bot and earns no points).
  const people = ps.map(p => String(p.userId)).filter(id => id && !/^(bot|lkbot)/i.test(id)).sort();
  if (people.length >= 2) await recordPlayed(`${game}:${at}:${people.join(',')}`, game, people, at).catch(e => console.warn('[king] game not logged:', (e as Error)?.message ?? e));
  // A table that had a bot (tableBots.ts) is practice: no King points. (Ludo and Ballistix have their own rule below.)
  if (rec?.bots && game !== 'lk' && game !== 'bx') return;
  try {
    if (game === 'lk') { if (ps.length >= 1 && (rec.rows?.length ?? 0) >= 2) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at }); }
    else if (game === 'trust') { if (ps.length >= 2) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at }); }
    else if (game === 'identity') { if (ps.length >= 2 && ps.some(p => p.score > 0)) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at, team: !!rec.team }); }
    else if (game === 'decode') { if (ps.length >= 2 && ps.some(p => p.score > 0)) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at, team: !!rec.team }); }
    // only a table where hands did the passing gets here (ringService.finish); the open game places nobody
    else if (game === 'ring') { if (ps.length >= 3) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at }); }
    else if (game === 'mine') { if (ps.length >= 2) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at }); }
    else if (game === 'bnk') { if (ps.length >= 4) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); }
    else if (game === 'one') { if (ps.length >= 3) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); }
    else if (game === 'mfn') { if (ps.length >= 4) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); }
    else if (game === 'gsp') { if (ps.length >= 3) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); }
    else if (game === 'auc') { if (ps.length >= 2 && (rec.teams?.length ?? 0) >= 2) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at }); }
    else if (game === 'vor') { if (ps.length >= 3 && ps.some(p => p.won) && ps.some(p => !p.won)) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); }
    else if (game === 'court') { if (ps.length >= 4 && ps.some(p => p.score > 0)) await awardKingMatch(game, byScore(ps), { at }); }
    // Estates are teams; with one estate everybody wins or loses together, so the places come from each one's own harvest.
    else if (game === 'ag') { if (ps.length >= 4 && ps.some(p => p.score > 0)) { if (Number(rec.teams) >= 2) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); else await awardKingMatch(game, byScore(ps), { at }); } }
    else if (game === 'gal') { if (ps.length >= 2) await awardKingMatch(game, byScore(ps), { at }); }
    else if (game === 'tel') { if (ps.length >= 4 && ps.some(p => p.score > 0)) await awardKingMatch(game, byScore(ps), { at }); }
    else if (game === 'guess') { if (ps.length >= 4) await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true }); }
    else if (game === 'bx') {
      const humans = ps.filter(p => !String(p.userId).startsWith('bot:'));
      if (new Set(humans.map(p => p.team)).size >= 2 && (rec.scores ?? []).some((s: number) => s > 0)) await awardKingMatch(game, humans.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
    }
  } catch (e) { console.warn('[king] points not kept:', (e as Error)?.message ?? e); }
}

export interface KingRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; points: number; games: number; wins: number; byGame: Record<string, number> }
export interface KingBoard { rows: KingRow[]; me: KingRow | null; seasonKey: string; daysLeft: number; prizes: number[]; cap: number }

export async function getKingBoard(scope: Scope, userId: string | null, now: number = Date.now(), limit = 30): Promise<KingBoard> {
  await ensureSchema();
  const season = scope === 'season' ? seasonOf(now) : 'all';
  const shape = (r: Record<string, unknown>): KingRow => ({
    rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'), avatar: String(r.avatar ?? ''),
    avatarUrl: lightAvatar(String(r.player_id), (r.avatar_url as string | null | undefined) ?? null),
    points: num(r.points), games: num(r.games), wins: num(r.wins), byGame: parseJson(r.by_game),
  });
  const query = (filter: 'top' | 'me') => sql<Record<string, unknown>[]>`
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.points DESC, s.wins DESC, s.games ASC, s.player_id) AS pos
        FROM king_points s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.points > 0
    ) r ${filter === 'me' ? sql`WHERE r.player_id = ${userId}` : sql`ORDER BY r.pos LIMIT ${Math.min(100, Math.max(1, limit))}`}`;
  const rows = (await query('top')).map(shape);
  let me: KingRow | null = null;
  if (userId && !rows.some(r => r.userId === userId)) { const [m] = await query('me'); if (m) me = shape(m); }
  return { rows, me, seasonKey: seasonOf(now), daysLeft: daysLeft(now), prizes: [...SEASON_PRIZES], cap: DAILY_CAP };
}

/**
 * Pays the top 3 of the month that just ended. Idempotent: the month is claimed first (primary key), so a restart or
 * a second instance gets null. `grant` is injected (coinService), `notify` optional.
 */
export async function settleKingSeason(
  grant: (playerId: string, amount: number, description: string) => Promise<void>,
  notify?: (playerId: string, title: string, body: string) => Promise<unknown>,
  now: number = Date.now(),
): Promise<{ season: string; paid: number } | null> {
  await ensureSchema();
  const season = prevSeason(now);
  const claimed = await sql`INSERT INTO king_settled (season, settled_at) VALUES (${season}, ${now}) ON CONFLICT (season) DO NOTHING RETURNING season`;
  if (claimed.length === 0) return null;
  const top = await sql<Array<{ player_id: string }>>`
    SELECT player_id FROM king_points WHERE season = ${season} AND points > 0
     ORDER BY points DESC, wins DESC, games ASC, player_id LIMIT ${SEASON_PRIZES.length}`;
  let paid = 0;
  for (let i = 0; i < top.length; i++) {
    const pid = String(top[i]!.player_id), coins = SEASON_PRIZES[i]!;
    try {
      await grant(pid, coins, `King of Games ${season} #${i + 1}`);
      paid++;
      await notify?.(pid, '👑 თამაშების მეფე', `${season} სეზონში ${i + 1}-ე ადგილი დაიკავე და ${coins} მონეტა მიიღე!`)?.catch?.(() => {});
    } catch (e) { console.warn('[king] prize failed:', (e as Error)?.message ?? e); }
  }
  console.log(`[King] settled ${season} — paid ${paid}.`);
  return { season, paid };
}

/** `king:board {scope}` → ack({ok, data}). */
export function registerKingHandlers(socket: { data: { profileId?: string | null }; on: (e: any, h: (...a: any[]) => void) => unknown }): void {
  socket.on('king:board', async (a: unknown, b: unknown) => {
    const ack = typeof a === 'function' ? a as (r: unknown) => void : typeof b === 'function' ? b as (r: unknown) => void : () => {};
    const d = (typeof a === 'object' && a ? a : {}) as { scope?: string };
    try { ack({ ok: true, data: await getKingBoard(d.scope === 'all' ? 'all' : 'season', socket.data.profileId ?? null) }); }
    catch (e) { ack({ ok: false, error: (e as Error)?.message ?? 'error' }); }
  });
}
