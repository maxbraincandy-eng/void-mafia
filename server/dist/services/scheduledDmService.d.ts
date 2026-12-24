import type { DirectMessage } from './dmService.js';
export declare const SCHEDULE_LIMITS: {
    /** waiting messages per sender (a greeting to 20 friends is 20 of them) */
    readonly pending: 60;
    readonly recipients: 20;
    readonly minAheadMs: 30000;
    readonly maxAheadMs: number;
    readonly textMax: 500;
    /** how long a failed one stays in the sender's list */
    readonly failedShownMs: number;
    /** one tick's work */
    readonly batch: 500;
};
/** 1 January, 00:00 in Tbilisi: a message set for that minute arrives as a New Year greeting. */
export declare const NEWYEAR_SEND_AT: number;
export declare const scheduledKind: (sendAt: number) => "newyear" | "later";
/** Why this account may not write now, or null. Asked when scheduling and again when sending. */
export declare function mayNotWrite(userId: string): Promise<string | null>;
export interface SchedulePerson {
    id: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
}
/** Who a greeting can go to together: friends and the people this account follows. */
export declare function schedulePeople(userId: string): Promise<SchedulePerson[]>;
export interface ScheduleInput {
    to?: unknown;
    /** the chat the sheet was opened in: allowed even if not followed */
    chatWith?: unknown;
    type?: unknown;
    text?: unknown;
    audioData?: unknown;
    duration?: unknown;
    fx?: unknown;
    sendAt?: unknown;
}
export interface VoiceRules {
    maxChars: number;
    maxSeconds: number;
    fx: (claimed: string) => string | null;
}
export declare function createScheduled(senderId: string, d: ScheduleInput, voice: VoiceRules, now?: number): Promise<{
    count: number;
    sendAt: number;
    names: string[];
}>;
export interface ScheduledItem {
    id: string;
    receiverId: string;
    receiverName: string;
    receiverAvatar: string;
    receiverAvatarUrl: string | null;
    type: 'text' | 'voice';
    /** empty for a voice message */
    text: string;
    duration: number;
    sendAt: number;
    status: 'pending' | 'failed';
    reason: string;
}
/** The sender's own waiting messages (and the ones that could not be sent lately). Nobody else is ever given these. */
export declare function listScheduled(senderId: string, now?: number): Promise<ScheduledItem[]>;
/** New words and/or a new time, only while it still waits. */
export declare function updateScheduled(senderId: string, id: unknown, d: {
    text?: unknown;
    sendAt?: unknown;
}, now?: number): Promise<void>;
export declare function cancelScheduled(senderId: string, id: unknown): Promise<void>;
export interface Delivered {
    scheduledId: string;
    senderId: string;
    receiverId: string;
    conversationId: string;
    message: DirectMessage;
}
export interface Failed {
    scheduledId: string;
    senderId: string;
    receiverId: string;
    reason: string;
}
/** Everything that is due, oldest first. One message that will not go does not hold the others back. */
export declare function deliverDue(announce: {
    sent: (d: Delivered) => Promise<void> | void;
    failed: (f: Failed) => Promise<void> | void;
}, now?: number): Promise<number>;
//# sourceMappingURL=scheduledDmService.d.ts.map