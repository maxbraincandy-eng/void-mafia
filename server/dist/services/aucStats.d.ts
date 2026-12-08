/**
 * აუქციონი — the strength list, the board and the winners' list. Three small tables, made here the first time they are
 * needed (the game is self-contained):
 *
 *   auc_strength  one line per player: the key of their name and their strength (1–10). Only the owner may put it in
 *                 (a pasted list), and nobody ever sees the numbers in a room — only the rules use them.
 *   auc_stats     one row per player for all time and for the month: matches, team wins, points, coins spent.
 *   auc_recent    the last matches won: the winning team, its score, its best buy.
 */
export interface MatchRecord {
    at: number;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
        points: number;
        spent: number;
    }>;
    winners: string[];
    teams: Array<{
        captain: string;
        members: string[];
        points: number;
    }>;
    bestBuy: {
        name: string;
        price: number;
        points: number;
    } | null;
}
export interface Totals {
    matches: number;
    wins: number;
    points: number;
    spent: number;
}
export declare const noTotals: () => Totals;
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals {
    rank: number;
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
}
export interface Recent {
    at: number;
    winners: string[];
    points: number;
    bestBuy: {
        name: string;
        price: number;
        points: number;
    } | null;
    teams: Array<{
        captain: string;
        members: string[];
        points: number;
    }>;
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    recent: Recent[];
}
/** A match worth keeping: two people at least, and the points went somewhere. */
export declare const countable: (r: MatchRecord) => boolean;
export declare const seasonOf: (now?: number) => string;
export declare function ensureSchema(): Promise<void>;
/**
 * The owner's pasted list goes in. A name already there is kept as it was (the first line wins), so pasting the same list
 * twice changes nothing. Returns how many were kept, and how many lines were not readable or were repeated.
 */
export declare function importStrength(text: string, now?: number): Promise<{
    saved: number;
    duplicates: number;
    skipped: number;
}>;
/** The strengths of some people, by their name. Anybody not on the list is the middle of the scale. */
export declare function strengthsFor(names: string[]): Promise<Map<string, number>>;
export declare function strengthCount(): Promise<number>;
/** Keep one finished match: each player's row for all time and for the month, and the winners' list. */
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=aucStats.d.ts.map