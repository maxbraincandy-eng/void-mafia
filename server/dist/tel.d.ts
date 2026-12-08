/**
 * გატეხილი ტელეფონი — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules, the rooms and the votes are in services/telService.ts; this file only hears a request, asks them, and tells
 * the room. What every table has the same way (tel:spectate, tel:watch_list, tel:kick, tel:transfer_host, tel:nudge) is
 * answered by the shared kit (lib/tableSockets).
 *
 * A room is one socket.io room. Everybody in it — players and watchers — is sent the same state (who is where, what is to
 * be drawn, how long is left) whenever it changes, and the drawings themselves in a message of their own when the vote
 * begins and when the names are shown: a drawing is a few thousand numbers, and a state is sent for every little thing.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerTelHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleTelDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=tel.d.ts.map