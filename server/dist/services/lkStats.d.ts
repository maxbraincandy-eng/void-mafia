/**
 * ლუდო — the board and the last games. Small tables, made here the first time they are needed:
 *
 *   lk_stats   one row per player for all time and for the month: games, wins, second places, captures, pieces brought home.
 *   lk_games   the last games: the winners and every player's place.
 *
 * Only games with two people or more count (a game against bots alone cannot be farmed for a place on the board).
 */
export interface MatchRecord {
    at: number;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
        place: number;
        captures: number;
        home: number;
    }>;
    winners: string[];
    rows: Array<{
        name: string;
        place: number;
        color: string;
        captures: number;
    }>;
}
export interface Totals {
    matches: number;
    wins: number;
    seconds: number;
    captures: number;
    home: number;
}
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
    rows: MatchRecord['rows'];
}
export interface Board {
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
    recent: Recent[];
}
export declare const countable: (r: MatchRecord) => boolean;
export declare const seasonOf: (now?: number) => string;
export declare function ensureSchema(): Promise<void>;
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=lkStats.d.ts.map