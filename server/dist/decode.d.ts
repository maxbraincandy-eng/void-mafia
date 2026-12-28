/**
 * «გაშიფრე»: socket handlers, the clock and the owner's puzzle editor. The rules and what each viewer may see are in
 * services/decodeService.ts; a state is always made per viewer (never broadcast to the socket room as one).
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerDecodeHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleDecodeDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=decode.d.ts.map