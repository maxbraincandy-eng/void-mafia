/**
 * Quick-actions panel for moderators — the pure rules, with no database and no sockets, so they can be tested
 * without either. `src/modQuick.ts` is the thin socket layer that applies them.
 *
 * THE SUSPICION SCORE (transparent on purpose — a moderator can see why somebody is on the list)
 * ───────────────────────────────────────────────────────────────────────────────────────────────
 *   +3  for every open (open / in-review) report against the player in the last 24 h
 *   +2  for every DISTINCT reporter beyond the first (three people independently complaining is not one grudge)
 *   +2  for every warning or mute they received in the last 7 days
 *   +3  if the account is younger than 24 h AND has at least one such open report (a fresh throw-away account)
 *   Muted / frozen accounts are SHOWN as such but add nothing: they are already handled, the flag is context.
 * Only people ONLINE right now are listed, staff are never listed, and score 0 is not listed.
 *
 * WHO MAY DO WHAT — identical to the existing mod:* handlers (moderationService.canDo), plus one rule the old
 * handlers only applied to some actions: nobody acts on a moderator of equal or higher level, nor on themselves.
 *   moderator         warn · mute · unmute · kick · assign a report to themselves
 *   senior_moderator  + ban (up to 24 h) · unban · unfreeze · resolve / reject reports   (unban / unfreeze = `ban_short`, as mod:unban / mod:unfreeze_account)
 *   admin             ban up to 7 days
 *   owner             ban up to 1 year
 */

export type ModLevel = 'moderator' | 'senior_moderator' | 'admin' | 'owner';
export const LEVEL_ORDER: readonly ModLevel[] = ['moderator', 'senior_moderator', 'admin', 'owner'];

export type QuickAction = 'warn' | 'mute' | 'unmute' | 'kick' | 'ban' | 'unban' | 'unfreeze' | 'resolve' | 'assign';
export const QUICK_ACTIONS: readonly QuickAction[] = ['warn', 'mute', 'unmute', 'kick', 'ban', 'unban', 'unfreeze', 'resolve', 'assign'];

/** -1 for "not staff". */
export function rankOf(level: string | null | undefined): number {
  return level ? LEVEL_ORDER.indexOf(level as ModLevel) : -1;
}

/** The minimum rank of each action — the same numbers as `canDo` (kick/warn/mute: 0, ban_short/resolve: 1). */
const MIN_RANK: Record<QuickAction, number> = { warn: 0, mute: 0, unmute: 0, kick: 0, assign: 0, ban: 1, unban: 1, unfreeze: 1, resolve: 1 };

/** Longest ban in seconds this rank may hand out from the quick panel (ban_short = 24 h, ban_long = 7 d, all = 1 y). */
export function maxBanSeconds(rank: number): number {
  if (rank >= 3) return 365 * 86_400;
  if (rank >= 2) return 7 * 86_400;
  if (rank >= 1) return 86_400;
  return 0;
}

/**
 * Why this rank may not hand out a ban of this length (null = it may). Every ban door asks this one: the quick panel's
 * limits hold for the older events too. `seconds <= 0` means „permanent“ where the door has it, and only the owner may.
 */
export function banRefusal(level: string | null | undefined, seconds: unknown, permanentAllowed = false): string | null {
  const rank = ['moderator', 'senior_moderator', 'admin', 'owner'].indexOf(level ?? '');
  const max = maxBanSeconds(rank);
  if (max <= 0) return 'ბანის უფლება არ გაქვს.';
  const n = typeof seconds === 'number' && Number.isFinite(seconds) ? seconds : NaN;
  if (Number.isNaN(n)) return 'ბანის ხანგრძლივობა არასწორია.';
  if (n <= 0) return permanentAllowed && rank >= 3 ? null : permanentAllowed ? 'სამუდამო ბანი მხოლოდ მფლობელს შეუძლია.' : 'ბანის ხანგრძლივობა არასწორია.';
  if (n > max) return `შენი როლისთვის ბანის მაქსიმუმი ${rank >= 3 ? '1 წელია' : rank >= 2 ? '7 დღეა' : '24 საათია'}.`;
  return null;
}

/** Longest mute in seconds from the quick panel: a plain moderator 24 h, higher ranks 7 days. */
export function maxMuteSeconds(rank: number): number {
  return rank >= 1 ? 7 * 86_400 : 86_400;
}

const TARGETED: ReadonlySet<QuickAction> = new Set<QuickAction>(['warn', 'mute', 'unmute', 'kick', 'ban', 'unban', 'unfreeze']);

