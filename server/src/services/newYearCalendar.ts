/**
 * «საახალწლო კალენდარი»: one box for each Tbilisi day up to 14 January. A box opens only on its own day, once per account.
 *
 * The calendar begins on the first day this code ran (written once to app_settings), so nobody is shown days they «missed»
 * before it existed. The day is always the server's: the phone only says which box it tapped, and a box that is not
 * today's is refused.
 *
 * `now` is a parameter for the tests only; no socket handler passes anything but the server's own clock.
 */
import { sql } from '../db.js';
import { isBot } from './testBots.js';

export const NY_CALENDAR = {
  /** the frame that the 31 December box gives, kept for good */
  frameId: 'frame_ny_calendar_2027',
  frameDay: '2026-12-31',
  lastDay: '2027-01-14',
  /** code that first runs before this (or after lastDay) starts no calendar */
  earliestStart: '2026-12-11',
  startKey: 'ny_calendar_start_2027',
  /** every box and what is in it, in coins; a day not listed (the code released earlier) holds `otherDay` */
  coins: {
    '2026-12-24': 10, '2026-12-25': 20, '2026-12-26': 15, '2026-12-27': 10, '2026-12-28': 20, '2026-12-29': 15, '2026-12-30': 30,
    '2026-12-31': 50, '2027-01-01': 100, '2027-01-02': 20, '2027-01-03': 10, '2027-01-04': 15, '2027-01-05': 20, '2027-01-06': 15,
    '2027-01-07': 30, '2027-01-08': 10, '2027-01-09': 15, '2027-01-10': 20, '2027-01-11': 10, '2027-01-12': 15, '2027-01-13': 30,
    '2027-01-14': 100,
  } as Record<string, number>,
  otherDay: 10,
  /** the boxes whose contents are shown before their day */
  teasers: ['2026-12-31', '2027-01-01', '2027-01-14'],
} as const;

const TBILISI_OFFSET_MS = 4 * 3600_000;
const DAY_MS = 86_400_000;
export const tbilisiDay = (now: number): string => new Date(now + TBILISI_OFFSET_MS).toISOString().slice(0, 10);
export const nextTbilisiMidnight = (now: number): number => (Math.floor((now + TBILISI_OFFSET_MS) / DAY_MS) + 1) * DAY_MS - TBILISI_OFFSET_MS;
export const coinsOf = (day: string): number => NY_CALENDAR.coins[day] ?? NY_CALENDAR.otherDay;
/** A registered account: guests and test bots get no boxes. */
export const mayOpenBoxes = (playerId: string | null | undefined): playerId is string => !!playerId && !playerId.startsWith('guest_') && !isBot(playerId);

const MONTH_KA: Record<string, string> = { '12': 'დეკემბერი', '01': 'იანვარი' };
export const ledgerLabel = (day: string): string => `საახალწლო კალენდარი · ${Number(day.slice(8))} ${MONTH_KA[day.slice(5, 7)] ?? day.slice(5, 7)}`;

/** The calendar's first day: the stored one, or today written down as it. Null: no calendar (yet, or any more). */
export async function calendarStart(now = Date.now()): Promise<string | null> {
  const today = tbilisiDay(now);
  const stored = async (): Promise<string | null> => {
    const [row] = await sql`SELECT value FROM app_settings WHERE key = ${NY_CALENDAR.startKey}` as any[];
    return row?.value ?? null;
  };
  const have = await stored();
  if (have || today < NY_CALENDAR.earliestStart || today > NY_CALENDAR.lastDay) return have;
  await sql`INSERT INTO app_settings (key, value) VALUES (${NY_CALENDAR.startKey}, ${today}) ON CONFLICT (key) DO NOTHING`;
  return stored();
}

export interface CalendarBox {
  day: string;
  /** null: a surprise until it is opened */
  coins: number | null;
  frame: boolean;
  state: 'opened' | 'today' | 'locked' | 'missed';
}
export interface CalendarState { active: boolean; eligible: boolean; today: string; nextAt: number; now: number; boxes: CalendarBox[] }

