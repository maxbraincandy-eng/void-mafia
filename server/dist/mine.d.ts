/**
 * «ნაღმი»: socket handlers and the clock. The rules and what each viewer may see are in services/mineService.ts;
 * a state is always made per viewer (never broadcast to the socket room as one).
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerMineHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleMineDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=mine.d.ts.map