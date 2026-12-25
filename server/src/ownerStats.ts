/**
 * The owner's two read-only screens. The server refuses everybody whose stored level is not `owner`.
 *
 *  - `owner:stats` {}                  → today / yesterday / last 7 days, by Tbilisi days
 *  - `owner:coins` {period}            → coins made (by source) and spent, in circulation, top receivers, «საეჭვო»
 *  - `owner:coins_ledger` {playerId}   → one wallet's last 50 rows
 *
 * Owners' own activity is left out of every number and list here. Nothing here writes a coin, and no address or
 * other private field is ever selected.
 */
import type { Socket } from 'socket.io';
import { ok, err } from './types/index.js';
import { sql } from './db.js';
import { getPlayer } from './services/playerService.js';
import { ensurePlaySchema } from './services/playLog.js';
import { getOnlineProfileIds } from './services/friendService.js';
import { classifyCoin, COIN_LABELS, type CoinFlow, type CoinSource } from './services/coinSources.js';
import { GAME_TITLES } from './gamesLive.js';

// ── Tbilisi days ────────────────────────────────────────────────────────────
// Georgia is UTC+4 all year round.
const OFFSET = 4 * 3600_000, DAY = 86_400_000;
export const dayKey = (at: number): string => new Date(at + OFFSET).toISOString().slice(0, 10);
export const dayStart = (at: number): number => Math.floor((at + OFFSET) / DAY) * DAY - OFFSET;

export type Period = 'today' | 'yesterday' | 'week';
/** [from, to): the week is the last seven days, today among them. */
export function windowOf(period: Period, now: number): { from: number; to: number } {
  const today = dayStart(now);
  if (period === 'today') return { from: today, to: today + DAY };
  if (period === 'yesterday') return { from: today - DAY, to: today };
  return { from: today - 6 * DAY, to: today + DAY };
}

// ── Who was here ────────────────────────────────────────────────────────────
let noted = { day: '', ids: new Set<string>() };
/** One row per player per day, written on connect (and again on leaving). Never throws. */
export async function noteActive(playerId: string, now = Date.now()): Promise<void> {
  const day = dayKey(now);
  if (noted.day !== day) noted = { day, ids: new Set() };
  if (!playerId || noted.ids.has(playerId)) return;
  noted.ids.add(playerId);
  try {
    await sql`INSERT INTO player_days (day, player_id, at) VALUES (${day}, ${playerId}, ${now}) ON CONFLICT DO NOTHING`;
  } catch { noted.ids.delete(playerId); }
}

// ── «დღის სტატისტიკა» ───────────────────────────────────────────────────────
const EXTRA_TITLES: Record<string, string> = {
  ludo: 'ლუდო', checkers: 'შაშკი', joker: 'ჯოკერი', codenames: 'Codenames', sxvamafia: 'მაფია ჰოსტით',
};
const gameTitle = (g: string): string => GAME_TITLES[g]?.title ?? EXTRA_TITLES[g] ?? g;

export interface PeriodStats {
  /** null: that day was before anybody was being written down. */
  active: number | null;
  /** The count is only from this moment on (recording began inside the window). */
  activeSince: number | null;
  registrations: number;
  games: Array<{ title: string; count: number }>;
  gamesTotal: number;
  reports: { total: number; players: number; posts: number; mars: number; auto: number };
  /** The Tbilisi hour of day in which most people finished a game; null when none did. */
  busiest: { hour: number; players: number } | null;
}
export interface OwnerStats {
  at: number; online: number;
  periods: Record<Period, PeriodStats>;
  /** Of the accounts made yesterday, how many have been back today. */
  returned: { came: number; of: number };
  recording: { activeSince: number; gamesSince: number };
}

const owners = () => sql`SELECT id FROM players WHERE moderator_level = 'owner'`;

