/**
 * გამოიცანი მოთამაშე — the board, and how well the community knows each name. Small tables, made the first time:
 *
 *   guess_stats   one row per player for all time and for the month: games, wins, names described, guessed, stolen.
 *   guess_names   one row per name on the list: how often it came up, how often it was guessed, how fast.
 */
export interface MatchRecord {
    at: number;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
        described: number;
        guessed: number;
        steals: number;
    }>;
    score: {
        red: number;
        blue: number;
    };
    winner: 'red' | 'blue' | null;
    names: Array<{
        name: string;
        guessed: boolean;
        ms: number;
    }>;
}
export type Scope = 'all' | 'season';
export interface BoardRow {
    rank: number;
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    matches: number;
    wins: number;
    described: number;
    guessed: number;
    steals: number;
}
export interface NameRow {
    name: string;
    shown: number;
    guessed: number;
    rate: number;
    avgSecs: number | null;
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    known: NameRow[];
    unknown: NameRow[];
}
export declare const countable: (r: MatchRecord) => boolean;
export declare const seasonOf: (now?: number) => string;
export declare function ensureSchema(): Promise<void>;
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=guessStats.d.ts.map