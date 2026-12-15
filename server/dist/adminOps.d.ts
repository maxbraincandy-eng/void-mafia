/**
 * Admin tools over sockets: targeted broadcast, "update is coming" countdown, account lookup & recovery.
 * Rules and derivations live in services/opsCore.ts (unit-tested); permissions are checked HERE, per event.
 */
import type { Server, Socket } from 'socket.io';
import { UpdateGate } from './services/opsCore.js';
export declare const updateGate: UpdateGate;
export declare function pushUpdateState(io: Server<any, any, any, any>): void;
export declare function registerAdminOps(io: Server<any, any, any, any>, socket: Socket<any, any, any, any>): void;
//# sourceMappingURL=adminOps.d.ts.map