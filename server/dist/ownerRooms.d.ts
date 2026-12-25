/**
 * The owner and private rooms (moderation), and what the owner may do while unseen.
 *
 *  - `owner:private_list` {}             → every private room of every game (to this socket only — never broadcast)
 *  - `owner:private_watch` {game, id}    → a watching pass for that room (audit-logged); the client then sits down
 *    to watch the usual way. No code is needed, no seat can be taken.
 *  - `owner:table_watch` {prefix, id}   → the same unseen pass for any live table (liveTables.ts)
 *  - `owner:silenced` {silenced, watchOnly} → the owner's screens hide the 😊 / 💬 / mic (and take-a-seat) controls
 *
 * Every check is made here from the signed-in profile; nothing a client says about itself counts.
 * While unseen (a private room, or Invisible / Ghost anywhere) the owner's chat, reactions, wake-ups and microphone
 * are refused by the gate below, whatever the screen shows.
 */
import type { Server, Socket } from 'socket.io';
type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;
export declare const E_SILENT = "\u10E3\u10EE\u10D8\u10DA\u10D0\u10D5 \u10E0\u10D4\u10DF\u10D8\u10DB\u10E8\u10D8 \u10D5\u10D4\u10E0 \u10D3\u10D0\u10EC\u10D4\u10E0 \u10D3\u10D0 \u10D5\u10D4\u10E0 \u10D8\u10E1\u10D0\u10E3\u10D1\u10E0\u10D4\u10D1";
export declare const E_WATCH_ONLY = "\u10DE\u10D8\u10E0\u10D0\u10D3 \u10DD\u10D7\u10D0\u10EE\u10E8\u10D8 \u10DB\u10EE\u10DD\u10DA\u10DD\u10D3 \u10E7\u10E3\u10E0\u10D4\u10D1\u10D0 \u10E8\u10D4\u10D8\u10EB\u10DA\u10D4\u10D1\u10D0";
export declare const isVisibleAct: (event: string) => boolean;
/** A voice offer or answer that says "I only listen", so no sound of the sender's is played. */
export declare function receiveOnly(v: unknown): unknown;
export interface PrivateRoomRow {
    game: string;
    id: string;
    title: string;
    emoji: string;
    host: string;
    players: number;
    status: string;
    /** false: this game has no spectator mode. */
    watchable: boolean;
}
export declare function privateRooms(io: AnyServer): PrivateRoomRow[];
/** Staff below the owner asking to act on a closed room. */
export declare const E_PRIVATE_ROOM = "\u10DE\u10D8\u10E0\u10D0\u10D3 \u10DD\u10D7\u10D0\u10EE\u10D6\u10D4 \u10DB\u10DD\u10E5\u10DB\u10D4\u10D3\u10D4\u10D1\u10D0 \u10DB\u10EE\u10DD\u10DA\u10DD\u10D3 \u10DD\u10E3\u10DC\u10D4\u10E0\u10E1 \u10E8\u10D4\u10E3\u10EB\u10DA\u10D8\u10D0";
/** Is this person at any closed table right now (classic mafia or another game)? */
export declare function inPrivateRoom(io: AnyServer, pid: string): boolean;
/** The socket room names of the private tables (the moderators' live board shows nobody at them). */
export declare function privateSocketRooms(io: AnyServer): Set<string>;
/** Install once per connection, before the games register (the gate must see events first). */
export declare function registerOwnerRooms(io: AnyServer, socket: AnySocket): void;
export {};
//# sourceMappingURL=ownerRooms.d.ts.map