export interface QuickCheckInput {
  viewerId: string;
  viewerIsModerator: boolean;
  viewerLevel: string | null;
  action: QuickAction;
  targetId?: string | null;
  targetLevel?: string | null;
  minutes?: number;
}

export type QuickCheck = { ok: true; seconds: number } | { ok: false; error: string };

/** The permission matrix of `modq:act`. `seconds` is the clamped duration for mute/ban, otherwise 0. */
export function checkQuickAct(i: QuickCheckInput): QuickCheck {
  const rank = i.viewerIsModerator ? rankOf(i.viewerLevel) : -1;
  if (rank < 0) return { ok: false, error: 'არ გაქვს უფლება.' };
  if (!QUICK_ACTIONS.includes(i.action)) return { ok: false, error: 'უცნობი ქმედება.' };
  if (rank < MIN_RANK[i.action]) return { ok: false, error: 'ამ ქმედებისთვის დონე არ გყოფნის.' };

  if (TARGETED.has(i.action)) {
    if (!i.targetId) return { ok: false, error: 'მოთამაშე არ არის მითითებული.' };
    if (i.targetId === i.viewerId) return { ok: false, error: 'საკუთარ თავზე ვერ იმოქმედებ.' };
    if (i.targetLevel && rankOf(i.targetLevel) >= rank) {
      return { ok: false, error: 'თანაბარი ან უფრო მაღალი დონის მოდერატორზე ვერ იმოქმედებ.' };
    }
  }

  let seconds = 0;
  if (i.action === 'mute' || i.action === 'ban') {
    const mins = Math.floor(Number(i.minutes));
    if (!Number.isFinite(mins) || mins < 1) return { ok: false, error: 'დრო არასწორია.' };
    seconds = mins * 60;
    const cap = i.action === 'ban' ? maxBanSeconds(rank) : maxMuteSeconds(rank);
    if (seconds > cap) return { ok: false, error: 'ეს ვადა შენს დონეს აღემატება.' };
  }
  return { ok: true, seconds };
}

export interface ScoreInput {
  /** Open / in-review reports against the player created in the last 24 h. */
  openReports24h: number;
  /** How many different people filed them. */
  distinctReporters24h: number;
  /** Warnings + mutes received in the last 7 days. */
  warnMute7d: number;
  /** Account age in ms. */
  accountAgeMs: number;
}

export const SCORE_WEIGHTS = { report: 3, extraReporter: 2, warnMute: 2, newAccount: 3 } as const;

export function suspicionScore(i: ScoreInput): number {
  const n = Math.max(0, i.openReports24h | 0);
  const d = Math.max(0, i.distinctReporters24h | 0);
  const wm = Math.max(0, i.warnMute7d | 0);
  let s = SCORE_WEIGHTS.report * n + SCORE_WEIGHTS.extraReporter * Math.max(0, d - 1) + SCORE_WEIGHTS.warnMute * wm;
  if (n >= 1 && i.accountAgeMs < 86_400_000) s += SCORE_WEIGHTS.newAccount;
  return s;
}

// ── stepped penalties ────────────────────────────────────────────────

/** How long after an action its author may take it back. The button shows for 10 s; the rest is for a slow line. */
export const UNDO_WINDOW_MS = 30_000;

export interface Step { action: 'warn' | 'mute' | 'ban'; minutes: number }
/** warning → 1 hour → 1 day → longer. */
export const STEPS: readonly Step[] = [{ action: 'warn', minutes: 0 }, { action: 'mute', minutes: 60 }, { action: 'mute', minutes: 1440 }, { action: 'mute', minutes: 10080 }];

/** The step a history asks for, lowered to what this rank may hand out. `capped` says it was lowered. */
export function suggestStep(prior: number, rank: number): Step & { index: number; capped: boolean } {
  const index = Math.min(Math.max(0, prior | 0), STEPS.length - 1);
  const step = STEPS[index]!;
  const max = step.action === 'mute' ? maxMuteSeconds(rank) / 60 : step.minutes;
  return { index, action: step.action, minutes: Math.min(step.minutes, max), capped: step.minutes > max };
}

/** Escape a user's search text for use inside a SQL LIKE pattern (with ESCAPE '\'). */
export function likeEscape(q: string): string {
  return q.replace(/[\\%_]/g, m => '\\' + m);
}

/** Clamp free text coming from a client. */
export function cleanText(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max) : '';
}

/** Notes the moderators write about a player: one line of at most this many characters. */
export const NOTE_MAX = 300;
