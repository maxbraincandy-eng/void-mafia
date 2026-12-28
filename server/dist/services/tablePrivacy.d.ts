/**
 * Private rooms, the same in every table game (პირადი ოთახი).
 *
 * A table is public or private. A private table is never in a public list (open rooms, the watch list, quick join)
 * and nobody can watch it without the host letting them (`allowWatch`); it is joined with its code, with a friend's
 * invite (which carries the code) or with a direct link (which carries it too). The host may switch a table either
 * way at any time. A game's service only has to leave private tables out of the lists it makes (`isListed`) and
 * to make a table private from the start when its host asked for it (`bornPrivate`); the events and the guessing
 * guard are the kit's (lib/tablePrivacySockets.ts).
 *
 * A PRIVATE TABLE PAYS NOTHING: no XP, no King points or other ranking, no statistics, medals, records or play log,
 * no coins. Every award path asks `countsForRewards(table)`; privateRewards.test.ts fails for one that does not.
 *
 * Nothing here knows about sockets. Rooms are in memory only, so nothing here is stored.
 */
export declare const privateRoomsAllowed: () => boolean;
/** For the tests of private rooms. */
export declare function setPrivateRoomsAllowed(on: boolean): void;
export interface PrivacyFields {
    /** Not in any public list; joined by code / invite / link only. */
    isPrivate?: boolean;
    /** A private table that may be watched by whoever has the code (never listed). */
    allowWatch?: boolean;
    /** Private at some moment since the game being played began — that game does not count (see `gameStarts`). */
    wasPrivate?: boolean;
}
/** The part of a table this needs: who runs it and who is at it (players as a list or by id, watchers as a list). */
export interface PrivacyTable extends PrivacyFields {
    id: string;
    hostId: string;
    code?: string;
    players?: unknown;
    spectators?: unknown;
    /** A watch party's people. */
    members?: unknown;
}
/** Is this table closed right now? */
export declare function isClosed(table: object): boolean;
/** A new game starts at this table: from here on, what the table is (and becomes) decides whether it counts. */
export declare function gameStarts(table: object): void;
/**
 * THE check, for every award path: may the game at this table pay anything? Not if the table is closed, and not if it
 * was closed at any moment of this game — opening it just before the end changes nothing.
 */
export declare const countsForRewards: (table: object) => boolean;
/** Does this table belong in a public list — open rooms, the watch list, quick join, a hub feed? */
export declare const isListed: (m: PrivacyFields) => boolean;
/** Somebody at the table, as a player or a watcher. */
export declare const isMember: (m: PrivacyTable, userId: string) => boolean;
/** May this person sit down to watch by the code? Anybody at a public table; at a private one, members and, if the host allows it, whoever has the code. */
export declare const mayWatchByCode: (m: PrivacyTable, userId: string) => boolean;
/** What the host changes. A field left out stays. */
export interface PrivacyPatch {
    isPrivate?: unknown;
    allowWatch?: unknown;
}
/** The host (and only the host) switches the table. Whether anything was accepted. */
export declare function setPrivacy(m: PrivacyTable, byUserId: string, patch: PrivacyPatch): boolean;
/** What a member is told about the table's privacy (the code goes to members only). */
export declare const privacyView: (m: PrivacyTable) => {
    id: string;
    isPrivate: boolean;
    allowWatch: boolean;
    code: string | null;
};
/** The create event arrived (kit middleware): remember that this person's next table of this game is private (or not). */
export declare function markCreatePrivate(prefix: string, userId: string, on: boolean, now?: number): void;
/** A game's createMatch spreads this into the new table: `{ isPrivate: true }` when its host asked for a private one. */
export declare function bornPrivate(prefix: string, hostId: string, now?: number): {
    isPrivate?: true;
};
export declare const CODE_TRIES = 5;
export declare const CODE_WINDOW_MS = 60000;
/**
 * A code is six characters; somebody who tries many has to be slowed down. A *miss* (a code no table has) is counted
 * against whoever asked; after CODE_TRIES misses within the window they are refused until it has passed.
 */
export declare class CodeGuard {
    private max;
    private windowMs;
    private misses;
    constructor(max?: number, windowMs?: number);
    private recent;
    /** May this asker try a code now? */
    allowed(key: string, now?: number): boolean;
    /** They tried a code nobody has. */
    miss(key: string, now?: number): void;
    forget(key: string): void;
}
/** A code as people type it. */
export declare const normalizeCode: (raw: unknown) => string;
export declare const E_WRONG_CODE = "\u10D0\u10E0\u10D0\u10E1\u10EC\u10DD\u10E0\u10D8 \u10D9\u10DD\u10D3\u10D8 \u2014 \u10D0\u10E1\u10D4\u10D7\u10D8 \u10DD\u10D7\u10D0\u10EE\u10D8 \u10D5\u10D4\u10E0 \u10DB\u10DD\u10D8\u10EB\u10D4\u10D1\u10DC\u10D0";
export declare const E_TOO_MANY = "\u10EB\u10D0\u10DA\u10D8\u10D0\u10DC \u10D1\u10D4\u10D5\u10E0\u10D8 \u10DB\u10EA\u10D3\u10D4\u10DA\u10DD\u10D1\u10D0 \u2014 \u10E1\u10EA\u10D0\u10D3\u10D4 \u10D4\u10E0\u10D7 \u10EC\u10E3\u10D7\u10E8\u10D8";
export declare const E_NO_WATCH = "\u10D4\u10E1 \u10DD\u10D7\u10D0\u10EE\u10D8 \u10DE\u10D8\u10E0\u10D0\u10D3\u10D8\u10D0 \u2014 \u10E7\u10E3\u10E0\u10D4\u10D1\u10D0 \u10F0\u10DD\u10E1\u10E2\u10D8\u10E1 \u10DC\u10D4\u10D1\u10D0\u10E0\u10D7\u10D5\u10D8\u10D7 \u10E8\u10D4\u10D8\u10EB\u10DA\u10D4\u10D1\u10D0";
export declare const E_HOST_ONLY = "\u10D0\u10DB\u10D0\u10E1 \u10DB\u10EE\u10DD\u10DA\u10DD\u10D3 \u10F0\u10DD\u10E1\u10E2\u10D8 \u10EA\u10D5\u10DA\u10D8\u10E1";
//# sourceMappingURL=tablePrivacy.d.ts.map