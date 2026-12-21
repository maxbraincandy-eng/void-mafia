/** მაფიის ღამე — the texts the server itself sends (refusals and notices). Everything on the screens lives in the client's mfnStrings.ts. */
import type { RoleId } from './mfnCore.js';
export declare const ROLE_NAME: Record<RoleId, string>;
export declare const E: {
    stale: string;
    noRoom: string;
    cannotJoin: string;
    hostOnlySettings: string;
    hostOnlyStart: string;
    started: string;
    lobbyOnly: string;
    notNow: string;
    notYourTurn: string;
    badAction: string;
    badVote: string;
    noAgain: string;
    closed: string;
    noBot: string;
    offline: string;
    silenced: string;
    silencedReact: string;
    minPlayers: (n: number) => string;
    roleMin: (role: RoleId, n: number) => string;
    tooMany: string;
    tooManyMafia: string;
    hostEnded: string;
};
//# sourceMappingURL=mfnStrings.d.ts.map