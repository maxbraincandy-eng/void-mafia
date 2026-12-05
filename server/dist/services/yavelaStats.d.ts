/**
 * ყაველას თავგადასავალი — what each player has collected, and who is more Yavela.
 *
 * Two rows per player: one for all time and one for the month, so the board can say who holds this
 * season's cup and who holds it for good. A round — played alone or in a room — is added to both in
 * one transaction.
 *
 * The table is made here, the first time anything needs it, rather than in db.ts: the game is
 * self-contained, and a game that can be removed by deleting its files should not have left a table
 * definition behind in the shared schema. Poker does the same.
 *
 * "More Yavela" is, as the saying goes, whoever has more cups and medals: cups first, then medals,
 * then points. How many hands were played counts for the rank star and nothing else.
 */
import type { Award } from './yavelaService.js';
export interface Totals {
    rounds: number;
    wins: number;
    cups: number;
    bronze: number;
    silver: number;
    gold: number;
    points: number;
    best: number;
}
export declare const noTotals: () => Totals;
export interface BoardRow extends Totals {
    rank: number;
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    /** Hands played, ever — the rank star is drawn from this, even on the season's board. */
    totalRounds: number;
}
/**
 * Which board. `top`: who scored most in one single run, ever. `all`: who holds the most, added up over
 * every hand. `season` (this month, added up) is no longer shown, but a phone that has not been
 * reloaded since it was could still ask for it, so it is still answered.
 */
export type Scope = 'top' | 'season' | 'all';
/** "2026-12" — the month, in UTC. */
export declare function seasonOf(now?: number): string;
/** Create the table once per process. A failure is not remembered: the next call tries again. */
export declare function ensureSchema(): Promise<void>;
/** Add one finished round to a player's all-time row and this month's. */
export declare function recordRound(a: Award, now?: number): Promise<void>;
/** What one player holds, for all time and this month. */
export declare function getMine(userId: string, now?: number): Promise<{
    all: Totals;
    season: Totals;
    seasonKey: string;
}>;
/**
 * The board. `top`: the best single run, then cups, then points. `all` and `season`: cups, then medals,
 * then points. `me` is added if they are not in the top.
 */
export declare function getBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<{
    rows: BoardRow[];
    me: BoardRow | null;
    seasonKey: string;
}>;
//# sourceMappingURL=yavelaStats.d.ts.map