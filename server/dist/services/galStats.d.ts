/**
 * გალერეა — what each player has made of it, who is first, and the hall of fame.
 *
 *   gal_stats  one row per player for all time and one for the month: matches played and won, points, rounds won
 *              (the drawing with most votes), votes received.
 *   gal_fame   the drawings that won a round and got at least one vote, newest first: the strokes, the prompt, the
 *              author — shown on the board as pictures.
 *
 * Only a match with at least three people is kept, and only for somebody with a profile.
 */
import type { Stroke } from './galService.js';
import type { Twist } from './galPrompts.js';
export interface MatchRecord {
    at: number;
    rounds: number;
    players: Array<{
        userId: string;
        nickname: string;
        score: number;
        won: boolean;
        roundsWon: number;
        votes: number;
    }>;
    fame: Array<{
        prompt: string;
        twist: Twist;
        userId: string;
        nickname: string;
        votes: number;
        strokes: Stroke[];
    }>;
}
export interface Totals {
    matches: number;
    wins: number;
    points: number;
    roundsWon: number;
    votes: number;
    best: number;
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
export interface Fame {
    at: number;
    prompt: string;
    twist: string;
    userId: string;
    name: string;
    votes: number;
    strokes: Stroke[];
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    fame: Fame[];
}
export declare const seasonOf: (now?: number) => string;
export declare function countable(r: MatchRecord): boolean;
export declare function ensureSchema(): Promise<void>;
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=galStats.d.ts.map