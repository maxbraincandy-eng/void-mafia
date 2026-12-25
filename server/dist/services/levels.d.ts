/**
 * The level curve and what a level is worth in coins. Pure, so that db.ts (the start-up baseline) and the XP writer
 * (xpCore.ts) read the same numbers. The client keeps a copy of the curve in lib/level.ts and of the two reward
 * numbers in lib/levelReward.ts (levels.test.ts holds them together).
 */
export declare const MAX_LEVEL = 100;
/** Who XP is written for: anybody with an id, guests included, as it was before level coins. */
export declare const earnsXp: (userId: string) => boolean;
/** Level coins are real money in this economy, and a guest account costs nothing to make: guests are not paid. */
export declare const earnsLevelCoins: (userId: string) => boolean;
export declare const LEVEL_THRESHOLDS: readonly number[];
export declare function getLevel(xp: number): number;
/** Every new level from this one up pays coins; the ones below pay nothing. */
export declare const FIRST_REWARD_LEVEL = 8;
export declare const LEVEL_REWARD_COINS = 100;
/** The most one account can ever earn from levels. */
export declare const MAX_LEVEL_COINS: number;
/**
 * The levels to pay when somebody goes to `newLevel`, having been paid (or marked as already reached) up to
 * `recorded`. Never a level below FIRST_REWARD_LEVEL, never one twice.
 */
export declare function rewardLevels(recorded: number, newLevel: number): number[];
/** The ledger's words for one level's coins (the client translates them: coinText.ts). */
export declare const levelRewardDescription: (level: number) => string;
//# sourceMappingURL=levels.d.ts.map