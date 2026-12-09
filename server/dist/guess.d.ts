/**
 * გამოიცანი მოთამაშე — socket handlers and the loop that moves the rooms on by the clock.
 *
 * The rules are in services/guessCore.ts, the room in services/guessService.ts, the board in services/guessStats.ts. This
 * file hears a request, asks them, and tells the room; the clock is looked at a few times a second, and a change is sent
 * to everybody in the room (each sees only what is theirs to see: the name, only the describer).
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerGuessHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleGuessDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=guess.d.ts.map