export async function calendarState(playerId: string | null, now = Date.now()): Promise<CalendarState> {
  const today = tbilisiDay(now);
  const eligible = mayOpenBoxes(playerId);
  const start = await calendarStart(now);
  const base = { today, eligible, nextAt: nextTbilisiMidnight(now), now };
  if (!start || today < start || today > NY_CALENDAR.lastDay) return { ...base, active: false, boxes: [] };
  const rows = eligible ? await sql`SELECT day_key, coins FROM ny_calendar_claims WHERE player_id = ${playerId}` as any[] : [];
  const opened = new Map<string, number>(rows.map(r => [r.day_key, Number(r.coins)]));
  const boxes: CalendarBox[] = [];
  for (let t = Date.parse(`${start}T00:00:00Z`); ; t += DAY_MS) {
    const day = new Date(t).toISOString().slice(0, 10);
    if (day > NY_CALENDAR.lastDay) break;
    const state = opened.has(day) ? 'opened' : day === today ? 'today' : day < today ? 'missed' : 'locked';
    boxes.push({
      day, state,
      coins: opened.get(day) ?? ((NY_CALENDAR.teasers as readonly string[]).includes(day) ? coinsOf(day) : null),
      frame: day === NY_CALENDAR.frameDay,
    });
  }
  return { ...base, active: true, boxes };
}

export interface OpenResult { day: string; coins: number; frame: string | null; already: boolean; balance: number; cosmetics: unknown }

/**
 * Open today's box. The claim row, the coins, the ledger line and the frame are one transaction, under the player's row lock:
 * however many taps or devices ask at once, one of them writes and the rest are told «already».
 */
export async function openBox(playerId: string, day: unknown, now = Date.now()): Promise<OpenResult> {
  if (!mayOpenBoxes(playerId)) throw new Error('საახალწლო კალენდარი მხოლოდ რეგისტრირებული ანგარიშისთვისაა.');
  const today = tbilisiDay(now);
  const start = await calendarStart(now);
  if (!start || today < start || today > NY_CALENDAR.lastDay) throw new Error('კალენდარი ახლა დახურულია.');
  if (day !== today) throw new Error('ყუთი მხოლოდ თავის დღეს იხსნება.');
  const amount = coinsOf(today);
  const frame = today === NY_CALENDAR.frameDay ? NY_CALENDAR.frameId : null;

  return sql.begin(async (tx: any) => {
    const [player] = await tx`SELECT coins, cosmetics, public_id FROM players WHERE id = ${playerId} FOR UPDATE`;
    if (!player) throw new Error('ანგარიში ვერ მოიძებნა.');
    let cosmetics: any;
    try { cosmetics = JSON.parse(player.cosmetics ?? '{}'); } catch { cosmetics = {}; }
    const before = Number(player.coins ?? 0);
    const claimed = await tx`
      INSERT INTO ny_calendar_claims (player_id, day_key, coins, claimed_at) VALUES (${playerId}, ${today}, ${amount}, ${now})
      ON CONFLICT (player_id, day_key) DO NOTHING RETURNING 1`;
    if (!claimed.length) return { day: today, coins: 0, frame: null, already: true, balance: before, cosmetics };

    await tx`UPDATE players SET coins = coins + ${amount} WHERE id = ${playerId}`;
    // the row's own id says whose and which day: the ledger cannot hold it twice either
    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after, related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${`nyc_${today}_${playerId}`}, ${playerId}, ${player.public_id ?? null}, 'daily_reward', ${amount}, ${before}, ${before + amount},
         NULL, NULL, ${ledgerLabel(today)}, NULL, ${now})`;
    if (frame) {
      if (!Array.isArray(cosmetics.unlockedItems)) cosmetics.unlockedItems = [];
      if (!cosmetics.unlockedItems.includes(frame)) {
        cosmetics.unlockedItems.push(frame);
        await tx`UPDATE players SET cosmetics = ${JSON.stringify(cosmetics)} WHERE id = ${playerId}`;
      }
    }
    return { day: today, coins: amount, frame, already: false, balance: before + amount, cosmetics };
  });
}
