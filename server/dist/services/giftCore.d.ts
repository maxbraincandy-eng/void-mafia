/**
 * Gifts: the rules that need no database.
 *
 * A gift goes through three states for the person it was sent to:
 *   sent (a sealed box, in their inbox) -> opened (part of their collection) -> shown or hidden.
 * Only an opened gift is ever counted or displayed; a sealed one exists for the recipient alone.
 * Everything here is pure so the rules can be tested without a server.
 */
export declare const GIFT_MESSAGE_MAX = 80;
/** Gifts one sender may send per minute (a mass-gifting script costs coins, but also spams a person's inbox). */
export declare const GIFT_SEND_PER_MIN = 20;
/** The most sealed boxes one person can be holding; beyond it a sender is told to wait. */
export declare const GIFT_INBOX_CAP = 200;
/** A short free-text line that rides with a gift: control characters out, runs of spaces folded, 80 characters at most. */
export declare function sanitizeGiftMessage(raw: unknown): string;
/** A sliding-window limiter keyed by sender. `now` is injectable for tests. */
export declare function createGiftLimiter(max?: number, windowMs?: number): {
    /** Records an attempt and returns whether it is allowed. */
    take(key: string, now?: number): boolean;
    reset(): void;
};
export interface GiftSenderInfo {
    senderId: string | null;
    senderName: string;
    senderAvatar: string;
    senderAvatarUrl: string | null;
}
export declare const ANON_SENDER: GiftSenderInfo;
/**
 * Who may see the real sender of a gift. A named gift shows its sender to everyone; an anonymous one only to
 * the recipient and to staff (so an abusive message can always be traced).
 */
export declare function canSeeSender(row: {
    anonymous: boolean;
    toUser: string;
    fromUser: string;
}, viewerId: string | null, viewerIsAdmin: boolean): boolean;
/** The sender block to put on a gift for this viewer: the real one, or the mask. */
export declare function senderFor(row: {
    anonymous: boolean;
    toUser: string;
    fromUser: string;
    senderName: string;
    senderAvatar: string;
    senderAvatarUrl: string | null;
}, viewerId: string | null, viewerIsAdmin: boolean): GiftSenderInfo;
/**
 * Whether a gift appears on a player's public display for this viewer. Sealed gifts never do (not even for the
 * owner: they live in the inbox). The owner also sees the ones they hid, flagged; everyone else does not.
 */
export declare function isListedFor(row: {
    openedAt: number | null;
    hidden: boolean;
    toUser: string;
}, viewerId: string | null): boolean;
export type SendCheck = {
    ok: true;
} | {
    ok: false;
    error: string;
};
/** The checks on who is sending to whom, before any money moves. */
export declare function checkSendParties(senderId: string | null | undefined, recipientId: string | null | undefined): SendCheck;
export declare const GIFT_NOTE_ANON = "\u10D5\u10D8\u10E6\u10D0\u10EA\u10D0\u10DB \u10D2\u10D0\u10DB\u10DD\u10D2\u10D8\u10D2\u10D6\u10D0\u10D5\u10DC\u10D0 \u10E1\u10D0\u10E9\u10E3\u10E5\u10D0\u10E0\u10D8 \uD83C\uDF81";
/** The one line that announces a received gift. An anonymous gift does not name its sender. */
export declare function giftAnnouncement(senderName: string, anonymous: boolean): string;
/** The push notification for a gift: a fixed title (no sender, no gift) and the announcement as the body. */
export declare function giftPushPayload(senderName: string, anonymous: boolean): {
    title: string;
    body: string;
};
export interface ContactSignal {
    id: string;
    at: number;
    weight: number;
}
/** Half-life of a contact's relevance: someone played with yesterday outranks a friend added a year ago. */
export declare const SUGGEST_HALF_LIFE_MS: number;
/**
 * Rank people by how recently and how often the viewer dealt with them. Each signal (a shared game, a friendship,
 * a DM, a gift sent) is worth its weight, halved every two weeks; the sum decides. Bots, the viewer and
 * repeated ids are dropped. Ties go to the more recent contact.
 */
export declare function rankContacts(signals: ContactSignal[], viewerId: string, now: number, limit?: number): string[];
/** A gift's image must be an uploaded picture (data URL of png/jpeg/webp) or a link/path to one. */
export declare function isValidGiftImage(url: unknown): boolean;
//# sourceMappingURL=giftCore.d.ts.map