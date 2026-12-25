import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
/** XP for a game that was really played: two minutes and twelve moves at least, people only, two different ones. */
export declare const LUDO_XP_MIN: {
    readonly ms: 120000;
    readonly moves: 12;
};
export declare function payLudo(match: {
    startedAt?: number;
    moves?: number;
    players: Record<string, {
        profileId?: string | null;
        socketId?: string;
        isBot?: boolean;
    } | null | undefined>;
}, winner: string | null | undefined): void;
export declare function registerLudoHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleLudoDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=ludo.d.ts.map