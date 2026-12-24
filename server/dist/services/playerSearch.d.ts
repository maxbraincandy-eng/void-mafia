/** The form names are compared in. Mirrored in client/src/utils/nameKey.ts. */
export declare function nameKey(s: string): string;
/** What was typed, ready to match: the name key, and the player number when it is one. */
export declare function parseNameQuery(q: unknown): {
    key: string;
    num: string;
};
/** `WHERE` fragment: the row matches what was typed. */
export declare function nameMatches(q: unknown, column?: string, numberColumn?: string): import("postgres").PendingQuery<import("postgres").Row[]>;
/** Accounts nobody can pick: bots, frozen accounts and players who are banned right now. `alias` is the players row. */
export declare function pickable(alias?: string): import("postgres").PendingQuery<import("postgres").Row[]>;
export interface PlayerHit {
    id: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    publicId: number | null;
    relation: 'self' | 'following' | 'follower' | 'none';
}
/**
 * With nothing typed: a list to browse — me, the people I follow and my friends, my followers, then everyone else by name.
 * With something typed: every player whose name matches; the exact name first, then my people, then names that start so.
 */
export declare function findPlayers(viewerId: string, q: unknown, opts?: {
    limit?: number;
    offset?: number;
    includeSelf?: boolean;
}): Promise<{
    people: PlayerHit[];
    hasMore: boolean;
}>;
export declare function allowSearch(playerId: string, now?: number): boolean;
//# sourceMappingURL=playerSearch.d.ts.map