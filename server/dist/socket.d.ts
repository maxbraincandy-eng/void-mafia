import { Server } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare function setDbReady(v: boolean): void;
/** Reminders and the end of abandoned lectures (index.ts, once the database is ready). */
export declare function startEvents(io: AppServer): () => void;
export declare function attachSocketHandlers(io: AppServer): void;
export {};
//# sourceMappingURL=socket.d.ts.map