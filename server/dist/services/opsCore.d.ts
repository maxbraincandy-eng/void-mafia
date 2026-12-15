export type Audience = 'all' | 'tables' | 'mafia' | 'community';
export declare const AUDIENCES: readonly Audience[];
export type Severity = 'info' | 'warn' | 'danger';
export declare const SEVERITIES: readonly Severity[];
export declare const BROADCAST_MAX = 200;
export declare const BROADCAST_GAP_MS = 10000;
export interface SockLite {
    id: string;
    profileId: string | null;
    roomId: string | null;
    rooms: Iterable<string>;
}
export declare function inGameTable(rooms: Iterable<string>): boolean;
/** Sockets (signed-in only) that belong to the audience. tables = in a table game; mafia = in a classic room; community = neither. */
export declare function audienceSocketIds(kind: Audience, socks: Iterable<SockLite>): string[];
export declare function cleanBroadcast(raw: unknown): string;
export declare function cleanAutoHide(raw: unknown): number;
export declare const BLOCK_WINDOW_MS = 60000;
export declare const MAX_UPDATE_MIN = 30;
export type UpdatePhase = 'idle' | 'countdown' | 'blocking' | 'updating';
export interface UpdateState {
    phase: UpdatePhase;
    endsAt: number | null;
    startedBy: string | null;
    serverNow: number;
}
export declare class UpdateGate {
    private now;
    private endsAt;
    private by;
    constructor(now?: () => number);
    start(minutes: number, by: string): void;
    cancel(): void;
    phase(): UpdatePhase;
    /** True when new tables/rooms/game starts must be refused (final 60 s and after). Running games are never touched. */
    blocking(): boolean;
    state(): UpdateState;
}
/** `<game>:create` / `<game>:start` of the table games and classic mafia. */
export declare function isGatedEvent(event: string): boolean;
export declare const UPDATE_BLOCK_MSG = "\u10D2\u10D0\u10DC\u10D0\u10EE\u10DA\u10D4\u10D1\u10D0 \u10D8\u10EC\u10E7\u10D4\u10D1\u10D0 \u2014 \u10EA\u10DD\u10E2\u10D0 \u10EE\u10D0\u10DC\u10E8\u10D8 \u10E1\u10EA\u10D0\u10D3\u10D4";
export type AdmEvent = 'broadcast' | 'update_start' | 'update_cancel' | 'account_search' | 'account_recovery' | 'account_signout_all';
export declare function mayDo(level: string | null | undefined, ev: AdmEvent): boolean;
export declare function maskEmail(email: string | null | undefined): string | null;
export type SignInMethod = 'email' | 'oauth' | 'guest' | 'unknown';
export declare function signInMethod(row: {
    id: string;
    email?: string | null;
    password_hash?: string | null;
}): SignInMethod;
export declare function signInHints(row: {
    id: string;
    email?: string | null;
    password_hash?: string | null;
    account_frozen?: unknown;
}, banned: boolean): string[];
export declare function accountCard(row: any, ex: {
    banned: boolean;
    muted: boolean;
    reports: number;
    notes: number;
}, viewerLevel: string): {
    id: any;
    username: any;
    publicId: any;
    method: SignInMethod;
    email: any;
    createdAt: number | null;
    lastSeenAt: number | null;
    gamesPlayed: number;
    level: number;
    modLevel: any;
    verifiedTier: any;
    frozen: boolean;
    banned: boolean;
    muted: boolean;
    reports: number;
    notes: number;
    hasRecovery: boolean;
    recoveryIssuedAt: number | null;
    hints: string[];
};
//# sourceMappingURL=opsCore.d.ts.map