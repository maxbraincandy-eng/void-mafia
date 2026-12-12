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
export declare const GAME_ROOM_PREFIXES: readonly ["alias", "auc", "blackout", "bx", "ck", "cn", "deathrun", "draw", "gal", "guess", "ice", "jk", "lies", "lk", "ld", "sensei", "spyfall", "xm", "tel", "toko", "trust", "uno", "wp", "whosaid", "www", "yavela"];
export interface LiveCounts {
    people: Record<string, number>;
    tables: Record<string, number>;
}
/** Count the sockets in the rooms `prefix:*`. A socket in two rooms of one game counts once. */
export declare function countLive(rooms: ReadonlyMap<string, ReadonlySet<string>>, hidden?: (sid: string) => boolean): LiveCounts;
export declare function registerGamesLive(io: AnyServer, socket: AnySocket): void;
export {};
//# sourceMappingURL=gamesLive.d.ts.map