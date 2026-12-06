/**
 * ბადის დერბი — what each player has made of it, and who is first.
 *
 * Three small tables, made here the first time anything needs them rather than in db.ts: the game is self-contained,
 * and one that can be removed by deleting its files should not have left a table behind in the shared schema.
 *
 *   toko_stats  one row per player for all time and one for the month: hands played, rooms won, podiums, points, the
 *               best single round, the longest combo, fish brought up.
 *   toko_best   a player's best single round — with the lake it was played on and the throws that made it, so that
 *               anybody can be raced on it: the same lake, their throws as a ghost.
 *   toko_daily  a player's best round on a given day's lake (the same lake for everybody that day), with its throws.
 *
 * What is stored are throws, not scores: a score is only ever what the lake says those throws came to.
 */
import type { Award } from './tokoService.js';
import type { Cast } from './derbyCore.js';
export interface Totals {
    rounds: number;
    wins: number;
    silver: number;
    bronze: number;
    points: number;
    best: number;
    bestCombo: number;
    fish: number;
    golden: number;
}
export declare const noTotals: () => Totals;
/**
 * Which board. `day`: the best round on today's lake. `top`: the best single round ever. `all` and `season`: who has
 * won most rooms (and stood on more podiums), for all time and for this month.
 */
export type Scope = 'day' | 'top' | 'all' | 'season';
export interface BoardRow extends Totals {
    rank: number;
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    /** The round the row stands for (day, top): its score, and the day it was played. */
    score: number;
    day: string;
}
/** "2026-12" — the month, in UTC. */
export declare function seasonOf(now?: number): string;
/** Create the tables once per process. A failure is not remembered: the next call tries again. */
export declare function ensureSchema(): Promise<void>;
/** Add one finished round to a player's all-time row and this month's; keep it if it is their best. */
export declare function recordRound(a: Award, now?: number, day?: string): Promise<{
    newBest: boolean;
    previousBest: number;
}>;
/** A player's best round on a day's lake. Returns what they hold for that day now, whether this beat it, and where it stands. */
export declare function recordDaily(day: string, userId: string, score: number, seed: number, casts: readonly Cast[], now?: number): Promise<{
    best: number;
    improved: boolean;
    rank: number;
    players: number;
}>;
export interface Mine {
    all: Totals;
    season: Totals;
    seasonKey: string;
    best: {
        score: number;
        day: string;
    } | null;
    today: {
        day: string;
        score: number;
        rank: number;
        players: number;
    } | null;
}
/** What one player holds, for all time and this month; their best round; and where they stand today. */
export declare function getMine(userId: string, now?: number): Promise<Mine>;
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    day: string;
}
/**
 * The board. `day` and `top`: the best round, highest first (the earlier one first on a tie). `all` and `season`:
 * rooms won, then second places, then third. `me` is added if they are not among the first.
 */
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
export interface Ghost {
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    score: number;
    seed: number;
    day: string;
    casts: Cast[];
}
/** Somebody's best round, or their best on today's lake, with the throws that made it — to be raced. */
export declare function getGhost(targetId: string, kind: 'best' | 'day', now?: number): Promise<Ghost | null>;
//# sourceMappingURL=tokoStats.d.ts.map