/**
 * XP for the games that had none: the ones played alone, the ones whose result only the phone knows, and the
 * room games without a result of their own at the server (სენსეი together, Deathrun, poker). The amounts are the
 * party games' (XP_RULES): 20 for a win, 5 for having played.
 *
 * Alone and phone-reported there is nobody to check a result against, so it is only believed when it is plausible:
 * a run is opened on the server, one at a time per account, it pays once, not before the game could have been
 * played (SOLO_RULES.minMs), and an account gets at most RUN_AWARDS_PER_HOUR of these an hour, across all of them.
 * There is no daily cap; RUN_XP_DAILY_CAP would be one.
 *
 * Guests get nothing. A private room never gets here (its game's file asks countsForRewards).
 */
import { randomUUID } from 'crypto';
import { sql } from '../db.js';
import { applyXp, afterXp, type XpChange } from './xpCore.js';
import { earnsXp } from './levels.js';

export const RUN_XP = { win: 20, played: 5 } as const;
export type Outcome = keyof typeof RUN_XP;

/** OFF. A number here (say 500) is the most XP one account gets from these awards in a UTC day. */
export const RUN_XP_DAILY_CAP: number | null = null;
export const RUN_AWARDS_PER_HOUR = 12;

/**
 * The games a phone may report: the shortest a real run of each can be, and whether there is such a thing as
 * winning it (a test or a thought experiment is only ever "played").
 */
export const SOLO_RULES: Record<string, { minMs: number; win: boolean }> = {
  sensei: { minMs: 45_000, win: true },        // a level cleared
  skittles: { minMs: 20_000, win: true },      // ten seats taken or more
  noir: { minMs: 120_000, win: true },         // an ending that is not a death
  ganab: { minMs: 60_000, win: true },         // crowned
  maxpuzzle: { minMs: 90_000, win: false },
  philotest: { minMs: 60_000, win: false },
  aristocracy: { minMs: 45_000, win: false },
  dilemmas: { minMs: 30_000, win: false },
  philosophy: { minMs: 30_000, win: false },
};

const HOUR = 3600_000;

export interface RunAward { userId: string; game: string; outcome: Outcome; ref: string; now?: number }

/** Pays one finished run. Returns the XP given (0: a guest, a repeat, over the limit, or the database said no). */
export async function awardRun(a: RunAward, cap: number | null = RUN_XP_DAILY_CAP): Promise<number> {
  if (!a.userId || !a.game || !a.ref || !earnsXp(a.userId)) return 0;
  const now = a.now ?? Date.now();
  try {
    const out = await sql.begin(async tx => {
      const none = { xp: 0, change: null as XpChange | null };
      // The row lock makes two awards of one account take turns, so the limits below cannot be slipped past.
      const [player] = await tx`SELECT 1 FROM players WHERE id = ${a.userId} FOR UPDATE` as any[];
      if (!player) return none;
      const [recent] = await tx`
        SELECT COUNT(*)::int AS n FROM legacy_xp_events
        WHERE user_id = ${a.userId} AND reason LIKE 'run:%' AND created_at > ${now - HOUR}
      ` as any[];
      if (Number(recent?.n ?? 0) >= RUN_AWARDS_PER_HOUR) return none;
      let xp: number = RUN_XP[a.outcome];
      if (cap !== null) {
        const d = new Date(now);
        const [today] = await tx`
          SELECT COALESCE(SUM(amount), 0)::int AS n FROM legacy_xp_events
          WHERE user_id = ${a.userId} AND reason LIKE 'run:%' AND created_at >= ${Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())}
        ` as any[];
        xp = Math.min(xp, Math.max(0, cap - Number(today?.n ?? 0)));
        if (xp <= 0) return none;
      }
      const claimed = await tx`
        INSERT INTO legacy_xp_grants (user_id, source, ref, granted_at) VALUES (${a.userId}, ${a.game}, ${a.ref}, ${now})
        ON CONFLICT DO NOTHING RETURNING ref
      ` as any[];
      if (claimed.length === 0) return none;
      const change = await applyXp(tx, a.userId, xp);
      await tx`
        INSERT INTO legacy_xp_events (user_id, source, amount, reason, created_at)
        VALUES (${a.userId}, ${a.game}, ${xp}, ${'run:' + a.outcome}, ${now})
      `;
      return { xp, change };
    }) as { xp: number; change: XpChange | null };
    await afterXp(out.change);
    return out.xp;
  } catch (e) {
    console.warn('[xp] run not paid:', a.game, (e as Error)?.message ?? e);
    return 0;
  }
}

// ── Runs the phone reports ───────────────────────────────────────────────────

const RUN_TTL_MS = 3 * HOUR;
const BOOT = randomUUID().slice(0, 8);
/** One open run per account: a second game started closes the first, so two cannot be timed at once. */
const runs = new Map<string, { id: string; game: string; startedAt: number }>();
let serial = 0;

export function startRun(userId: string, game: string, now: number = Date.now()): string | null {
  if (!userId || !Object.prototype.hasOwnProperty.call(SOLO_RULES, game)) return null;
  if (runs.size > 5000) for (const [u, r] of runs) if (now - r.startedAt > RUN_TTL_MS) runs.delete(u);
  const id = `${BOOT}-${++serial}-${randomUUID().slice(0, 8)}`;
  runs.set(userId, { id, game, startedAt: now });
  return id;
}

/** Closes a run. Null when it is not this account's open run, or it could not have been played in that time. */
export function closeRun(userId: string, runId: string, won: boolean, now: number = Date.now()): RunAward | null {
  const run = runs.get(userId);
  if (!run || run.id !== runId) return null;
  runs.delete(userId);
  const rule = SOLO_RULES[run.game]!;
  const ms = now - run.startedAt;
  if (ms < rule.minMs || ms > RUN_TTL_MS) return null;
  return { userId, game: run.game, outcome: won && rule.win ? 'win' : 'played', ref: `run:${run.id}`, now };
}

export function _resetRuns(): void { runs.clear(); }
