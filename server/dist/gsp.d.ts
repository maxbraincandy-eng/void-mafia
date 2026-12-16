/**
 * ჭორიანი სოფელი — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/gspCore.ts, the room in services/gspService.ts. This file hears a request, asks them, and
 * tells the room: every viewer gets their OWN state (`gsp:state`), so who the Gossipers are is never broadcast.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerGspHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleGspDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=gsp.d.ts.map