export interface XpChange {
    userId: string;
    oldXP: number;
    newXP: number;
    oldLevel: number;
    newLevel: number;
    leveledUp: boolean;
    /** Coins paid by this write, the levels they are for, and the balance afterwards. */
    coins: number;
    rewarded: number[];
    balance: number;
}
export declare function applyXp(tx: any, userId: string, amount: number, opts?: {
    pay?: boolean;
}): Promise<XpChange | null>;
export interface LevelReward {
    level: number;
    coins: number;
    balance: number;
}
type Notifier = (userId: string, reward: LevelReward) => void;
/** The socket layer says how to tell somebody (index.ts). */
export declare function setLevelRewardNotifier(n: Notifier | null): void;
/** After the XP has committed: the level's cosmetics, and telling the player about their coins. Never throws. */
export declare function afterXp(change: XpChange | null): Promise<void>;
export {};
//# sourceMappingURL=xpCore.d.ts.map