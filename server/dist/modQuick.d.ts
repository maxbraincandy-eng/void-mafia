/**
 * Moderator quick-actions panel, over sockets: one screen with new reports, suspicious accounts that are online
 * right now, the latest moderation actions, a player search and "who is in my room".
 *
 * The rules (who may do what, the suspicion score) live in services/modQuickCore.ts and are unit-tested. This file
 * only reads the database, applies those rules, and calls the SAME service functions the old `mod:*` handlers call
 * (warnPlayer / mutePlayer / banPlayer / resolveReport …) so mod_logs entries are identical. The socket side
 * effects (the target is told, a banned player is disconnected, a kick leaves the room) come in through `deps`
 * from socket.ts, which owns that machinery.
 *
 * Never returned: emails, IPs, password hashes, auth accounts. Only what ModDashboardPage already shows.
 */
import type { Server, Socket } from 'socket.io';
import { type ModRoomDeps } from './modRoom.js';
import type { PlayerProfile } from './types/index.js';
type AnyServer = Pick<Server, 'emit' | 'to'> & {
    sockets: Server['sockets'];
    sockets_?: never;
};
type AnySocket = Pick<Socket, 'on' | 'emit' | 'id' | 'rooms'> & {
    data: any;
};
export interface ModQuickDeps {
    rateOk: (key: string, limit?: number) => boolean;
    ok: (data: unknown) => unknown;
    err: (message: string) => unknown;
    notifyMods: (type: string, message: string, targetName?: string) => Promise<void>;
    /** Remove the player from whatever classic room they are in (same as mod:kick_player). Throws if not in one. */
    kickAnywhere: (mod: PlayerProfile, targetProfileId: string, reason: string) => Promise<void>;
    /** Take a socket out of its classic room (used before disconnecting a banned player). */
    dropFromRoom: (targetSocketId: string) => void;
    room: ModRoomDeps;
}
export interface Signals {
    n24: number;
    d24: number;
    wm7: number;
    total: number;
}
export interface QuickPerson {
    id: string;
    username: string;
    publicId: number | null;
    avatar: string;
    avatarUrl: string | null;
    level: number;
    modLevel: string | null;
    online: boolean;
    muted: boolean;
    frozen: boolean;
    banned: boolean;
    openReports24h: number;
    totalReports: number;
    warnMute7d: number;
    /** How many moderator notes exist about this person. */
    notes: number;
    /** The viewer outranks this person, so the action buttons may be shown. */
    actable: boolean;
}
export interface Counts {
    openReports: number;
    unassigned: number;
    suspiciousOnline: number;
}
export declare function loadCounts(): Promise<Counts>;
/** Tell every online moderator the new counts. Debounced, background, never throws. */
export declare function pushModBadge(io: {
    sockets: Server['sockets'];
}): void;
export declare function registerModQuickHandlers(io: AnyServer, socket: AnySocket, deps: ModQuickDeps): void;
export {};
//# sourceMappingURL=modQuick.d.ts.map