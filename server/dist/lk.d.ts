/**
 * ლუდო — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/lkCore.ts, the room in services/lkService.ts, the board in services/lkStats.ts. This file
 * hears a request, asks them, and tells the room. The clock is looked at a few times a second; every change is sent to
 * everybody at the table (players and watchers), each their own version.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerLkHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleLkDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=lk.d.ts.map