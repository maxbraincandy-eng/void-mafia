/**
 * თოკო და ქაშაყუნები — ბადის დერბი: socket handlers and the clock that closes a round.
 *
 * The rules and the checking are in services/tokoService.ts (and the lake itself in derbyCore.ts); what is kept is in
 * services/tokoStats.ts. This file only hears a request, asks them, and tells the room.
 *
 * What every table has the same way (toko:spectate, toko:watch_list, toko:kick, toko:transfer_host, toko:nudge) is
 * answered by the shared kit (lib/tableSockets). A room is one socket.io room, and everybody in it — the players and
 * the watchers — is sent the same news: once a round has begun there is nothing here that one may see and another not.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerTokoHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleTokoDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=toko.d.ts.map