export async function ownerStats(now = Date.now(), onlineIds: readonly string[] = getOnlineProfileIds()): Promise<OwnerStats> {
  await ensurePlaySchema();
  const today = dayStart(now);
  const ownerIds = new Set((await owners()).map(r => String(r.id)));
  const online = onlineIds.filter(id => !ownerIds.has(id));
  const [since] = await sql`SELECT at FROM stats_since WHERE id = 'player_days'`;
  const activeSince = Number(since?.at ?? now);
  const [play] = await sql`SELECT at FROM play_since WHERE id = 1`;

  const activeIn = async (period: Period): Promise<number | null> => {
    const { from, to } = windowOf(period, now);
    if (activeSince >= to && period !== 'today') return null;
    const first = dayKey(from), last = dayKey(to - 1);
    // Today is complete even on the first day: whoever was here has their last-seen stamped today, or is online now.
    const nowToo = to > now
      ? sql`UNION SELECT id FROM players WHERE last_seen_at >= ${today} UNION SELECT id FROM players WHERE id = ANY(${online as string[]})`
      : sql``;
    const [r] = await sql`
      SELECT COUNT(*)::int AS n FROM (
        SELECT player_id AS id FROM player_days WHERE day >= ${first} AND day <= ${last} ${nowToo}
      ) x JOIN players p ON p.id = x.id
      WHERE p.moderator_level IS DISTINCT FROM 'owner'`;
    return Number(r!.n);
  };

  const periodStats = async (period: Period): Promise<PeriodStats> => {
    const { from, to } = windowOf(period, now);
    const [reg] = await sql`
      SELECT COUNT(*)::int AS n FROM players
      WHERE joined_at >= ${from} AND joined_at < ${to} AND id NOT LIKE 'guest\_%' AND moderator_level IS DISTINCT FROM 'owner'`;

    // Classic mafia keeps its own history; every other game writes play_matches. A game only owners played is left out.
    const games = await sql`
      SELECT m.game, COUNT(*)::int AS n FROM play_matches m
       WHERE m.at >= ${from} AND m.at < ${to}
         AND EXISTS (SELECT 1 FROM play_match_players p WHERE p.match_key = m.match_key AND p.player_id NOT IN (${owners()}))
       GROUP BY m.game
      UNION ALL
      SELECT 'mafia', COUNT(*)::int FROM game_history h
       WHERE h.ended_at >= ${from} AND h.ended_at < ${to}
         AND EXISTS (SELECT 1 FROM game_players p WHERE p.game_id = h.id AND p.player_id NOT IN (${owners()}))`;
    const byTitle = new Map<string, number>();
    for (const g of games) if (Number(g.n) > 0) byTitle.set(gameTitle(g.game), (byTitle.get(gameTitle(g.game)) ?? 0) + Number(g.n));
    const list = [...byTitle].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));

    const [rep] = await sql`
      SELECT
        (SELECT COUNT(*)::int FROM reports WHERE created_at >= ${from} AND created_at < ${to} AND auto_flag IS NULL AND reporter_id NOT IN (${owners()})) AS players,
        (SELECT COUNT(*)::int FROM reports WHERE created_at >= ${from} AND created_at < ${to} AND auto_flag IS NOT NULL) AS auto,
        (SELECT COUNT(*)::int FROM community_reports WHERE created_at >= ${from} AND created_at < ${to} AND reporter_id NOT IN (${owners()})) AS posts,
        (SELECT COUNT(*)::int FROM mars_reports WHERE created_at >= ${from} AND created_at < ${to} AND reporter_id NOT IN (${owners()})) AS mars`;

    // Distinct people per (day, hour), added up per hour of day.
    const [busy] = await sql`
      SELECT hour, COUNT(*)::int AS n FROM (
        SELECT DISTINCT ((t.at + ${OFFSET}) / ${DAY})::bigint AS day, (((t.at + ${OFFSET}) / 3600000) % 24)::int AS hour, t.player_id
          FROM (
            SELECT m.at, p.player_id FROM play_matches m JOIN play_match_players p ON p.match_key = m.match_key
             WHERE m.at >= ${from} AND m.at < ${to}
            UNION ALL
            SELECT h.ended_at, p.player_id FROM game_history h JOIN game_players p ON p.game_id = h.id
             WHERE h.ended_at >= ${from} AND h.ended_at < ${to}
          ) t
         WHERE t.player_id NOT IN (${owners()})
      ) d GROUP BY hour ORDER BY n DESC, hour DESC LIMIT 1`;

    const reports = { players: Number(rep!.players), posts: Number(rep!.posts), mars: Number(rep!.mars), auto: Number(rep!.auto), total: 0 };
    reports.total = reports.players + reports.posts + reports.mars + reports.auto;
    return {
      active: await activeIn(period),
      activeSince: period !== 'today' && activeSince > from ? activeSince : null,
      registrations: Number(reg!.n),
      games: list,
      gamesTotal: list.reduce((n, g) => n + g.count, 0),
      reports,
      busiest: busy ? { hour: Number(busy.hour), players: Number(busy.n) } : null,
    };
  };

  const [back] = await sql`
    SELECT COUNT(*)::int AS of,
           COUNT(*) FILTER (WHERE p.last_seen_at >= ${today} OR p.id = ANY(${online as string[]})
             OR EXISTS (SELECT 1 FROM player_days d WHERE d.day = ${dayKey(now)} AND d.player_id = p.id))::int AS came
      FROM players p
     WHERE p.joined_at >= ${today - DAY} AND p.joined_at < ${today} AND p.id NOT LIKE 'guest\_%' AND p.moderator_level IS DISTINCT FROM 'owner'`;

  const [t, y, w] = [await periodStats('today'), await periodStats('yesterday'), await periodStats('week')];
  return {
    at: now, online: online.length,
    periods: { today: t, yesterday: y, week: w },
    returned: { came: Number(back!.came), of: Number(back!.of) },
    recording: { activeSince, gamesSince: Number(play?.at ?? 0) },
  };
}

