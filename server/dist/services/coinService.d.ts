export type TxType = 'grant' | 'deduct' | 'gift_sent' | 'gift_received' | 'daily_reward' | 'refund';
export interface CoinTransaction {
    id: string;
    playerId: string;
    publicId: number | null;
    type: TxType;
    amount: number;
    balanceBefore: number;
    balanceAfter: number;
    relatedUserId: string | null;
    relatedGiftId: string | null;
    description: string;
    grantedBy: string | null;
    createdAt: number;
}
export interface GiftCatalogItem {
    id: string;
    name: string;
    description: string;
    icon: string;
    imageUrl: string;
    rarity: 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
    stars: number;
    price: number;
    active: boolean;
    category: string;
    limitedEdition: boolean;
    seasonalTag: string | null;
    displayOrder: number;
    createdBy: string;
    createdAt: number;
    updatedAt: number;
}
export declare function getCoins(playerId: string): Promise<number>;
/** Whether today's coins are taken, how many they are, and when the next day starts (UTC, as the claim counts it). */
export declare function dailyRewardState(playerId: string, now?: number): Promise<{
    claimed: boolean;
    amount: number;
    resetsAt: number;
}>;
export declare function claimDailyReward(playerId: string): Promise<{
    coins: number;
    balance: number;
    alreadyClaimed: boolean;
    boosted?: boolean;
}>;
export declare function grantCoins(ownerId: string, targetId: string, amount: number, description: string): Promise<{
    newBalance: number;
}>;
export declare function deductCoins(ownerId: string, targetId: string, amount: number, description: string): Promise<{
    newBalance: number;
}>;
/**
 * A lord's seal in «არისტოკრატები და გლეხები»: one new coin for the peasant. `ref` (game + lord) is the ledger row's own id, so
 * however often it is asked for, it is written once.
 */
export declare function mintSealCoin(playerId: string, ref: string, description: string): Promise<{
    minted: boolean;
    balance: number;
}>;
export declare function purchaseCosmeticItem(playerId: string, itemId: string): Promise<{
    newBalance: number;
    cosmetics: any;
}>;
export declare function refundGift(txId: string, ownerId: string): Promise<void>;
export declare function getTransactions(playerId: string, limit?: number): Promise<CoinTransaction[]>;
export declare function getAllTransactions(limit?: number): Promise<CoinTransaction[]>;
export declare function getGiftCatalog(includeInactive?: boolean): Promise<(GiftCatalogItem & {
    isCurrentSeason: boolean;
})[]>;
export declare function createGift(createdBy: string, data: {
    name: string;
    description?: string;
    icon?: string;
    imageUrl?: string;
    rarity: string;
    stars: number;
    price: number;
    seasonalTag?: string | null;
    limitedEdition?: boolean;
}): Promise<GiftCatalogItem>;
export declare function updateGift(giftId: string, data: Partial<{
    name: string;
    description: string;
    icon: string;
    imageUrl: string;
    rarity: string;
    stars: number;
    price: number;
    active: boolean;
    seasonalTag: string | null;
    limitedEdition: boolean;
}>): Promise<GiftCatalogItem>;
/** Charge the sender. Throws — in Georgian — when they cannot afford it. */
export declare function spendOnLiveGift(senderId: string, hostId: string, gift: {
    id: string;
    name: string;
    price: number;
}, sessionId: string): Promise<{
    balance: number;
    sender: {
        name: string;
        avatar: string;
        avatarUrl: string | null;
    };
}>;
/**
 * Pay the host the evening's gifts.
 *
 * Called once per session — the caller holds the idempotency, through a
 * conditional UPDATE on `live_sessions.gifts_paid_at`, because that is where
 * the racing ends live and this function has no way to know it is the second
 * one. It does what it is told and records that it did.
 */
export declare function creditLiveGifts(hostId: string, coins: number, sessionId: string): Promise<number>;
export declare function checkProfileCompletionBonus(playerId: string): Promise<{
    awarded: boolean;
    newBalance?: number;
}>;
export declare function currentSeasonTag(): string | null;
export declare function creditPurchasedCoins(profileId: string, amount: number, description: string): Promise<{
    newBalance: number;
}>;
/**
 * Credit coins for a verified in-app purchase (Google Play / Apple / RevenueCat),
 * exactly once. The store_purchases UNIQUE(platform, transaction_id) row is
 * claimed first; if the row already exists (replayed token or re-delivered
 * webhook) this is a no-op that returns credited=false. Only on a fresh claim
 * are coins actually added to the balance.
 */
export declare function creditStorePurchase(args: {
    profileId: string;
    platform: string;
    transactionId: string;
    productId: string;
    coins: number;
    raw?: unknown;
}): Promise<{
    credited: boolean;
    newBalance: number | null;
}>;
//# sourceMappingURL=coinService.d.ts.map