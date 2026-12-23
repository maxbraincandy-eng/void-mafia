import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerIceHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleIceDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=ice.d.ts.map