export declare function ensurePlaySchema(): Promise<void>;
/** Writes a finished game down once. False when this key was already written. */
export declare function recordPlayed(matchKey: string, game: string, userIds: readonly string[], at: number): Promise<boolean>;
export interface PlayedTogether {
    total: number;
    games: Array<{
        game: string;
        count: number;
    }>;
    /** From when games other than mafia are counted. */
    since: number;
}
export declare function playedTogether(me: string, other: string): Promise<PlayedTogether>;
//# sourceMappingURL=playLog.d.ts.map