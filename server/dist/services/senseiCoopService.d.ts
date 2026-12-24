/**
 * სენსეის კუჭები — two at a time: the rooms.
 *
 * Sensei and Yavela go through a level together, each on their own phone. The server does not run the
 * level — each phone does, for its own player, so that nothing a thumb does ever waits for a network —
 * and it keeps only what two phones must agree on: who is in the room, who plays whom, which level it
 * is, and that the round has begun. Everything else it carries from one to the other and does not look
 * at (see senseiCoop.ts), after cutting it down to numbers of a sane size.
 *
 * A room holds two. The one who made it is Sensei, who eats the kuchebi; the one who came in is
 * Yavela, who takes the medals; the host may swap them before the start. Rooms are held in memory,
 * like the other table games: a restart ends the rounds in progress.
 */
export declare const MAX_PLAYERS = 2;
/** People who may sit and watch one room. They are not players: no seat, no role, no say in the level. */
export declare const MAX_SPECTATORS = 20;
export declare const LEVEL_COUNT = 15;
/** A seat whose phone has been gone for this long is given up: the other player is on their own. */
export declare const SEAT_GRACE_MS = 90000;
export type Role = 'sensei' | 'yavela';
export type Status = 'lobby' | 'playing';
/** How someone looks. A guest has no profile, so nothing to show but a name. */
export interface Who {
    avatar?: string;
    avatarUrl?: string | null;
    frame?: string | null;
}
export interface Seat {
    userId: string;
    socketId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
    connected: boolean;
    role: Role;
    /** When this seat last had a phone on the line (for giving up a seat that was never taken back). */
    lastSeen: number;
}
/**
 * Somebody watching. Nothing about them is held for later: a phone that drops is simply not watching
 * any more, and walks back in through the front door if it wants to.
 */
export interface Watcher {
    userId: string;
    socketId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}
export interface Room {
    id: string;
    code: string;
    /** პირადი ოთახი (services/tablePrivacy.ts). */
    isPrivate?: boolean;
    allowWatch?: boolean;
    hostId: string;
    status: Status;
    players: Seat[];
    /** Whoever is watching, in the order they sat down. */
    spectators: Watcher[];
    /**
     * The last whole list of what each player has done, as they said it. A watcher who sits down in the
     * middle of a level is given these at once, instead of seeing everything already eaten still there
     * until the next whole list comes round.
     */
    lastFull: Partial<Record<Role, Sync>>;
    /** 0 for 1-1 … 14 for 5-3. */
    level: number;
    /** Counts up with every start, so a phone can tell a new round from the one it is already in. */
    round: number;
    createdAt: number;
    startedAt: number;
}
export declare function _reset(): void;
export declare function getRoom(id: string): Room | null;
export declare function getRoomByCode(code: string): Room | null;
export declare function roomOf(userId: string): Room | null;
export declare function createRoom(userId: string, socketId: string, nickname: string, who?: Who, level?: unknown, now?: number): Room;
/**
 * Sit down in a room that has not started and has a place. Somebody already in it is simply back on a
 * new socket — a phone that reloaded, a network that changed.
 */
export declare function joinRoom(code: string, userId: string, socketId: string, nickname: string, who?: Who, now?: number): Room | null;
/**
 * Sit down to watch a room — in its lobby or in the middle of a level, never in one with nobody left in
 * it. A watcher takes no seat: they are not counted when the room is full, nor when it is time to
 * start, and nothing they say reaches the players. Somebody who is already playing here and asks to
 * watch is simply back at their own seat. `isNew` is true when the audience grew.
 */
