/**
 * სენსეის კუჭები, ორნი — socket handlers.
 *
 * The rules of a room are in services/senseiCoopService.ts. This file hears a request, asks them, and
 * tells the room; and it carries what the two phones say to each other — where each of them is, and
 * what each has eaten, beaten, broken or reached — from one to the other. It reads none of it: it
 * cuts it down to numbers of a sane size, refuses it faster than a thumb could produce it, and hands
 * it on to the other seat and to nobody else.
 *
 * A room is one socket.io room, and its watchers are another (`sensei:<id>:w`): they are told the room's
 * news, and what each of the two players says — tagged with who said it, since a watcher has no "other
 * player" to assume — and what they say themselves goes nowhere. The level itself runs on the phones.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerSenseiCoopHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleSenseiCoopDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=senseiCoop.d.ts.map