/**
 * ნდობა თუ ღალატი — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/trustCore.ts, the room in services/trustService.ts, the board in services/trustStats.ts. This
 * file hears a request, asks them, and tells the room. A choice is answered at once (only "chosen", never what); the
 * clock is looked at a few times a second, and a change is sent to everybody in the room.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerTrustHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleTrustDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=trust.d.ts.map