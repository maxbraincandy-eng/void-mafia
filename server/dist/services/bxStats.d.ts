/**
 * ბალისტიქსი — what each player has made of it, and who is first.
 *
 * Two small tables, made here the first time anything needs them (the game is self-contained, and one that can be
 * removed by deleting its files should not leave a table behind in the shared schema):
 *
 *   bx_stats   one row per player for all time and one for the month: matches played, matches won, goals, own goals,
 *              the best combo, the longest winning streak.
 *   bx_recent  the last matches that were won, newest first: who won, the score, the arena — the winners' list.
 *
 * Only a match between at least two people on different sides is kept, and only for somebody with a profile: a match
 * against computer players alone, or a guest's, would be a board anybody could fill. Games on one phone are not kept.
 */
export interface MatchRecord {
    at: number;
    mode: 'solo' | 'duo';
    target: number;
    arena: string;
    /** Points by side, as they ended. */
    scores: number[];
    players: Array<{
        userId: string;
        nickname: string;
        char: string;
        team: number;
        won: boolean;
        goals: number;
        own: number;
        bestCombo: number;
    }>;
}
export interface Totals {
    matches: number;
    wins: number;
    goals: number;
    own: number;
    bestCombo: number;
    bestStreak: number;
    streak: number;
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
    mode: string;
    target: number;
    arena: string;
    score: string;
    winners: Array<{
        userId: string;
        name: string;
        char: string;
    }>;
    losers: Array<{
        name: string;
        char: string;
    }>;
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    recent: Recent[];
}
/** "2026-12" — the month, in UTC. */
export declare const seasonOf: (now?: number) => string;
/** Whether a match is worth keeping: two people on different sides, and it was played for a while. */
export declare function countable(r: MatchRecord): boolean;
export declare function ensureSchema(): Promise<void>;
/** Keep one finished match: each person's row for all time and for the month, and the winners' list. */
export declare function recordMatch(rec: MatchRecord): Promise<void>;
/** The board: most matches won first, then most goals. `me` is added if they are not among the first. `recent` is the winners' list. */
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=bxStats.d.ts.map