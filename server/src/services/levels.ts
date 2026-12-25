/**
 * The level curve and what a level is worth in coins. Pure, so that db.ts (the start-up baseline) and the XP writer
 * (xpCore.ts) read the same numbers. The client keeps a copy of the curve in lib/level.ts and of the two reward
 * numbers in lib/levelReward.ts (levels.test.ts holds them together).
 */
export const MAX_LEVEL = 100;

/** Who XP is written for: anybody with an id, guests included, as it was before level coins. */
export const earnsXp = (userId: string): boolean => !!userId;
/** Level coins are real money in this economy, and a guest account costs nothing to make: guests are not paid. */
export const earnsLevelCoins = (userId: string): boolean => !!userId && !userId.startsWith('guest_');

// Levels 1–10: original (preserved — no XP reset for existing users)
// Levels 11–100: formula threshold(n) = 5400 + 1200k + 45k² where k = n - 10
export const LEVEL_THRESHOLDS: readonly number[] = [
  // 1–10
  0, 100, 250, 500, 900, 1400, 2100, 3000, 4100, 5400,
  // 11–20
  6645, 7980, 9405, 10920, 12525, 14220, 16005, 17880, 19845, 21900,
  // 21–30
  24045, 26280, 28605, 31020, 33525, 36120, 38805, 41580, 44445, 47400,
  // 31–40
  50445, 53580, 56805, 60120, 63525, 67020, 70605, 74280, 78045, 81900,
  // 41–50
  85845, 89880, 94005, 98220, 102525, 106920, 111405, 115980, 120645, 125400,
  // 51–60
  130245, 135180, 140205, 145320, 150525, 155820, 161205, 166680, 172245, 177900,
  // 61–70
  183645, 189480, 195405, 201420, 207525, 213720, 220005, 226380, 232845, 239400,
  // 71–80
  246045, 252780, 259605, 266520, 273525, 280620, 287805, 295080, 302445, 309900,
  // 81–90
  317445, 325080, 332805, 340620, 348525, 356520, 364605, 372780, 381045, 389400,
  // 91–100
  397845, 406380, 415005, 423720, 432525, 441420, 450405, 459480, 468645, 477900,
];

export function getLevel(xp: number): number {
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_THRESHOLDS[i]!) return Math.min(i + 1, MAX_LEVEL);
  }
  return 1;
}

/** Every new level from this one up pays coins; the ones below pay nothing. */
export const FIRST_REWARD_LEVEL = 8;
export const LEVEL_REWARD_COINS = 100;
/** The most one account can ever earn from levels. */
export const MAX_LEVEL_COINS = (MAX_LEVEL - FIRST_REWARD_LEVEL + 1) * LEVEL_REWARD_COINS;

/**
 * The levels to pay when somebody goes to `newLevel`, having been paid (or marked as already reached) up to
 * `recorded`. Never a level below FIRST_REWARD_LEVEL, never one twice.
 */
export function rewardLevels(recorded: number, newLevel: number): number[] {
  const out: number[] = [];
  for (let l = Math.max(recorded, FIRST_REWARD_LEVEL - 1) + 1; l <= Math.min(newLevel, MAX_LEVEL); l++) out.push(l);
  return out;
}

/** The ledger's words for one level's coins (the client translates them: coinText.ts). */
export const levelRewardDescription = (level: number): string => `ლეველი ${level} — ჯილდო`;