// ── «ქოინების კონტროლი» ─────────────────────────────────────────────────────
export const SUSPICIOUS = {
  /** Coins received by one wallet in one day (bought coins and refunds apart). */
  dayCoins: 2000,
  /** Seals from one and the same lord, within the period. */
  sameLordSeals: 5,
  /** Level rewards in one day. */
  dayLevels: 5,
  /** Invite bonuses to one inviter within an hour. */
  invitesPerHour: 3,
} as const;

export interface FlagRow {
  playerId: string; id: string; amount: number; type: string; description: string; admin: boolean; at: number;
}
export interface Flag { playerId: string; reasons: string[] }

/** The «საეჭვო» rules over the period's incoming rows. Pure: tested on its own. */
export function suspicious(rows: readonly FlagRow[], names: ReadonlyMap<string, string> = new Map()): Flag[] {
  const found = new Map<string, string[]>();
  const say = (pid: string, reason: string) => { (found.get(pid) ?? found.set(pid, []).get(pid)!).push(reason); };
  const byPlayer = new Map<string, FlagRow[]>();
  for (const r of rows) if (r.amount > 0) (byPlayer.get(r.playerId) ?? byPlayer.set(r.playerId, []).get(r.playerId)!).push(r);
  const short = (day: string) => `${day.slice(8)}.${day.slice(5, 7)}`;

  for (const [pid, list] of byPlayer) {
    const days = new Map<string, { sum: number; levels: number; by: Map<string, number> }>();
    const lords = new Map<string, number>();
    const invites: number[] = [];
    let admin = 0, adminCount = 0;
    for (const r of list) {
      const c = classifyCoin(r);
      const day = dayKey(r.at);
      const d = days.get(day) ?? days.set(day, { sum: 0, levels: 0, by: new Map() }).get(day)!;
      if (c.source !== 'purchase' && c.flow !== 'back') { d.sum += r.amount; d.by.set(c.label, (d.by.get(c.label) ?? 0) + r.amount); }
      if (c.source === 'level') d.levels++;
      // ag_seal_<16 hex of the game>_<lord>
      if (c.source === 'seal') { const lord = r.id.slice('ag_seal_'.length).replace(/^[^_]*_/, ''); lords.set(lord, (lords.get(lord) ?? 0) + 1); }
      if (c.source === 'invite' && r.description.includes('invited')) invites.push(r.at);
      if (c.source === 'admin') { admin += r.amount; adminCount++; }
    }
    for (const [day, d] of days) {
      if (d.sum >= SUSPICIOUS.dayCoins) {
        const [top] = [...d.by].sort((a, b) => b[1] - a[1]);
        say(pid, `${short(day)}-ს მიიღო ${d.sum} ქოინი (ზღვარი ${SUSPICIOUS.dayCoins}); ყველაზე მეტი: ${top![0]} ${top![1]}`);
      }
      if (d.levels >= SUSPICIOUS.dayLevels) say(pid, `${short(day)}-ს ${d.levels} ლეველის ჯილდო ერთ დღეში (ზღვარი ${SUSPICIOUS.dayLevels})`);
    }
    for (const [lord, n] of lords) {
      if (n >= SUSPICIOUS.sameLordSeals) say(pid, `${n} ბეჭედი ერთი და იმავე არისტოკრატისგან: ${names.get(lord) ?? 'უცნობი'} (ზღვარი ${SUSPICIOUS.sameLordSeals})`);
    }
    invites.sort((a, b) => a - b);
    let most = 0;
    for (let i = 0, j = 0; i < invites.length; i++) { while (invites[i]! - invites[j]! > 3600_000) j++; most = Math.max(most, i - j + 1); }
    if (most >= SUSPICIOUS.invitesPerHour) say(pid, `${most} მოწვევის ბონუსი ერთ საათში (ზღვარი ${SUSPICIOUS.invitesPerHour})`);
    if (adminCount) say(pid, `ადმინის გაცემა: ${admin} ქოინი (${adminCount}-ჯერ)`);
  }
  return [...found].map(([playerId, reasons]) => ({ playerId, reasons }));
}

