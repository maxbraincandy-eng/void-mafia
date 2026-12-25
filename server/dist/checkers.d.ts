import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
/** XP for a game that was really played: a minute and ten moves at least, between two different people. */
export declare const CHECKERS_XP_MIN: {
    readonly ms: 60000;
    readonly moves: 10;
};
export declare function payCheckers(match: {
    startedAt?: number;
    moves?: number;
}, winner: {
    profileId?: string | null;
    socketId?: string;
} | null | undefined, loser: {
    profileId?: string | null;
    socketId?: string;
} | null | undefined, lossReason: 'loss' | 'forfeit'): void;
export declare function sweepAbandonedCheckers(io: AppServer): number;
export declare function registerCheckersHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleCheckersDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=checkers.d.ts.map