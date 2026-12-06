/**
 * ყინულის ბიძგი — socket handlers and the loop that plays the rounds.
 *
 * The rules, the rooms and the world are in services/iceService.ts (and the ice itself in iceCore.ts); this file only
 * hears a request, asks them, and tells the room. What every table has the same way (ice:spectate, ice:watch_list,
 * ice:kick, ice:transfer_host, ice:nudge) is answered by the shared kit (lib/tableSockets).
 *
 * A room is one socket.io room, and everybody in it — players and watchers — is sent the same pictures: thirty times a
 * second while a round is on, the place of every body, crate and rocket, and what happened since the last picture.
 * Nothing in a picture is private, so a watcher is simply a player who cannot steer.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerIceHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleIceDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=ice.d.ts.map