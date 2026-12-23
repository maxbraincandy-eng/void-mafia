/**
 * «არისტოკრატები და გლეხები» — socket handlers and the loop that moves the rooms on by the clock. The rules and the room are in
 * services/agService.ts; every viewer gets their OWN state (`ag:state`), so traits, sacks, secret tasks and votes are never broadcast.
 */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData } from './types/index.js';
import { mintSealCoin } from './services/coinService.js';
type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
export declare const SEAL_DESCRIPTION = "\u10D0\u10E0\u10D8\u10E1\u10E2\u10DD\u10D9\u10E0\u10D0\u10E2\u10D8\u10E1 \u10D1\u10D4\u10ED\u10D4\u10D3\u10D8 \u2014 \u10EF\u10D8\u10DA\u10D3\u10DD \u10D2\u10DA\u10D4\u10EE\u10E1";
export declare function _setMint(fn: typeof mintSealCoin | null): void;
export declare function registerAgHandlers(io: AppServer, socket: AppSocket): void;
export declare function handleAgDisconnect(io: AppServer, socketId: string): void;
export {};
//# sourceMappingURL=ag.d.ts.map