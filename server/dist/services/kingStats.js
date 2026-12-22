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
 * Tables, made here the first time they are needed:
 *   king_points   one row per player for all time ('all') and for the month ('YYYY-MM'): points, games, wins, by_game JSON
 *   king_daily    points granted per player per UTC day (the cap)
 *   king_settled  the months whose prizes were paid (claimed before paying — safe on restart, never twice)
 * Season end: the first run after the month changes pays the top 3 coins (1000/600/300). No profile frame — the
 * cosmetic system has no per-user seasonal frame hook, so it is coins only.
 */
import { sql } from '../db.js';
import { lightAvatar } from '../lib/avatarUrl.js';
export const DAILY_CAP = 800;
export const PARTICIPATION = 2;
export const PLACE_BONUS = [10, 6, 4];
export const OTHER_BONUS = 2;
export const TEAM_WIN = 10;
export const TEAM_LOSS = 3;
export const SEASON_PRIZES = [1000, 600, 300];
export const seasonOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 7);
export const dayOf = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
/** Whole days (rounded up) until the UTC month ends. */
export const daysLeft = (now = Date.now()) => {
    const d = new Date(now);
    return Math.max(1, Math.ceil((Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - now) / 86400000));
};
const prevSeason = (now) => { const d = new Date(now); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 7); };
const slotBonus = (place) => PLACE_BONUS[place - 1] ?? OTHER_BONUS;
/** Points for one player of one game, before the daily cap. `tied` = how many players share this place. */
export function kingPoints(o) {
    if (o.team)
        return PARTICIPATION + (o.won ? TEAM_WIN : TEAM_LOSS);
    const place = Math.max(1, Math.floor(o.place ?? 99)), tied = Math.max(1, Math.floor(o.tied ?? 1));
    let sum = 0;
    for (let i = 0; i < tied; i++)
        sum += slotBonus(place + i);
    return PARTICIPATION + Math.ceil(sum / tied);
}
/** What is still allowed today. */
export const capDaily = (used, pts, cap = DAILY_CAP) => Math.max(0, Math.min(pts, cap - used));
let ready = null;
export function ensureSchema() {
    if (!ready) {
        ready = (async () => {
            await sql `
        CREATE TABLE IF NOT EXISTS king_points (
          player_id TEXT NOT NULL, season TEXT NOT NULL,
          points INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, wins INTEGER NOT NULL DEFAULT 0,
          by_game TEXT NOT NULL DEFAULT '{}', updated_at BIGINT NOT NULL DEFAULT 0,
          PRIMARY KEY (player_id, season)
        )`;
            await sql `CREATE INDEX IF NOT EXISTS idx_king_points_rank ON king_points (season, points DESC)`;
            await sql `CREATE TABLE IF NOT EXISTS king_daily (player_id TEXT NOT NULL, day TEXT NOT NULL, points INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (player_id, day))`;
            await sql `CREATE TABLE IF NOT EXISTS king_settled (season TEXT PRIMARY KEY, settled_at BIGINT NOT NULL)`;
        })().catch(e => { ready = null; throw e; });
    }
    return ready;
}
const num = (v) => Number(v ?? 0) || 0;
const parseJson = (t) => { try {
    const v = JSON.parse(String(t ?? '{}'));
    return v && typeof v === 'object' ? v : {};
}
catch {
    return {};
} };
/** Give one player the points of one game. Returns the points actually granted (after the daily cap). */
export async function awardKing(a) {
    if (!a.userId || a.userId.startsWith('bot:'))
        return 0;
    await ensureSchema();
    const at = a.at ?? Date.now();
    const won = a.won ?? (!a.team && a.place === 1);
    const raw = kingPoints(a);
    return sql.begin(async (tx) => {
        const [known] = await tx `SELECT id FROM players WHERE id = ${a.userId}`;
        if (!known)
            return 0;
        const [d] = await tx `SELECT points FROM king_daily WHERE player_id = ${a.userId} AND day = ${dayOf(at)} FOR UPDATE`;
        const pts = capDaily(num(d?.points), raw);
        if (d)
            await tx `UPDATE king_daily SET points = points + ${pts} WHERE player_id = ${a.userId} AND day = ${dayOf(at)}`;
        else
            await tx `INSERT INTO king_daily (player_id, day, points) VALUES (${a.userId}, ${dayOf(at)}, ${pts}) ON CONFLICT (player_id, day) DO UPDATE SET points = king_daily.points + ${pts}`;
        if (pts <= 0)
            return 0;
        for (const s of ['all', seasonOf(at)]) {
            const [row] = await tx `SELECT by_game FROM king_points WHERE player_id = ${a.userId} AND season = ${s} FOR UPDATE`;
            const by = parseJson(row?.by_game);
            by[a.game] = num(by[a.game]) + pts;
            await tx `
        INSERT INTO king_points (player_id, season, points, games, wins, by_game, updated_at)
        VALUES (${a.userId}, ${s}, ${pts}, 1, ${won ? 1 : 0}, ${JSON.stringify(by)}, ${at})
        ON CONFLICT (player_id, season) DO UPDATE SET points = king_points.points + ${pts}, games = king_points.games + 1,
          wins = king_points.wins + ${won ? 1 : 0}, by_game = ${JSON.stringify(by)}, updated_at = ${at}`;
        }
        return pts;
    });
}
/** Ranks seats (same place = tie) and awards everybody. Players list = every human and bot at the table. */
export async function awardKingMatch(game, seats, opts = {}) {
    const n = seats.length;
    for (const s of seats) {
        const tied = opts.team ? 1 : seats.filter(x => x.place === s.place).length;
        await awardKing({ userId: s.userId, game, place: s.place, tied, players: n, team: opts.team, won: s.won, at: opts.at }).catch(() => 0);
    }
}
/** Dense-free ranking by score (higher is better): equal scores share the place. */
const byScore = (ps) => ps.map(p => ({ userId: p.userId, won: p.won, place: 1 + ps.filter(q => q.score > p.score).length }));
/**
 * The one line each game calls from its match recorder: `void kingRecord('lk', rec)`.
 * Mirrors each game's own `countable` (the caller already checked it inside recordMatch, so this repeats the rule).
 */
