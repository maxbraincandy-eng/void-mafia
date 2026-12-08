/**
 * მაფიის აუქციონი — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/aucCore.ts, the room in services/aucService.ts, the list and the board in services/aucStats.ts.
 * This file hears a request, asks them, and tells the room. A bid or a pass is answered with the room's state at once; the
 * clock is looked at a few times a second, and a change is sent to everybody in the room — the same screen for everybody.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerAucHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleAucDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=auc.d.ts.map