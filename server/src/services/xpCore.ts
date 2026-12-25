/**
 * THE one place account XP is written, and therefore the one place level coins are paid.
 *
 * Every path that raises XP (legacyService.award / grantInTx, playerService.addXP, a finished party game) calls
 * `applyXp` inside its own transaction and `afterXp` once that has committed. xpCore.test.ts fails for any other
 * file that writes players.xp.
 *
 * LEVEL COINS
 * `players.level_reward_paid` is the highest level that is settled: paid, or reached before coins existed (db.ts
 * records that baseline at start-up). The player's row is locked, the coins, the ledger rows and the mark commit
 * with the XP or not at all, and each level's ledger row has its own fixed id — so a level pays once, however many
 * games end at the same moment and however often the server restarts.
 *
 * `pay: false` is for backfills and migrations: the XP is given, the levels it reaches are marked settled, and
 * nobody gets coins for them.
 */
import { LEVEL_REWARD_COINS, getLevel, levelRewardDescription, rewardLevels, earnsXp, earnsLevelCoins, FIRST_REWARD_LEVEL } from './levels.js';

export interface XpChange {
  userId: string;
  oldXP: number; newXP: number;
  oldLevel: number; newLevel: number;
  leveledUp: boolean;
  /** Coins paid by this write, the levels they are for, and the balance afterwards. */
  coins: number; rewarded: number[]; balance: number;
}

export async function applyXp(tx: any, userId: string, amount: number, opts: { pay?: boolean } = {}): Promise<XpChange | null> {
  if (!earnsXp(userId)) return null;
  const [p] = await tx`SELECT xp, level, level_reward_paid, coins, public_id FROM players WHERE id = ${userId} FOR UPDATE` as any[];
  if (!p) return null;
  const add = Math.round(Number(amount) || 0);
  const oldXP = Number(p.xp ?? 0);
  const oldLevel = Math.max(Number(p.level ?? 1), getLevel(oldXP));
  const newXP = Math.max(0, oldXP + add);
  const newLevel = add >= 0 ? Math.max(oldLevel, getLevel(newXP)) : getLevel(newXP);
  // No record yet (an account made after the start-up baseline): what they held before this write is the baseline.
  const recorded = p.level_reward_paid == null ? oldLevel : Number(p.level_reward_paid);
  const levels = rewardLevels(recorded, newLevel);
  const mark = Math.max(recorded, newLevel, FIRST_REWARD_LEVEL - 1);

  let balance = Number(p.coins ?? 0);
  const rewarded: number[] = [];
  if (opts.pay !== false && earnsLevelCoins(userId)) {
    for (const level of levels) {
      const claimed = await tx`
        INSERT INTO coin_transactions
          (id, player_id, public_id, type, amount, balance_before, balance_after,
           related_user_id, related_gift_id, description, granted_by, created_at)
        VALUES
          (${`lvl_${userId}_${level}`}, ${userId}, ${p.public_id ?? null}, 'grant', ${LEVEL_REWARD_COINS},
           ${balance}, ${balance + LEVEL_REWARD_COINS}, NULL, NULL, ${levelRewardDescription(level)}, NULL, ${Date.now()})
        ON CONFLICT (id) DO NOTHING
        RETURNING id
      ` as any[];
      if (claimed.length === 0) continue;
      balance += LEVEL_REWARD_COINS;
      rewarded.push(level);
    }
  }
  const coins = rewarded.length * LEVEL_REWARD_COINS;
  await tx`UPDATE players SET xp = ${newXP}, level = ${newLevel}, level_reward_paid = ${mark}, coins = coins + ${coins} WHERE id = ${userId}`;
  return { userId, oldXP, newXP, oldLevel, newLevel, leveledUp: newLevel > oldLevel, coins, rewarded, balance };
}

export interface LevelReward { level: number; coins: number; balance: number }
type Notifier = (userId: string, reward: LevelReward) => void;
let notifier: Notifier | null = null;
/** The socket layer says how to tell somebody (index.ts). */
export function setLevelRewardNotifier(n: Notifier | null): void { notifier = n; }

/** After the XP has committed: the level's cosmetics, and telling the player about their coins. Never throws. */
export async function afterXp(change: XpChange | null): Promise<void> {
  if (!change) return;
  if (change.coins > 0) {
    try { notifier?.(change.userId, { level: change.newLevel, coins: change.coins, balance: change.balance }); } catch { /* a popup is not worth a game */ }
  }
  if (change.leveledUp) {
    const { checkLevelCosmetics } = await import('./playerService.js');
    await checkLevelCosmetics(change.userId, change.newLevel).catch(() => {});
  }
}
