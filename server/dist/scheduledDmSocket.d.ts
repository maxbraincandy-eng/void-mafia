/** «⏰ დაგეგმვა» over sockets, and the clock that sends what is due (rules in services/scheduledDmService.ts). */
import { type Delivered, type Failed, type VoiceRules } from './services/scheduledDmService.js';
type Sock = {
    on: (event: any, fn: (...a: any[]) => void) => void;
    data: any;
};
export interface ScheduledDmDeps {
    ok: (data: unknown) => unknown;
    err: (message: string) => unknown;
    voiceRules: (senderId: string) => Promise<VoiceRules>;
    /** every connection of this account */
    emitTo: (userId: string, event: string, payload: unknown) => boolean;
    push: (userId: string, payload: {
        title: string;
        body: string;
    }) => Promise<unknown>;
    senderCard: (userId: string) => Promise<{
        username: string;
        avatar: string;
    } | null>;
}
export declare function registerScheduledDmHandlers(socket: Sock, deps: ScheduledDmDeps): void;
/** A delivered message reaches people as any other does: the open chat, the badge and popup, or a push. */
export declare function announcer(deps: ScheduledDmDeps): {
    sent: (d: Delivered) => Promise<void>;
    failed: (f: Failed) => void;
};
/** At start (what fell due while the server was down) and every few seconds after. */
export declare function startScheduledDms(deps: ScheduledDmDeps, everyMs?: number): () => void;
export {};
//# sourceMappingURL=scheduledDmSocket.d.ts.map