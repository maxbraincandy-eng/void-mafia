/**
 * ყაველას თავგადასავალი — socket handlers and the clock that closes a round.
 *
 * The rules and the checking are in services/yavelaService.ts; what is kept is in
 * services/yavelaStats.ts. This file only hears a request, asks them, and tells the room.
 *
 * A room is one socket.io room. Everyone in it is sent the same thing — there is nothing here that
 * one player may see and another may not, once the round has begun — so a broadcast is enough. Its
 * watchers are another (`yavela:<id>:w`): they are sent the same, and in a round the position of each
 * player's thumb as well, which no player is sent.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerYavelaHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleYavelaDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=yavela.d.ts.map