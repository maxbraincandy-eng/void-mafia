/**
 * ნდობა თუ ღალატი — the board and the last games. Small tables, made here the first time they are needed:
 *
 *   trust_stats   one row per player for all time and for the month: games, wins, points, how often they trusted.
 *   trust_games   the last games: the winners and every player's place, points and trust.
 */
export interface MatchRecord {
    at: number;
    players: Array<{
        userId: string;
        nickname: string;
        won: boolean;
        place: number;
        points: number;
        splits: number;
        steals: number;
    }>;
    winners: string[];
    /** A bot sat at it: it is not counted. */
    bots?: boolean;
    rows: Array<{
        name: string;
        place: number;
        points: number;
        trust: number | null;
    }>;
}
export interface Totals {
    matches: number;
    wins: number;
    points: number;
    splits: number;
    steals: number;
}
export type Scope = 'all' | 'season';
export interface BoardRow extends Totals {
    rank: number;
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    trust: number | null;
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
    saints: BoardRow[];
    snakes: BoardRow[];
}
export declare const countable: (r: MatchRecord) => boolean;
export declare const seasonOf: (now?: number) => string;
export declare function ensureSchema(): Promise<void>;
export declare function recordMatch(rec: MatchRecord): Promise<void>;
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<Board>;
//# sourceMappingURL=trustStats.d.ts.map