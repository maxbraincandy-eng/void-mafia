/**
 * თამაშების მეფე (King of Games) — ONE monthly ranking across every table game.
 *
 * Scoring (per finished game that the game's own stats count — each game's `countable`):
 *   participation  +2
 *   by place       1st +10, 2nd +6, 3rd +4, everyone else +2
 *   team games     winners +10 each, losers +3 (winner-less draw: everybody +3)
 *   ties           players on the same place share: the average of the places they occupy, rounded up
 *   daily cap      at most DAILY_CAP (800) points per player per UTC day, so nobody can farm it
 * Bots earn nothing and unknown users (guests) are skipped.
 *
 * XP: every King point is also worth XP_PER_KING_POINT account XP (convertKingXp). `king_points.xp_done` on the
 * all-time row remembers, per game, how many points were already paid, so the live path and the start-up backfill
 * can run any number of times. ვოროვსკოი is left out: its tables already pay XP as ალიასი tables (gameProgressService).
 *
 * Tables, made here the first time they are needed:
 *   king_points   one row per player for all time ('all') and for the month ('YYYY-MM'): points, games, wins, by_game JSON
 *   king_daily    points granted per player per UTC day (the cap)
 *   king_settled  the months whose prizes were paid (claimed before paying — safe on restart, never twice)
 * Season end: the first run after the month changes pays the top 3 coins (1000/600/300). No profile frame — the
 * cosmetic system has no per-user seasonal frame hook, so it is coins only.
 */
export type Scope = 'all' | 'season';
export declare const DAILY_CAP = 800;
export declare const PARTICIPATION = 2;
export declare const PLACE_BONUS: readonly [10, 6, 4];
export declare const OTHER_BONUS = 2;
export declare const TEAM_WIN = 10;
export declare const TEAM_LOSS = 3;
export declare const SEASON_PRIZES: readonly [1000, 600, 300];
export declare const seasonOf: (now?: number) => string;
export declare const dayOf: (now?: number) => string;
/** Whole days (rounded up) until the UTC month ends. */
export declare const daysLeft: (now?: number) => number;
/** Points for one player of one game, before the daily cap. `tied` = how many players share this place. */
export declare function kingPoints(o: {
    place?: number;
    tied?: number;
    team?: boolean;
    won?: boolean;
}): number;
/** What is still allowed today. */
export declare const capDaily: (used: number, pts: number, cap?: number) => number;
export declare function ensureSchema(): Promise<void>;
export interface KingAward {
    userId: string;
    game: string;
    /** 1-based place; ignored for team games. */
    place?: number;
    tied?: number;
    players?: number;
    team?: boolean;
    won?: boolean;
    at?: number;
}
/** Give one player the points of one game. Returns the points actually granted (after the daily cap). */
export declare function awardKing(a: KingAward): Promise<number>;
export declare const XP_PER_KING_POINT = 3;
/** Games whose XP is paid elsewhere already (award() in their own code; ვოროვსკოი as an ალიასი table). */
export declare const KING_XP_EXCLUDED: ReadonlySet<string>;
export interface TableSeat {
    userId: string;
    won?: boolean;
    /** Higher is better; used to rank when the game is not a team game. Equal scores share the place. */
    score?: number;
    /** False for somebody who was not at the table at the end. */
    present?: boolean;
    bot?: boolean;
}
export interface FinishedTable {
    /** One game, the same every time it is reported. */
    key: string;
    game: string;
    seats: TableSeat[];
    team?: boolean;
    at?: number;
    /** False: classic mafia, whose history is already in game_players. */
    log?: boolean;
}
/**
 * The funnel for a finished game that has no recorder of its own: the game's own server-side result in, at most
 * once per key. Returns the players who were given King points.
 *
 * Points need two different accounts still at the table, no computer player anywhere at it, and — for team
 * games — somebody who won and somebody who did not.
 */
export declare function finishTable(t: FinishedTable): Promise<Set<string>>;
/** The points per game that have not been turned into XP yet. */
export declare function pendingKingXp(byGame: Record<string, number>, done: Record<string, number>): Array<{
    game: string;
    points: number;
}>;
/**
 * Pays one player's unconverted King points as XP. Claim and payment are one transaction. Returns the XP paid.
 * `pay: false` (the start-up backfill): levels reached this way bring no coins.
 */
export declare function convertKingXp(userId: string, opts?: {
    pay?: boolean;
}): Promise<number>;
/** Start-up: turns all the King points collected so far into XP, once. Safe to run again. */
export declare function backfillKingXp(): Promise<{
    players: number;
    xp: number;
}>;
export interface KingStanding {
    points: number;
    rank: number;
    games: number;
    wins: number;
    byGame: Record<string, number>;
}
/** One player's own line for all time and for this month, with the rank; null when they have no points there. */
export declare function getKingStanding(userId: string, now?: number): Promise<{
    all: KingStanding | null;
    season: KingStanding | null;
    seasonKey: string;
    daysLeft: number;
}>;
interface Seat {
    userId: string;
    place?: number;
    won?: boolean;
}
/** Ranks seats (same place = tie) and awards everybody. Players list = every human and bot at the table. */
export declare function awardKingMatch(game: string, seats: Seat[], opts?: {
    team?: boolean;
    at?: number;
}): Promise<void>;
/**
 * The one line each game calls from its match recorder: `void kingRecord('lk', rec)`.
 * Mirrors each game's own `countable` (the caller already checked it inside recordMatch, so this repeats the rule).
 */
export declare function kingRecord(game: 'lk' | 'trust' | 'one' | 'gsp' | 'mfn' | 'bnk' | 'auc' | 'gal' | 'tel' | 'guess' | 'bx' | 'vor' | 'court' | 'ag' | 'identity' | 'decode' | 'ring' | 'mine', rec: any): Promise<void>;
export interface KingRow {
    rank: number;
    userId: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
    points: number;
    games: number;
    wins: number;
    byGame: Record<string, number>;
}
export interface KingBoard {
    rows: KingRow[];
    me: KingRow | null;
    seasonKey: string;
    daysLeft: number;
    prizes: number[];
    cap: number;
}
export declare function getKingBoard(scope: Scope, userId: string | null, now?: number, limit?: number): Promise<KingBoard>;
/**
 * Pays the top 3 of the month that just ended. Idempotent: the month is claimed first (primary key), so a restart or
 * a second instance gets null. `grant` is injected (coinService), `notify` optional.
 */
export declare function settleKingSeason(grant: (playerId: string, amount: number, description: string) => Promise<void>, notify?: (playerId: string, title: string, body: string) => Promise<unknown>, now?: number): Promise<{
    season: string;
    paid: number;
} | null>;
/** `king:board {scope}` → ack({ok, data}). */
export declare function registerKingHandlers(socket: {
    data: {
        profileId?: string | null;
    };
    on: (e: any, h: (...a: any[]) => void) => unknown;
}): void;
export {};
//# sourceMappingURL=kingStats.d.ts.map