export async function kingRecord(game, rec) {
    const ps = Array.isArray(rec?.players) ? rec.players : [];
    const at = Number(rec?.at) || Date.now();
    // A table that had a bot (tableBots.ts) is practice: no King points. (Ludo and Ballistix have their own rule below.)
    if (rec?.bots && game !== 'lk' && game !== 'bx')
        return;
    try {
        if (game === 'lk') {
            if (ps.length >= 1 && (rec.rows?.length ?? 0) >= 2)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at });
        }
        else if (game === 'trust') {
            if (ps.length >= 2)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at });
        }
        else if (game === 'bnk') {
            if (ps.length >= 4)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
        else if (game === 'one') {
            if (ps.length >= 3)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
        else if (game === 'mfn') {
            if (ps.length >= 4)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
        else if (game === 'gsp') {
            if (ps.length >= 3)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
        else if (game === 'auc') {
            if (ps.length >= 2 && (rec.teams?.length ?? 0) >= 2)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, place: p.place, won: p.won })), { at });
        }
        else if (game === 'vor') {
            if (ps.length >= 3 && ps.some(p => p.won) && ps.some(p => !p.won))
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
        else if (game === 'court') {
            if (ps.length >= 4 && ps.some(p => p.score > 0))
                await awardKingMatch(game, byScore(ps), { at });
        }
        else if (game === 'gal') {
            if (ps.length >= 2)
                await awardKingMatch(game, byScore(ps), { at });
        }
        else if (game === 'tel') {
            if (ps.length >= 4 && ps.some(p => p.score > 0))
                await awardKingMatch(game, byScore(ps), { at });
        }
        else if (game === 'guess') {
            if (ps.length >= 4)
                await awardKingMatch(game, ps.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
        else if (game === 'bx') {
            const humans = ps.filter(p => !String(p.userId).startsWith('bot:'));
            if (new Set(humans.map(p => p.team)).size >= 2 && (rec.scores ?? []).some((s) => s > 0))
                await awardKingMatch(game, humans.map(p => ({ userId: p.userId, won: p.won })), { at, team: true });
        }
    }
    catch (e) {
        console.warn('[king] points not kept:', e?.message ?? e);
    }
}
export async function getKingBoard(scope, userId, now = Date.now(), limit = 30) {
    await ensureSchema();
    const season = scope === 'season' ? seasonOf(now) : 'all';
    const shape = (r) => ({
        rank: num(r.pos), userId: String(r.player_id), username: String(r.username ?? 'ანონიმი'), avatar: String(r.avatar ?? ''),
        avatarUrl: lightAvatar(String(r.player_id), r.avatar_url ?? null),
        points: num(r.points), games: num(r.games), wins: num(r.wins), byGame: parseJson(r.by_game),
    });
    const query = (filter) => sql `
    SELECT * FROM (
      SELECT s.*, p.username, p.avatar, p.avatar_url,
             ROW_NUMBER() OVER (ORDER BY s.points DESC, s.wins DESC, s.games ASC, s.player_id) AS pos
        FROM king_points s LEFT JOIN players p ON p.id = s.player_id
       WHERE s.season = ${season} AND s.points > 0
    ) r ${filter === 'me' ? sql `WHERE r.player_id = ${userId}` : sql `ORDER BY r.pos LIMIT ${Math.min(100, Math.max(1, limit))}`}`;
    const rows = (await query('top')).map(shape);
    let me = null;
    if (userId && !rows.some(r => r.userId === userId)) {
        const [m] = await query('me');
        if (m)
            me = shape(m);
    }
    return { rows, me, seasonKey: seasonOf(now), daysLeft: daysLeft(now), prizes: [...SEASON_PRIZES], cap: DAILY_CAP };
}
/**
 * Pays the top 3 of the month that just ended. Idempotent: the month is claimed first (primary key), so a restart or
 * a second instance gets null. `grant` is injected (coinService), `notify` optional.
 */
export async function settleKingSeason(grant, notify, now = Date.now()) {
    await ensureSchema();
    const season = prevSeason(now);
    const claimed = await sql `INSERT INTO king_settled (season, settled_at) VALUES (${season}, ${now}) ON CONFLICT (season) DO NOTHING RETURNING season`;
    if (claimed.length === 0)
        return null;
    const top = await sql `
    SELECT player_id FROM king_points WHERE season = ${season} AND points > 0
     ORDER BY points DESC, wins DESC, games ASC, player_id LIMIT ${SEASON_PRIZES.length}`;
    let paid = 0;
    for (let i = 0; i < top.length; i++) {
        const pid = String(top[i].player_id), coins = SEASON_PRIZES[i];
        try {
            await grant(pid, coins, `King of Games ${season} #${i + 1}`);
            paid++;
            await notify?.(pid, '👑 თამაშების მეფე', `${season} სეზონში ${i + 1}-ე ადგილი დაიკავე და ${coins} მონეტა მიიღე!`)?.catch?.(() => { });
        }
        catch (e) {
            console.warn('[king] prize failed:', e?.message ?? e);
        }
    }
    console.log(`[King] settled ${season} — paid ${paid}.`);
    return { season, paid };
}
/** `king:board {scope}` → ack({ok, data}). */
export function registerKingHandlers(socket) {
    socket.on('king:board', async (a, b) => {
        const ack = typeof a === 'function' ? a : typeof b === 'function' ? b : () => { };
        const d = (typeof a === 'object' && a ? a : {});
        try {
            ack({ ok: true, data: await getKingBoard(d.scope === 'all' ? 'all' : 'season', socket.data.profileId ?? null) });
        }
        catch (e) {
            ack({ ok: false, error: e?.message ?? 'error' });
        }
    });
}
//# sourceMappingURL=kingStats.js.map