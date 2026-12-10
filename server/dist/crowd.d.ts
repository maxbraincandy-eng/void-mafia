/** The owner's test accounts: make them, use them on a post, remove them. Nobody else can reach any of it. */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerCrowdHandlers(io: AppServer, socket: AppSocket): void;
export {};
//# sourceMappingURL=crowd.d.ts.map