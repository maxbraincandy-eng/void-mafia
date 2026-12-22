/**
 * «სასამართლო» — socket handlers and the loop that moves the rooms on by the clock. The rules and the room are in
 * services/courtService.ts; every viewer gets their OWN state (`court:state`), so hands, witness cards and votes are never broadcast.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerCourtHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleCourtDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=court.d.ts.map