/** Who somebody is, for a list: a name and a picture, never anything private. */
async function peopleOf(ids: string[]): Promise<Map<string, { name: string; avatar: string; avatarUrl: string | null }>> {
  const rows = ids.length ? await sql`SELECT id, username, avatar, avatar_url FROM players WHERE id = ANY(${ids})` : [];
  return new Map(rows.map(r => [String(r.id), { name: String(r.username), avatar: String(r.avatar ?? ''), avatarUrl: (r.avatar_url as string) ?? null }]));
}

export interface CoinLine { source: CoinSource; label: string; coins: number }
export interface CoinOverview {
  period: 'today' | 'week'; at: number;
  made: CoinLine[]; madeTotal: number;
  spent: CoinLine[]; spentTotal: number;
  transferred: number; returned: number; removed: number;
  circulation: number; ownersHold: number;
  top: Array<{ playerId: string; name: string; avatar: string; avatarUrl: string | null; coins: number }>;
  flags: Array<{ playerId: string; name: string; avatar: string; avatarUrl: string | null; reasons: string[] }>;
  /** True when a list was cut off. */
  more: boolean;
}

/** Written by somebody else than the wallet's owner and than the server itself. */
const ADMIN = () => sql`(granted_by IS NOT NULL AND granted_by <> 'system' AND granted_by <> player_id)`;
const FLAG_ROWS = 20_000;

export async function coinOverview(period: 'today' | 'week', now = Date.now()): Promise<CoinOverview> {
  const { from, to } = windowOf(period, now);
  // Grouped by everything classifyCoin looks at; names, numbers and receipts inside a description are folded away.
  const groups = await sql`
    SELECT type, (amount > 0) AS plus, ${ADMIN()} AS admin,
           CASE WHEN id LIKE 'ag\_seal\_%' THEN 'ag_seal_' WHEN id LIKE 'lvl\_%' THEN 'lvl_' WHEN id LIKE 'nyc\_%' THEN 'nyc_' ELSE '' END AS kind,
           CASE WHEN description LIKE 'Purchase %' THEN 'Purchase ' ELSE left(description, 24) END AS description,
           SUM(amount)::bigint AS coins
      FROM coin_transactions
     WHERE created_at >= ${from} AND created_at < ${to} AND player_id NOT IN (${owners()})
     GROUP BY 1, 2, 3, 4, 5`;
  const made = new Map<CoinSource, number>(), spent = new Map<CoinSource, number>();
  const sum: Record<CoinFlow, number> = { made: 0, transfer: 0, back: 0, spent: 0, removed: 0 };
  for (const g of groups) {
    const n = Math.abs(Number(g.coins));
    const c = classifyCoin({ id: g.kind, type: g.type, amount: Number(g.coins), description: g.description, admin: g.admin });
    sum[c.flow] += n;
    const into = c.flow === 'made' ? made : c.flow === 'spent' ? spent : null;
    into?.set(c.source, (into.get(c.source) ?? 0) + n);
  }
  const lines = (m: Map<CoinSource, number>): CoinLine[] => [...m].map(([source, coins]) => ({ source, label: COIN_LABELS[source], coins })).sort((a, b) => b.coins - a.coins);

  const [circ] = await sql`
    SELECT COALESCE(SUM(coins) FILTER (WHERE moderator_level IS DISTINCT FROM 'owner'), 0)::bigint AS all,
           COALESCE(SUM(coins) FILTER (WHERE moderator_level = 'owner'), 0)::bigint AS owners
      FROM players`;
  const top = await sql`
    SELECT player_id, SUM(amount)::bigint AS coins FROM coin_transactions
     WHERE created_at >= ${from} AND created_at < ${to} AND amount > 0 AND type <> 'refund' AND player_id NOT IN (${owners()})
     GROUP BY player_id ORDER BY coins DESC, player_id LIMIT 10`;
  const incoming = await sql`
    SELECT id, player_id, type, amount, description, ${ADMIN()} AS admin, created_at FROM coin_transactions
     WHERE created_at >= ${from} AND created_at < ${to} AND amount > 0 AND player_id NOT IN (${owners()})
     ORDER BY created_at DESC LIMIT ${FLAG_ROWS}`;
  const rows: FlagRow[] = incoming.map(r => ({
    id: r.id, playerId: r.player_id, type: r.type, amount: Number(r.amount), description: r.description, admin: r.admin, at: Number(r.created_at),
  }));
  const lordIds = [...new Set(rows.filter(r => r.id.startsWith('ag_seal_')).map(r => r.id.slice(8).replace(/^[^_]*_/, '')))];
  const lords = new Map([...await peopleOf(lordIds)].map(([id, p]) => [id, p.name]));
  const flags = suspicious(rows, lords).sort((a, b) => b.reasons.length - a.reasons.length || a.playerId.localeCompare(b.playerId));
  const shown = flags.slice(0, 50);
  const people = await peopleOf([...new Set([...top.map(r => String(r.player_id)), ...shown.map(f => f.playerId)])]);
  const who = (id: string) => ({ playerId: id, ...(people.get(id) ?? { name: 'წაშლილი ანგარიში', avatar: '', avatarUrl: null }) });
  return {
    period, at: now,
    made: lines(made), madeTotal: sum.made, spent: lines(spent), spentTotal: sum.spent,
    transferred: sum.transfer, returned: sum.back, removed: sum.removed,
    circulation: Number(circ!.all), ownersHold: Number(circ!.owners),
    top: top.map(r => ({ ...who(String(r.player_id)), coins: Number(r.coins) })),
    flags: shown.map(f => ({ ...who(f.playerId), reasons: f.reasons })),
    more: flags.length > shown.length || rows.length === FLAG_ROWS,
  };
}