export declare function spectateRoom(code: string, userId: string, socketId: string, nickname: string, who?: Who): {
    room: Room;
    isNew: boolean;
} | null;
export declare const isWatcher: (r: Room, userId: string) => boolean;
export declare const isPlayer: (r: Room, userId: string) => boolean;
/** Walk out. The one who is left goes on — and is host, if the host was the one who went. */
export declare function leaveRoom(roomId: string, userId: string): Room | null;
/** Rooms with a free place that have not started: what the front door shows. */
export declare function listRooms(): Array<{
    id: string;
    code: string;
    hostName: string;
    level: number;
    playerCount: number;
    maxPlayers: number;
}>;
/** Rooms somebody can sit down to watch: any with a player still on the line, in the lobby or in a level. */
export interface WatchItem {
    id: string;
    code: string;
    hostName: string;
    level: number;
    status: Status;
    playerCount: number;
    maxPlayers: number;
    spectatorCount: number;
    names: string[];
}
export declare function listWatchable(): WatchItem[];
/** The host chooses the level and who is who. Only before the start. */
export declare function setConfig(roomId: string, byUserId: string, cfg: {
    level?: unknown;
    swap?: unknown;
}): Room | null;
/**
 * The host starts a round: from the lobby, or — once the level has been played — straight on to the
 * next. It takes two, both on the line.
 */
export declare function startRound(roomId: string, byUserId: string, cfg?: {
    level?: unknown;
}, now?: number): Room | null;
/** The host takes everybody back to the lobby (to choose another level, or to wait for someone). */
export declare function backToLobby(roomId: string, byUserId: string): Room | null;
/** The other seat, if there is one. */
export declare function peerOf(roomId: string, userId: string): Seat | null;
/** Back on a new socket after a drop or a reload: the same seat. */
export declare function resumeForUser(userId: string, socketId: string, now?: number): Room | null;
/**
 * A connection went. In the lobby that is the same as leaving; in a round the seat is kept, for a
 * while, so that a phone that lost its network can come back to the very same level.
 */
export declare function disconnectSocket(socketId: string, now?: number): {
    roomId: string;
    room: Room | null;
} | null;
/** Give up the seats whose phones have been gone for too long. Returns the rooms that changed. */
export declare function sweepSeats(now?: number): string[];
/** A phone is not heard more often than `gapMs` for each kind of thing it says. */
export declare function allowRelay(userId: string, kind: string, gapMs: number, now?: number): boolean;
/** What a player last said in full: kept for whoever sits down to watch later. Only a whole list is kept. */
export declare function rememberFull(roomId: string, role: Role, sync: Sync): void;
/** The voice room of a Sensei room is named after it — the client and the token route both rely on this. */
export declare const senseiVoiceRoom: (roomId: string) => string;
/**
 * Who may be HEARD in a room's voice room: the two players. Somebody watching, or a stranger who knows
 * the room's id, gets a token that can only listen. Decided here, from who is actually in the room —
 * never from anything the asker says. Null for a room that is not a Sensei one.
 */
export declare function senseiVoiceRights(room: string, identity: string): {
    canPublish: boolean;
} | null;
/** Where he is and what he is doing, as a short list of numbers. Anything else is refused. */
export declare function cleanState(raw: unknown): number[] | null;
export interface Tally {
    items: number;
    gold: number;
    secrets: number;
    deaths: number;
    time: number;
    capKept: boolean;
    legendary: boolean;
    role: Role;
}
export interface Sync {
    taken: number[];
    killed: number[];
    broken: number[];
    flags: number[];
    zones: number[];
    boss: number | null;
    done: Tally | null;
    full: boolean;
}
/**
 * What one phone knows about the level, for the other: what was eaten, who was beaten, which blocks
 * are broken, which flags are up, the boss's strength, and — at the end — what it all came to. Every
 * list only ever grows, so the other phone can take it in any order, twice, or late.
 */
export declare function cleanSync(raw: unknown): Sync | null;
export interface RoomView {
    id: string;
    code: string;
    status: Status;
    hostId: string;
    level: number;
    round: number;
    players: Array<{
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
        connected: boolean;
        role: Role;
    }>;
    /** Everybody is shown who is watching, the players above all. */
    spectators: Array<{
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }>;
    serverNow: number;
}
export declare function publicView(r: Room, now?: number): RoomView;
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=senseiCoopService.d.ts.map