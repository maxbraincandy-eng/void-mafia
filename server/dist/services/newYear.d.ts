export declare function isMafiaNewYear(now?: number): boolean;
/** The frame everyone who finishes a classic Mafia game this New Year keeps. */
export declare const NEWYEAR_FRAME_ID = "frame_newyear_2027";
export interface SantaState {
    /** Who got last night's gift (null: nobody). */
    last: string | null;
    /** Santa has given himself a gift (once a game). */
    selfUsed: boolean;
    /** Last night's gifts, to be told at dawn. */
    gifted: string[];
    /** Whose vote counts twice today. */
    double: Set<string>;
}
export declare function santaState(room: object): SantaState;
/** A new game in the same room starts without any of it. */
export declare function resetSanta(room: object): void;
/** Does this player's vote count twice today because of a gift? */
export declare function hasDoubleVote(room: object, playerId: string): boolean;
//# sourceMappingURL=newYear.d.ts.map