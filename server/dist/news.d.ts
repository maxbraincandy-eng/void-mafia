/** The official account's socket events: who may label a post, the strip at the top of the feed, the subscription. */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function registerNewsHandlers(_io: AppServer, socket: AppSocket): void;
export {};
//# sourceMappingURL=news.d.ts.map