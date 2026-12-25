/** Level coins, as the app says them. The server pays them (server/src/services/levels.ts); these two numbers match it. */
export const FIRST_REWARD_LEVEL = 8;
export const LEVEL_REWARD_COINS = 100;

/** The line under the level on your own profile: what the next one brings. Null when there is no next one. */
export function nextRewardText(level: number, max: boolean): string | null {
  if (max) return null;
  const next = level + 1;
  return next >= FIRST_REWARD_LEVEL
    ? `ლეველი ${next} — ჯილდო: +${LEVEL_REWARD_COINS} ქოინი`
    : `ლეველი ${FIRST_REWARD_LEVEL}-დან ყოველი ახალი ლეველი: +${LEVEL_REWARD_COINS} ქოინი`;
}

export const rewardTitle = (level: number): string => `ლეველი ${level}!`;
export const rewardCoinsText = (coins: number): string => `+${coins} ქოინი`;

export interface Reward { level: number; coins: number }
/** Two rewards waiting behind one game are shown as one: the higher level, all the coins. */
export const mergeReward = (waiting: Reward | null, next: Reward): Reward =>
  waiting ? { level: Math.max(waiting.level, next.level), coins: waiting.coins + next.coins } : { level: next.level, coins: next.coins };
