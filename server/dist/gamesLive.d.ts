/**
 * Who is at the games right now: for the Games hub, so a tile can say "3 playing" and light up.
 *
 * Every table game keeps its people in socket.io rooms named `<prefix>:<tableId>`, so the count is read from the
 * rooms themselves — one place, no game has to report anything. Watchers who sit down unseen (stealth) are not
 * counted. Classic mafia keeps its own rooms and is counted from them.
 */
import type { Server, Socket } from 'socket.io';
type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;
/** The prefixes of the games' socket rooms (see each game's ROOM helper). */
export declare const GAME_ROOM_PREFIXES: readonly ["alias", "auc", "blackout", "bx", "ck", "cn", "deathrun", "draw", "gal", "guess", "ice", "identity", "jk", "lies", "lk", "ld", "one", "gsp", "mfn", "bnk", "court", "ag", "decode", "ring", "mine", "sensei", "spyfall", "vor", "xm", "tel", "toko", "trust", "uno", "wp", "whosaid", "www", "yavela"];
/**
 * Georgian titles for the prefixes (as in the Games hub / INVITABLE_GAMES). Prefixes of one game share a title
 * (`lk` and `ld` are both Ludo) and are merged where titles are shown.
 */
export declare const GAME_TITLES: Record<string, {
    title: string;
    emoji: string;
}>;
export interface LiveCounts {
    people: Record<string, number>;
    tables: Record<string, number>; /** public rooms still gathering players (a human at them): the "open tables" of the hub */
    open?: Record<string, number>;
}
/** Count the sockets in the rooms `prefix:*`. A socket in two rooms of one game counts once. */
export declare function countLive(rooms: ReadonlyMap<string, ReadonlySet<string>>, hidden?: (sid: string) => boolean): LiveCounts;
/**
 * Every game broadcasts its PUBLIC list (`<prefix>:list_update`: private tables are never in it). The hub's "open tables" are
 * the rooms in the latest such list that are still gathering players and have somebody at them.
 */
export declare function noteList(event: string, payload: unknown): void;
/** The counts, cached 4 s: the Games hub and every moderator panel ask. */
export declare function getLiveCounts(io: AnyServer): LiveCounts;
export interface LiveRow {
    prefix: string;
    title: string;
    emoji: string;
    people: number;
    tables: number;
}
/** Rows for the moderators' "alive now" tab: one per game (Ludo's two prefixes merged), busiest first, empty ones left out. */
export declare function liveRows(c: LiveCounts): LiveRow[];
export declare function registerGamesLive(io: AnyServer, socket: AnySocket): void;
export {};
//# sourceMappingURL=gamesLive.d.ts.map