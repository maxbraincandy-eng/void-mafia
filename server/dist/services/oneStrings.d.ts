/**
 * აზაზელი — every player-facing sentence the SERVER can say (errors, notices, the AI prompt), in one place.
 * The client's own texts are in client/src/components/one/oneStrings.ts (the server and the client are separate
 * packages, so the game has exactly these two string files and no Georgian anywhere else).
 */
export declare const E: {
    noRoom: string;
    cannotJoin: string;
    hostOnlySettings: string;
    started: string;
    hostOnlyStart: string;
    minPlayers: (n: number) => string;
    offline: string;
    twoAzazels: (n: number) => string;
    notNow: string;
    notExorcist: string;
    tooLate: string;
    badAction: string;
    badVote: string;
    noAgain: string;
    closed: string;
    stale: string;
    noBot: string;
};
/** What the bots say now and then in the day: short, generic, never about who is what. */
export declare const BOT_LINES: string[];
/** The AI story: what the model is asked, in Georgian. The reply must be strict JSON: {"story": "..."} */
export declare const AI: {
    system: string;
    userIntro: string;
};
//# sourceMappingURL=oneStrings.d.ts.map