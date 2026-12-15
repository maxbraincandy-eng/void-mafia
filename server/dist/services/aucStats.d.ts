/**
 * მაფიის აუქციონი — the list of players, the board and the last matches. Small tables, made here the first time they
 * are needed (the game is self-contained):
 *
 *   auc_pool     the owner's list: one line per player, the name exactly as written and its strength (1–10). Every lot
 *                of a match comes from here. Only the owner may change it, and only the owner may read the numbers.
 *   auc_rating   one row per player for all time and for the month: matches, wins, teams beaten, coins spent.
 *   auc_games    the last matches: the winners, and every team with its place and what it paid.
 *
 * (auc_strength, auc_stats and auc_recent were the first version's, and are no longer read.)
 */
import { type PoolEntry } from './aucCore.js';
export interface MatchRecord {
    /** A bot sat at it: practice, not counted. */
    bots?: boolean;
    at: number;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
        beaten: number;
        spent: number;
        place: number;
    }>;
    winners: string[];
    /** The host's settings, in a few words. */
    mode?: string;
    teams: Array<{
        captain: string;
        place: number;
        spent: number;
        members: Array<{
            name: string;
            price: number;
        }>;
    }>;
    dearest: {
        name: string;
        price: number;
        captain: string;
    } | null;
    /** Every lot sold at auction in the match (not handed out, not the price of a theft): the market's history. */
    sales?: Array<{
        name: string;
        price: number;
    }>;
}
/** 📊 What the room has paid for a player, over all matches: how often, on average, at most. */
export interface MarketStat {
    count: number;
    avg: number;
    max: number;
}
export interface MarketRow extends MarketStat {
    name: string;
    last: number;
}
export interface Totals {
    matches: number;
    wins: number;
    beaten: number;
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
    mode: string;
    teams: MatchRecord['teams'];
    dearest: MatchRecord['dearest'];
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    recent: Recent[];
}
/** A match worth keeping: two captains at least. */
export declare const countable: (r: MatchRecord) => boolean;
export declare const seasonOf: (now?: number) => string;
export declare function ensureSchema(): Promise<void>;
export type ImportMode = 'merge' | 'replace';
export interface ImportResult {
    added: number;
    updated: number;
    removed: number;
    duplicates: string[];
    skipped: string[];
    total: number;
}
/**
 * The owner's pasted list goes in. "merge": new names are added and the strength of a name already there is changed.
 * "replace": the list becomes the whole list (anybody not on it is taken off). Lines that cannot be read change nothing.
 */
export declare function importPool(text: string, mode: ImportMode, now?: number): Promise<ImportResult>;
/** The whole list, for a match (and for the owner's eyes). */
export declare function loadPool(): Promise<PoolEntry[]>;
export declare function poolCount(): Promise<number>;
/** Changes one player's strength (1–10) and nothing else; false when there is no such player on the list. */
export declare function setStrength(name: string, strength: unknown, now?: number): Promise<boolean>;
/** Adds one player (or corrects his strength if he is already there), at the end of the list. */
export declare function addToPool(name: string, strength: unknown, now?: number): Promise<'added' | 'updated' | 'bad'>;
export declare function removeFromPool(name: string): Promise<boolean>;
/** Keep one finished match: each player's row for all time and for the month, and the match in the list of the last ones. */
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
/** 📊 The market's history of some players, by name (for a match's lots). */
export declare function marketFor(names: string[]): Promise<Map<string, MarketStat>>;
/** 📊 The market: everybody on the list who has ever been bought, dearest on average first. */
export declare function getMarket(limit?: number): Promise<MarketRow[]>;
//# sourceMappingURL=aucStats.d.ts.map