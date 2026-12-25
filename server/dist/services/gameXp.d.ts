export declare const RUN_XP: {
    readonly win: 20;
    readonly played: 5;
};
export type Outcome = keyof typeof RUN_XP;
/** OFF. A number here (say 500) is the most XP one account gets from these awards in a UTC day. */
export declare const RUN_XP_DAILY_CAP: number | null;
export declare const RUN_AWARDS_PER_HOUR = 12;
/**
 * The games a phone may report: the shortest a real run of each can be, and whether there is such a thing as
 * winning it (a test or a thought experiment is only ever "played").
 */
export declare const SOLO_RULES: Record<string, {
    minMs: number;
    win: boolean;
}>;
export interface RunAward {
    userId: string;
    game: string;
    outcome: Outcome;
    ref: string;
    now?: number;
}
/** Pays one finished run. Returns the XP given (0: a guest, a repeat, over the limit, or the database said no). */
export declare function awardRun(a: RunAward, cap?: number | null): Promise<number>;
export declare function startRun(userId: string, game: string, now?: number): string | null;
/** Closes a run. Null when it is not this account's open run, or it could not have been played in that time. */
export declare function closeRun(userId: string, runId: string, won: boolean, now?: number): RunAward | null;
export declare function _resetRuns(): void;
//# sourceMappingURL=gameXp.d.ts.map