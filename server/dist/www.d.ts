/**
 * "What? Where? When?" (რა? სად? როდის?) team quiz game socket handlers.
 *
 * Who is who at the table, and why the host leaving ends the game, is at the top of services/wwwService.ts.
 * Watching, removing, handing over and waking up are answered by the shared table kit (registerTableExtras,
 * `www:spectate|watch_list|kick|transfer_host|nudge`) through the adapter below.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerWWWHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleWWWDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=www.d.ts.map