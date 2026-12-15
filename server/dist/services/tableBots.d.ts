/**
 * Bots at a party table, the same way in every game: a seat flagged `bot: true`, userId `bot:<game>:<n>`, a Georgian
 * name with 🤖, an avatar emoji. A bot is always present, never chats, is never reported, and never reaches a
 * leaderboard (`isTableBot` is the one test, used by every recorder). The host adds and removes them in the lobby,
 * within the game's own maximum; the game's tick loop plays them after a human-like pause.
 *
 * (Ludo, Ballistix and Ice have their own older bot seats; they are not touched by this.)
 */
import type { Seat, Table } from './tableKit.js';
export declare const TABLE_BOT_PREFIX = "bot:";
export declare const isTableBot: (userId: string | null | undefined) => boolean;
export declare const TABLE_BOT_NAMES: string[];
export declare const TABLE_BOT_AVATARS: string[];
/** A bot's pause before it acts (ms). */
export declare const BOT_MIN_MS = 700;
export declare const BOT_MAX_MS = 1800;
export declare const botDelay: (rnd?: () => number) => number;
export declare const botsIn: <P extends Seat>(m: Pick<Table<P>, "players">) => P[];
/** The people at the table: not bots, and (for games that keep a leaver's seat) not gone. */
export declare const peopleIn: <P extends Seat & {
    left?: boolean;
}>(m: Pick<Table<P>, "players">) => P[];
export declare const botLine: (n: number) => string;
/** For a recorder: the people only. */
export declare const withoutBots: <T extends {
    userId: string;
}>(xs: T[]) => T[];
/**
 * Seat a bot in the lobby. Only the host, only before the game, only while there is room. `make` turns the plain seat into
 * the game's own kind of seat. Returns the seat, or the reason (Georgian) it could not be done.
 */
export declare function addBotSeat<P extends Seat>(m: Table<P> & {
    status: string;
    maxPlayers: number;
}, lobbyStatus: string, game: string, byUserId: string, make: (base: Seat) => P, rnd?: () => number): P | string;
/** The host sends a bot away (in the lobby). Whether it was removed. */
export declare function removeBotSeat<P extends Seat>(m: Table<P> & {
    status: string;
}, lobbyStatus: string, byUserId: string, botId: string): boolean;
/**
 * When is a bot's action due? The first time it is asked it sets a pause, and says no; once the pause is over, yes
 * (and the pause is forgotten, so the next action pauses again). `timers` lives on the match.
 */
export declare function botDue(timers: Map<string, number>, key: string, now: number, rnd?: () => number): boolean;
//# sourceMappingURL=tableBots.d.ts.map