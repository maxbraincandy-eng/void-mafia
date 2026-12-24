import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
import { type JokerMatch } from './services/jokerService.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function toListItem(match: JokerMatch): {
    id: string;
    code: string;
    status: "waiting" | "finished" | "playing" | "declaration" | "round_end";
    mode: "classic" | "nines_only";
    playerNames: string[];
    playerCount: number;
    spectatorCount: number;
    createdAt: number;
};
export declare function registerJokerHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleJokerDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=joker.d.ts.map