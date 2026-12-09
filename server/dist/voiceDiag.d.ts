/**
 * Voice diagnostics: what really happens when phones try to talk to each other.
 *
 * Every phone in a voice room sends, now and then, a small report: what kind of network it is on, its phone and browser
 * (only the kind), and for each other phone in the room how the line stands — up or failed, whether sound really arrives
 * on it, whether it goes through our server instead, and what kind of address each end used (host, srflx, relay). The
 * server pairs the two ends' network kinds and keeps a row for each pair when its state changes. No names, no ids, no
 * addresses — only kinds — so it can be looked at freely: it answers "do phones on mobile data and phones on Wi-Fi
 * connect to each other, and where does it fail?"
 *
 * Read by an admin in the admin panel (socket `voice:diag`), or with a key (GET /livekit/diag?key=…, see the routes).
 */
import type { Server, Socket } from 'socket.io';
type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;
export interface PairReport {
    sid: string;
    state: string;
    direct: boolean;
    relayIn: boolean;
    lc: string | null;
    rc: string | null;
    theyHear: boolean | null;
}
export interface VoiceReport {
    room: string;
    /** "wifi", "cellular", "ethernet", "4g"…, or "unknown" (Safari does not tell). */
    net: string;
    os: string;
    browser: string;
    ctx: string;
    mic: boolean;
    relay: {
        sent: number;
        received: number;
        lost: number;
    };
    pairs: PairReport[];
}
export interface DiagSummary {
    hours: number;
    pairs: number;
    /** For each combination of the two ends' networks: how many lines, how many direct, how many through the server, how many failed. */
    byNet: Array<{
        nets: string;
        total: number;
        direct: number;
        viaServer: number;
        failed: number;
    }>;
    byOs: Array<{
        oses: string;
        total: number;
        direct: number;
        viaServer: number;
        failed: number;
    }>;
    byCandidates: Array<{
        cands: string;
        total: number;
        direct: number;
    }>;
    recentFailures: Array<{
        at: number;
        nets: string;
        oses: string;
        browsers: string;
        state: string;
        cands: string;
    }>;
    now: {
        phones: number;
        relaying: number;
        list: Array<{
            ageSec: number;
            room: string;
            net: string;
            os: string;
            browser: string;
            ctx: string;
            mic: boolean;
            relay: VoiceReport['relay'];
            pairs: Array<Omit<PairReport, 'sid'>>;
        }>;
    };
}
export declare function summary(hours?: number): Promise<DiagSummary>;
export declare function registerVoiceDiag(_io: AnyServer, socket: AnySocket): void;
export {};
//# sourceMappingURL=voiceDiag.d.ts.map