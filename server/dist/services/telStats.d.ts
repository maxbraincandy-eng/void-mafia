/**
 * გატეხილი ტელეფონი — what each player has made of it, who is first, and the hall of fame of the funniest chains.
 *
 *   tel_stats  one row per player for all time and one for the month: matches, matches won (most laughs), laughs got, best.
 *   tel_fame   the funniest chain of a match (the most laughs), newest first: its phrases and drawings, shown as a story.
 *
 * Only a match with at least four people is kept, and only for somebody with a profile.
 */
import type { Stroke } from './galService.js';
export interface FameChain {
    ownerName: string;
    laughs: number;
    entries: Array<{
        nickname: string;
        kind: 'text' | 'draw';
        text: string;
        strokes: Stroke[];
    }>;
}
export interface MatchRecord {
    at: number;
    steps: number;
    players: Array<{
        userId: string;
        nickname: string;
        score: number;
        won: boolean;
    }>;
    fame: FameChain | null;
}
export interface Totals {
    matches: number;
    wins: number;
    laughs: number;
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
export interface Fame extends FameChain {
    at: number;
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    fame: Fame[];
}
export declare const seasonOf: (now?: number) => string;
export declare const countable: (r: MatchRecord) => boolean;
export declare function ensureSchema(): Promise<void>;
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=telStats.d.ts.map