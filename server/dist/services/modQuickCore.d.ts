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
export declare const LEVEL_ORDER: readonly ModLevel[];
export type QuickAction = 'warn' | 'mute' | 'unmute' | 'kick' | 'ban' | 'unban' | 'unfreeze' | 'resolve' | 'assign';
export declare const QUICK_ACTIONS: readonly QuickAction[];
/** -1 for "not staff". */
export declare function rankOf(level: string | null | undefined): number;
/** Longest ban in seconds this rank may hand out from the quick panel (ban_short = 24 h, ban_long = 7 d, all = 1 y). */
export declare function maxBanSeconds(rank: number): number;
/**
 * Why this rank may not hand out a ban of this length (null = it may). Every ban door asks this one: the quick panel's
 * limits hold for the older events too. `seconds <= 0` means „permanent“ where the door has it, and only the owner may.
 */
export declare function banRefusal(level: string | null | undefined, seconds: unknown, permanentAllowed?: boolean): string | null;
/** Longest mute in seconds from the quick panel: a plain moderator 24 h, higher ranks 7 days. */
export declare function maxMuteSeconds(rank: number): number;
export interface QuickCheckInput {
    viewerId: string;
    viewerIsModerator: boolean;
    viewerLevel: string | null;
    action: QuickAction;
    targetId?: string | null;
    targetLevel?: string | null;
    minutes?: number;
}
export type QuickCheck = {
    ok: true;
    seconds: number;
} | {
    ok: false;
    error: string;
};
/** The permission matrix of `modq:act`. `seconds` is the clamped duration for mute/ban, otherwise 0. */
export declare function checkQuickAct(i: QuickCheckInput): QuickCheck;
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
export declare const SCORE_WEIGHTS: {
    readonly report: 3;
    readonly extraReporter: 2;
    readonly warnMute: 2;
    readonly newAccount: 3;
};
export declare function suspicionScore(i: ScoreInput): number;
/** How long after an action its author may take it back. The button shows for 10 s; the rest is for a slow line. */
export declare const UNDO_WINDOW_MS = 30000;
export interface Step {
    action: 'warn' | 'mute' | 'ban';
    minutes: number;
}
/** warning → 1 hour → 1 day → longer. */
export declare const STEPS: readonly Step[];
/** The step a history asks for, lowered to what this rank may hand out. `capped` says it was lowered. */
export declare function suggestStep(prior: number, rank: number): Step & {
    index: number;
    capped: boolean;
};
/** Escape a user's search text for use inside a SQL LIKE pattern (with ESCAPE '\'). */
export declare function likeEscape(q: string): string;
/** Clamp free text coming from a client. */
export declare function cleanText(v: unknown, max: number): string;
/** Notes the moderators write about a player: one line of at most this many characters. */
export declare const NOTE_MAX = 300;
//# sourceMappingURL=modQuickCore.d.ts.map