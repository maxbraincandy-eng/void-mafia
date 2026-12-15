/**
 * ერთი ღამე — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/oneCore.ts, the room in services/oneService.ts. This file hears a request, asks them, and
 * tells the room: every viewer gets their OWN state (`one:state`), so cards and night actions are never broadcast.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerOneHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleOneDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=one.d.ts.map