/**
 * ბუნკერი — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/bnkCore.ts, the room in services/bnkService.ts. This file hears a request, asks them, and
 * tells the room: every viewer gets their OWN state (`bnk:state`), so cards, special cards and votes are never broadcast.
 * The table chat is a "ghost chat" while a game is going on: the eliminated and the watchers talk where the players do not hear.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
/** The results (verdict, epilogue, everybody's cards) take a while to read: the table stays a full minute before going back by itself. */
export declare const RESULTS_STAY_MS = 60000;
export declare function registerBnkHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleBnkDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=bnk.d.ts.map