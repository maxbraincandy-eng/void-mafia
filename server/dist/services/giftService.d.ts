/**
 * Gifts (v3): market, sealed boxes, collection, public display.
 *
 * The life of a gift, all in `user_gifts`:
 *   send    coins leave the sender in one transaction and a row appears with opened_at = NULL (a sealed box)
 *   inbox   only the recipient sees sealed boxes; they are not on the profile and not in any count
 *   open    opened_at is set once (a second open changes nothing); from then on it is in the collection
 *   hide    the recipient can take an opened gift off their public display; it stays in their collection
 * The catalogue (what can be bought, and by admins what can be made) stays in coinService.
 */
export interface UserGiftDTO {
    id: string;
    giftId: string;
    giftName: string;
    giftIcon: string;
    giftImageUrl: string;
    giftRarity: string;
    giftStars: number;
    message: string;
    anonymous: boolean;
    createdAt: number;
    /** null while sealed. */
    openedAt: number | null;
    hidden: boolean;
    /** Shown in the header of the owner's profile (at most MAX_PINNED). */
    pinned: boolean;
    toUser: string;
    /** null when the viewer may not know (an anonymous gift seen by a stranger). */
    senderId: string | null;
    senderName: string;
    senderAvatar: string;
    senderAvatarUrl: string | null;
}
/** Test hook: forget every sender's recent sends. */
export declare function _resetGiftLimiter(): void;
export declare function getUnreadGiftCount(userId: string): Promise<number>;
export interface SendResult {
    newBalance: number;
    /** The catalogue gift that was bought (the sealed `gift` below deliberately does not say). */
    giftId: string;
    /** The gift as the recipient sees it (sealed, real sender). */
    gift: UserGiftDTO;
    /** Their unopened count after this gift. */
    recipientUnread: number;
    /** The row in the recipient's notification list, to push live. Null if it could not be written. */
    notification: import('../types/index.js').CommunityNotification | null;
}
/**
 * Buy a gift for someone. The money, the ledger row and the gift row are one transaction: a failure anywhere
 * leaves nothing half-done (no coins gone without a gift, no gift without coins).
 */
export declare function sendUserGift(p: {
    senderId: string | null | undefined;
    recipientId: string;
    giftId: string;
    message?: unknown;
    anonymous?: boolean;
    now?: number;
}): Promise<SendResult>;
/** The sealed boxes waiting for someone: theirs alone, newest first. */
export declare function getInbox(userId: string): Promise<UserGiftDTO[]>;
/**
 * Open one box. Idempotent: the first call sets opened_at, any later one returns the same gift with
 * `firstOpen: false` and leaves the time alone. Opening someone else's gift is "not found".
 */
export declare function openGift(userId: string, giftRowId: string, now?: number): Promise<{
    gift: UserGiftDTO;
    firstOpen: boolean;
    unread: number;
}>;
/** Open every sealed box at once (oldest first, the order a ceremony plays them in). */
export declare function openAllGifts(userId: string, now?: number): Promise<{
    gifts: UserGiftDTO[];
    unread: number;
}>;
/** Everything someone has opened — shown and hidden — newest first. Their own view. */
export declare function getCollection(userId: string): Promise<UserGiftDTO[]>;
/** Show or hide one opened gift on the public display. A sealed gift cannot be toggled (it is not displayed anyway). */
export declare function setGiftHidden(userId: string, giftRowId: string, hidden: boolean): Promise<UserGiftDTO>;
export declare const MAX_PINNED = 3;
/** Puts a gift in the header of your own profile, or takes it out. Your own, opened, shown, and at most three. */
export declare function setGiftPinned(userId: string, giftRowId: string, pinned: boolean, now?: number): Promise<UserGiftDTO>;
/** The favourites of a player, as `viewerId` may see them, in the order they were pinned. */
export declare function getPinnedGifts(targetId: string, viewerId: string | null): Promise<UserGiftDTO[]>;
/**
 * The gifts on a player's display, as `viewerId` may see them: opened only; hidden ones only for the player
 * themself (flagged `hidden`); an anonymous gift's sender masked for everyone but the recipient and staff.
 */
export declare function getGiftsOf(targetId: string, viewerId: string | null, viewerIsAdmin?: boolean): Promise<{
    gifts: UserGiftDTO[];
    total: number;
}>;
/** Top gift senders (by coins; anonymous gifts do not count toward a name) and receivers (by opened gifts). */
export declare function giftLeaderboard(): Promise<{
    topGifters: any[];
    topRecipients: any[];
}>;
/** Test hook. */
export declare function _resetSuggestionCache(): void;
export interface GiftSuggestion {
    id: string;
    username: string;
    avatar: string;
    avatarUrl: string | null;
}
/**
 * The people the viewer has dealt with, best first (top 30, cached for a minute): friends, DM contacts, people
 * from their recent games, people they already sent gifts to. Blocked pairs (either way) and bots never appear.
 */
export declare function getGiftSuggestions(userId: string, now?: number): Promise<GiftSuggestion[]>;
//# sourceMappingURL=giftService.d.ts.map