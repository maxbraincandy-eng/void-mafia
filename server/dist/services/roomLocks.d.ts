/**
 * What staff have switched off in one live room: the whole chat, the whole voice, slow mode, or one person's chat / microphone.
 * Kept in memory by table id (every table's chat events and voice room name carry it) and dropped when the table is gone (modRoom.ts).
 */
export interface RoomLock {
    chat: boolean;
    voice: boolean;
    /** Seconds between two lines of one person; 0 = off. */
    slow: number;
    mutedChat: Set<string>;
    mutedVoice: Set<string>;
    lastAt: Map<string, number>;
}
export declare const CHAT_FROZEN = "\u2744\uFE0F \u10E9\u10D0\u10E2\u10D8 \u10D2\u10D0\u10E7\u10D8\u10DC\u10E3\u10DA\u10D8\u10D0 \u10DB\u10DD\u10D3\u10D4\u10E0\u10D0\u10EA\u10D8\u10D8\u10E1 \u10DB\u10D8\u10D4\u10E0";
export declare const CHAT_MUTED = "\uD83D\uDD07 \u10D0\u10DB \u10DD\u10D7\u10D0\u10EE\u10E8\u10D8 \u10E9\u10D0\u10E2\u10D8 \u10D2\u10D0\u10D7\u10D8\u10E8\u10E3\u10DA\u10D8 \u10D2\u10D0\u10E5\u10D5\u10E1 \u10DB\u10DD\u10D3\u10D4\u10E0\u10D0\u10EA\u10D8\u10D8\u10E1 \u10DB\u10D8\u10D4\u10E0";
export declare const slowText: (left: number) => string;
export declare function lockFor(id: string): RoomLock;
export declare const peekLock: (id: string) => RoomLock | undefined;
export declare const lockedIds: () => string[];
export declare const dropLock: (id: string) => void;
export declare const isIdle: (l: RoomLock) => boolean;
/** Why this person may not write in this room now (null = they may). Counts the line for slow mode when it passes. */
export declare function chatRefusal(id: string, who: string, now?: number): string | null;
/** A voice room is named after its table: `<id>`, `<game>_<id>`, or `<id>::<team>`. */
export declare function voiceBlocked(voiceRoom: string, identity: string | null | undefined): boolean;
//# sourceMappingURL=roomLocks.d.ts.map