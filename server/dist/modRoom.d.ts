/**
 * The room control screen of the staff console, the penalty steps, a player's timeline, the 10-second undo and the
 * warning a player has to acknowledge. Events are registered from modQuick.ts, behind its staff gate.
 *
 * Who sees a room is exactly who sees it on the live board (modConsole.liveBoard): closed rooms are the owner's alone and
 * hidden people are left out. Acting on a person needs `kick` (moderator+) and a rank above theirs.
 */
import type { Server, Socket } from 'socket.io';
import { type PlayerProfile } from './types/index.js';
type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;
export interface ModRoomDeps {
    kickClassic(mod: PlayerProfile, targetProfileId: string, reason: string): Promise<void>;
    /** Classic lobby only: a seated player moves to the watchers. Throws (in Georgian) when it cannot. */
    spectateClassic(roomId: string, targetProfileId: string): void;
    afterXm(io: AnyServer, matchId: string, targetSocketId: string | null): void;
}
/** Tell everybody in the locked rooms what is off for them; forget rooms that are gone. */
export declare function syncLocks(io: AnyServer): void;
/** Once per connection: every game's chat goes through here, so a frozen room is frozen whichever event carries the line. */
export declare function installRoomGate(socket: AnySocket): void;
export type Gate = (cb: any, key: string, limit?: number) => Promise<PlayerProfile | null>;
/** How many penalties this person had in the last 90 days: what the suggested step is counted from. */
export declare function priorPenalties(targetId: string): Promise<number>;
export declare function registerModRoomHandlers(io: AnyServer, socket: AnySocket, gate: Gate, deps: ModRoomDeps): void;
/** What the warned player sees until they say they have (not staff: any signed-in player, their own only). */
export declare function registerWarningHandlers(socket: AnySocket): void;
export {};
//# sourceMappingURL=modRoom.d.ts.map