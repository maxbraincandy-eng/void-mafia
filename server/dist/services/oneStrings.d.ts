/**
 * ერთი ღამე — every player-facing sentence the SERVER can say (errors, notices, the AI prompt), in one place.
 * The client's own texts are in client/src/components/one/oneStrings.ts (the server and the client are separate
 * packages, so the game has exactly these two string files and no Georgian anywhere else).
 */
import type { Role } from './oneCore.js';
export declare const ROLE_NAME: Record<Role, string>;
export declare const E: {
    noRoom: string;
    cannotJoin: string;
    hostOnlySettings: string;
    started: string;
    hostOnlyStart: string;
    minPlayers: (n: number) => string;
    offline: string;
    cardsCount: (have: number, need: number) => string;
    needMafia: string;
    brotherPair: string;
    tooMany: (name: string, max: number) => string;
    notNow: string;
    notYourStep: string;
    alreadyDone: string;
    badAction: string;
    badVote: string;
    noAgain: string;
    closed: string;
    stale: string;
};
/** The AI story: what the model is asked, in Georgian. The reply must be strict JSON: {"story": "..."} */
export declare const AI: {
    system: string;
    userIntro: string;
};
//# sourceMappingURL=oneStrings.d.ts.map