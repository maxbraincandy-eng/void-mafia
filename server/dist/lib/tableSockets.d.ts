import type { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from '../types/index.js';
import type { Who, Seat, Table } from '../services/tableKit.js';
import { type LobbyOps } from '../services/tableLobby.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
/**
 * How somebody looks at a table, and whether they are staff — from their profile. A guest has no profile, so a
 * table shows them by name alone and they have no powers beyond a player's.
 */
export declare function whoIsProfile(profileId: string | null | undefined): Promise<Who>;
/** What a game says about itself, so that what every table has the same way is registered once. */
export interface TableAdapter<M extends Table> {
    /** The game's event prefix: `lies` makes `lies:spectate`, `lies:kick`, … */
    prefix: string;
    /** The game's name, for the moderation log. */
    label: string;
    room(id: string): string;
    getMatch(id: string): M | null;
    getMatchByCode(code: string): M | null;
    /** Sit down to watch (the game decides whether this table may be watched now). */
    spectate(id: string, userId: string, socketId: string, nickname: string, who: Who): {
        match: M;
        isNew: boolean;
    } | null;
    kick(id: string, byUserId: string, targetUserId: string): {
        match: M | null;
        target: Seat;
    } | null;
    transferHost(id: string, byUserId: string, targetUserId: string): M | null;
    nudge(id: string, byUserId: string, targetUserId: string): {
        from: string;
        to: Seat;
    } | 'cooldown' | null;
    listWatchable(): unknown[];
    /** One viewer's version of the table. */
    stateFor(m: M, viewerUserId: string): unknown;
    /** Everybody at the table, players and watchers, is sent their own version of it. */
    broadcast(io: AppServer, id: string): void;
    /** After anything that changed who is at a table: the clocks, everyone's screen, and the open list. */
    settle(io: AppServer, id: string, m: M | null): void;
    /** One table at a time: stand them up from wherever else they were. */
    leaveOther(io: AppServer, socket: AppSocket, keepMatchId?: string): void;
    /** What a new watcher is sent at once besides the state (a drawing so far). */
    onWatch?(socket: AppSocket, m: M): void;
    /** How the game goes back to its lobby: `<prefix>:terminate`, `:to_lobby` and the return after a while. */
    lobby?: LobbyOps<any>;
    /** No shared chat (the game's own talk is enough). */
    noChat?: boolean;
    /** A game that keeps its privacy flag in more than one place brings the rest in step when the host switches it. */
    onPrivacy?(m: M): void;
    /** Why this person may not write this line (a Georgian text), or null. */
    chatGate?(m: M, userId: string, text: string): string | null;
    /** Why this person may not send a 😊 reaction right now (a Georgian text), or null. */
    reactGate?(m: M, userId: string): string | null;
    /** Host-only 🤖: `<prefix>:bot_add` / `:bot_remove`, for a game that seats bots (see services/tableBots.ts). */
    bots?: {
        add(id: string, byUserId: string): {
            ok: boolean;
            error?: string;
        };
        remove(id: string, byUserId: string, botId: string): {
            ok: boolean;
            error?: string;
        };
    };
}
/** Removing and moving somebody from the staff console, without being at the table (modRoom.ts). One per game, filled as games register. */
export interface TableSeats {
    kick(io: AppServer, matchId: string, targetUserId: string): void;
    /** Lobby only (the caller checks): out of the seat and into the watchers. */
    spectate?(io: AppServer, matchId: string, targetUserId: string, socketId: string, nickname: string): Promise<void>;
}
export declare const tableSeats: (prefix: string) => TableSeats | null;
export declare const registerSeats: (prefix: string, s: TableSeats) => void;
/**
 * Watching a table, removing somebody from it, handing it over, and waking somebody up — the events every table
 * game answers the same way (`<prefix>:spectate`, `:watch_list`, `:kick`, `:transfer_host`, `:nudge`). The game
 * still answers its own (create, join, leave, start, …) and sends its own states.
 */
export declare function registerTableExtras<M extends Table>(io: AppServer, socket: AppSocket, a: TableAdapter<M>): void;
/** What the lobby and chat events need of a game: it can be a game that does not use the rest of the kit (alias). */
export type LobbyChatAdapter<M extends Table> = Pick<TableAdapter<M>, 'prefix' | 'room' | 'getMatch' | 'settle' | 'lobby' | 'noChat' | 'reactGate' | 'chatGate'> & {
    /** When a game's rooms are not all `room('')…` (a game with two room prefixes): every start a table's room can have. */
    roomBases?: string[];
    /** With it, the game also answers `<prefix>:privacy_get` / `:set_privacy` and guards its codes (lib/tablePrivacySockets.ts). */
    getMatchByCode?(code: string): M | null;
    /** A game that keeps its privacy flag in more than one place brings the rest in step when the host switches it. */
    onPrivacy?(m: M): void;
};
/** `<prefix>:terminate`, `:to_lobby` (and the return after a while), `:tchat`, `:tchat_hist`, `:tchat_mute`. */
export declare function registerTableLobbyChat<M extends Table>(io: AppServer, socket: AppSocket, a: LobbyChatAdapter<M>): void;
export {};
//# sourceMappingURL=tableSockets.d.ts.map