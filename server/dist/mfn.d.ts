/**
 * მაფიის ღამე — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/mfnCore.ts, the room in services/mfnService.ts. This file hears a request, asks them, and
 * tells the room: every viewer gets their OWN state (`mfn:state`), so who has which role is never broadcast.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerMfnHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleMfnDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=mfn.d.ts.map