export async function coinLedger(playerId: string) {
  const [p] = await sql`SELECT username, avatar, avatar_url, coins FROM players WHERE id = ${playerId}`;
  if (!p) throw new Error('მოთამაშე ვერ მოიძებნა');
  const rows = await sql`
    SELECT id, type, amount, balance_after, description, ${ADMIN()} AS admin, created_at FROM coin_transactions
     WHERE player_id = ${playerId} ORDER BY created_at DESC LIMIT 50`;
  return {
    playerId, name: String(p.username), avatar: String(p.avatar ?? ''), avatarUrl: (p.avatar_url as string) ?? null, balance: Number(p.coins),
    rows: rows.map(r => {
      const c = classifyCoin({ id: r.id, type: r.type, amount: Number(r.amount), description: r.description, admin: r.admin });
      // The reason an owner typed, or what was bought or sent; store receipts stay in the database.
      const note = c.source === 'admin' || c.flow === 'removed' || c.source === 'other' ? String(r.description)
        : c.source === 'gift' || c.source === 'shop' || c.source === 'perk' ? String(r.description).replace(/^(Sent gift|Purchased cosmetic|Perk|ეთერის საჩუქარი): /, '') : '';
      return { id: String(r.id), amount: Number(r.amount), balance: Number(r.balance_after), at: Number(r.created_at), label: c.label, note };
    }),
  };
}

// ── Sockets ─────────────────────────────────────────────────────────────────
export function registerOwnerStats(socket: Socket<any, any, any, any>): void {
  const owner = (event: string, handler: (data: any) => Promise<unknown>) =>
    socket.on(event, async (data: any, cb: unknown) => {
      const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
      const reply = typeof ack === 'function' ? (ack as (r: unknown) => void) : () => {};
      try {
        const pid = socket.data?.profileId;
        const me = pid ? await getPlayer(pid) : null;
        if (me?.moderatorLevel !== 'owner') return reply(err('Owner only.'));
        reply(ok(await handler(payload)));
      } catch (e: any) {
        console.warn(`[owner] ${event}:`, e?.message ?? e);
        reply(err('ვერ ჩაიტვირთა'));
      }
    });
  owner('owner:stats', async () => {
    // Anybody online across midnight is today's too.
    await Promise.all(getOnlineProfileIds().map(id => noteActive(id)));
    return ownerStats();
  });
  owner('owner:coins', data => coinOverview(data?.period === 'week' ? 'week' : 'today'));
  owner('owner:coins_ledger', data => coinLedger(String(data?.playerId ?? '')));
}
