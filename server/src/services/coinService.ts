import { isDefaultAvatar } from './defaultAvatar.js';
import { sql } from '../db.js';
import { generateId } from '../utils/helpers.js';
import { isValidGiftImage } from './giftCore.js';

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

const DAILY_REWARD_COINS = 50;

export async function getCoins(playerId: string): Promise<number> {
  const [row] = await sql`SELECT coins FROM players WHERE id = ${playerId}` as any[];
  return Number(row?.coins ?? 0);
}

async function recordTransaction(
  playerId: string,
  type: TxType,
  amount: number,
  description: string,
  opts: { grantedBy?: string; relatedUserId?: string; relatedGiftId?: string } = {},
): Promise<{ id: string; balanceBefore: number; balanceAfter: number }> {
  return sql.begin(async tx => {
    const [row] = await tx`
      UPDATE players
      SET coins = coins + ${amount}
      WHERE id = ${playerId} AND coins + ${amount} >= 0
      RETURNING coins AS balance_after, coins - ${amount} AS balance_before, public_id
    ` as any[];
    if (!row) throw new Error('Player not found or insufficient coin balance.');
    const balanceBefore = Number(row.balance_before);
    const balanceAfter = Number(row.balance_after);
    const playerPublicId = row.public_id != null ? Number(row.public_id) : null;
    const id = generateId();
    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${id}, ${playerId}, ${playerPublicId}, ${type}, ${amount}, ${balanceBefore}, ${balanceAfter},
         ${opts.relatedUserId ?? null}, ${opts.relatedGiftId ?? null},
         ${description}, ${opts.grantedBy ?? null}, ${Date.now()})
    `;
    return { id, balanceBefore, balanceAfter };
  });
}

/** Whether today's coins are taken, how many they are, and when the next day starts (UTC, as the claim counts it). */
export async function dailyRewardState(playerId: string, now = Date.now()): Promise<{ claimed: boolean; amount: number; resetsAt: number }> {
  const d = new Date(now);
  const [row] = await sql`SELECT 1 FROM daily_coin_claims WHERE player_id = ${playerId} AND date_key = ${d.toISOString().slice(0, 10)}`;
  const { applyCoinMagnet } = await import('./perkService.js');
  const { amount } = await applyCoinMagnet(playerId, DAILY_REWARD_COINS);
  return { claimed: !!row, amount, resetsAt: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1) };
}

export async function claimDailyReward(playerId: string): Promise<{ coins: number; balance: number; alreadyClaimed: boolean; boosted?: boolean }> {
  const dateKey = new Date().toISOString().slice(0, 10);
  // Resolve the perk first; the claim, credit, and ledger then commit together.
  const { applyCoinMagnet } = await import('./perkService.js');
  const { amount, boosted } = await applyCoinMagnet(playerId, DAILY_REWARD_COINS);
  const now = Date.now();

  return sql.begin(async tx => {
    const claimed = await tx`
      INSERT INTO daily_coin_claims (player_id, date_key, coins_awarded, claimed_at)
      VALUES (${playerId}, ${dateKey}, 0, ${now})
      ON CONFLICT (player_id, date_key) DO NOTHING
      RETURNING 1
    ` as any[];
    if (claimed.length === 0) {
      const [row] = await tx`SELECT coins FROM players WHERE id = ${playerId}` as any[];
      return { coins: 0, balance: Number(row?.coins ?? 0), alreadyClaimed: true };
    }

    const [balance] = await tx`
      UPDATE players SET coins = coins + ${amount}
      WHERE id = ${playerId}
      RETURNING coins AS balance_after, coins - ${amount} AS balance_before, public_id
    ` as any[];
    if (!balance) throw new Error('Player record not found.');
    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${generateId()}, ${playerId}, ${balance.public_id ?? null}, 'daily_reward', ${amount},
         ${Number(balance.balance_before)}, ${Number(balance.balance_after)}, NULL, NULL,
         ${boosted ? 'Daily reward (+25% magnet)' : 'Daily reward'}, NULL, ${now})
    `;
    await tx`
      UPDATE daily_coin_claims SET coins_awarded = ${amount}
      WHERE player_id = ${playerId} AND date_key = ${dateKey}
    `;
    return { coins: amount, balance: Number(balance.balance_after), alreadyClaimed: false, boosted };
  });
}

export async function grantCoins(
  ownerId: string,
  targetId: string,
  amount: number,
  description: string,
): Promise<{ newBalance: number }> {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Amount must be a positive integer.');
  if (amount > 100_000) throw new Error('Amount too large (max 100,000).');
  const { balanceAfter } = await recordTransaction(
    targetId, 'grant', amount, description || 'Owner grant', { grantedBy: ownerId },
  );
  return { newBalance: balanceAfter };
}

export async function deductCoins(
  ownerId: string,
  targetId: string,
  amount: number,
  description: string,
): Promise<{ newBalance: number }> {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Amount must be a positive integer.');
  if (amount > 100_000) throw new Error('Amount too large (max 100,000).');
  const { balanceAfter } = await recordTransaction(
    targetId, 'deduct', -amount, description || 'Owner deduction', { grantedBy: ownerId },
  );
  return { newBalance: balanceAfter };
}

/**
 * A lord's seal in «არისტოკრატები და გლეხები»: one new coin for the peasant. `ref` (game + lord) is the ledger row's own id, so
 * however often it is asked for, it is written once.
 */
export async function mintSealCoin(playerId: string, ref: string, description: string): Promise<{ minted: boolean; balance: number }> {
  return sql.begin(async tx => {
    const [player] = await tx`SELECT coins, public_id FROM players WHERE id = ${playerId} FOR UPDATE` as any[];
    if (!player) throw new Error('Player not found.');
    const before = Number(player.coins ?? 0);
    const claimed = await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${`ag_seal_${ref}`}, ${playerId}, ${player.public_id ?? null}, 'grant', 1, ${before}, ${before + 1},
         NULL, NULL, ${description}, NULL, ${Date.now()})
      ON CONFLICT (id) DO NOTHING
      RETURNING id
    ` as any[];
    if (claimed.length === 0) return { minted: false, balance: before };
    await tx`UPDATE players SET coins = coins + 1 WHERE id = ${playerId}`;
    return { minted: true, balance: before + 1 };
  });
}

// ── Cosmetic Item Purchases ──────────────────────────────────────────

// Background items and their prices (keep in sync with client/src/constants/cosmetics.ts)
const PURCHASABLE_COSMETICS: Record<string, { name: string; price: number }> = {
  bg_neon_city: { name: 'Neon City', price: 500 },
  bg_blood:     { name: 'Blood Moon', price: 500 },
  bg_ocean:     { name: 'Deep Ocean', price: 500 },
  bg_matrix:    { name: 'Matrix', price: 1000 },
  bg_aurora:    { name: 'Aurora', price: 1000 },
  bg_gold:      { name: 'Gold Rush', price: 2000 },
  bg_crimson:   { name: 'Crimson King', price: 2000 },
  // Virtual Space avatar cosmetics (hats / pets / forms)
  sp_hat_party:  { name: 'Party Hat', price: 500 },
  sp_hat_crown:  { name: 'Crown', price: 800 },
  sp_hat_halo:   { name: 'Halo', price: 800 },
  sp_pet_fish2:  { name: 'Tropical Fish', price: 400 },
  sp_pet_chick:  { name: 'Chick', price: 400 },
  sp_pet_bot:    { name: 'Bot Companion', price: 600 },
  sp_pet_star:   { name: 'Star Companion', price: 600 },
  sp_form_car:   { name: 'Sedan Avatar', price: 1500 },
  // Name colors (display-name colors, applied app-wide; keep in sync with NAME_COLORS)
  nc_pink:       { name: 'Neon Pink', price: 800 },
  nc_gold:       { name: 'Gold', price: 200 },
  nc_white:      { name: 'Pure White', price: 2500 },
  nc_void_black: { name: 'Void Black', price: 20000 },
  // Virtual Space visual themes (keep in sync with client SPACE_THEME_DEFS)
  sp_theme_neon:   { name: 'Neon Theme', price: 600 },
  sp_theme_cyber:  { name: 'Cyber Theme', price: 800 },
  sp_theme_sunset: { name: 'Sunset Theme', price: 800 },
  sp_theme_mono:   { name: 'Mono Theme', price: 600 },
  sp_theme_blood:  { name: 'Blood Moon Theme', price: 1200 },
  sp_theme_gold:   { name: 'Golden Throne Theme', price: 2000 },
};

export async function purchaseCosmeticItem(
  playerId: string,
  itemId: string,
): Promise<{ newBalance: number; cosmetics: any }> {
  const item = PURCHASABLE_COSMETICS[itemId];
  if (!item) throw new Error('Item not available for purchase.');
  return sql.begin(async tx => {
    const [row] = await tx`SELECT coins, cosmetics FROM players WHERE id = ${playerId} FOR UPDATE` as any[];
    if (!row) throw new Error('Player not found.');
    let cosmetics: any;
    try { cosmetics = JSON.parse(row.cosmetics ?? '{}'); } catch { cosmetics = {}; }
    if (!Array.isArray(cosmetics.unlockedItems)) cosmetics.unlockedItems = [];
    if (cosmetics.unlockedItems.includes(itemId)) throw new Error('Item already owned.');
    const balanceBefore = Number(row.coins ?? 0);
    if (balanceBefore < item.price) throw new Error(`Not enough coins. Need ${item.price}, have ${balanceBefore}.`);
    const balanceAfter = balanceBefore - item.price;
    cosmetics.unlockedItems.push(itemId);
    await tx`UPDATE players SET coins = ${balanceAfter}, cosmetics = ${JSON.stringify(cosmetics)} WHERE id = ${playerId}`;
    const id = generateId();
    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      SELECT ${id}, id, public_id, 'deduct', ${-item.price}, ${balanceBefore}, ${balanceAfter},
             NULL, ${itemId}, ${`Purchased cosmetic: ${item.name}`}, NULL, ${Date.now()}
      FROM players WHERE id = ${playerId}
    `;
    return { newBalance: balanceAfter, cosmetics };
  });
}

export async function refundGift(txId: string, ownerId: string): Promise<void> {
  await sql.begin(async tx => {
    const now = Date.now();
    const [original] = await tx`
      UPDATE coin_transactions
      SET refunded_at = ${now}
      WHERE id = ${txId} AND type = 'gift_sent' AND refunded_at IS NULL
      RETURNING player_id, amount
    ` as any[];
    if (!original) throw new Error('Gift transaction not found or already refunded.');
    // The refunded gift goes back with the coins — sealed or opened, it leaves the recipient's inbox and display.
    await tx`DELETE FROM user_gifts WHERE transaction_id = ${txId}`;
    const amount = Math.abs(Number(original.amount));
    const [balance] = await tx`
      UPDATE players SET coins = coins + ${amount}
      WHERE id = ${original.player_id}
      RETURNING coins AS balance_after, coins - ${amount} AS balance_before, public_id
    ` as any[];
    if (!balance) throw new Error('Player record not found.');
    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${generateId()}, ${original.player_id}, ${balance.public_id ?? null}, 'refund', ${amount},
         ${Number(balance.balance_before)}, ${Number(balance.balance_after)}, NULL, ${txId},
         ${`Refund for tx ${txId}`}, ${ownerId}, ${now})
    `;
  });
}
export async function getTransactions(playerId: string, limit = 50): Promise<CoinTransaction[]> {
  const rows = await sql`
    SELECT * FROM coin_transactions WHERE player_id = ${playerId}
    ORDER BY created_at DESC LIMIT ${limit}
  ` as any[];
  return rows.map(rowToTx);
}

export async function getAllTransactions(limit = 200): Promise<CoinTransaction[]> {
  const rows = await sql`
    SELECT * FROM coin_transactions ORDER BY created_at DESC LIMIT ${limit}
  ` as any[];
  return rows.map(rowToTx);
}

function rowToTx(r: any): CoinTransaction {
  return {
    id: r.id,
    playerId: r.player_id,
    publicId: r.public_id != null ? Number(r.public_id) : null,
    type: r.type as TxType,
    amount: Number(r.amount),
    balanceBefore: Number(r.balance_before ?? 0),
    balanceAfter: Number(r.balance_after),
    relatedUserId: r.related_user_id ?? null,
    relatedGiftId: r.related_gift_id ?? null,
    description: r.description ?? '',
    grantedBy: r.granted_by ?? null,
    createdAt: Number(r.created_at),
  };
}

// ── Gift Catalog ───────────────────────────────────────────────────────────

export async function getGiftCatalog(includeInactive = false): Promise<(GiftCatalogItem & { isCurrentSeason: boolean })[]> {
  const rows = includeInactive
    ? await sql`SELECT * FROM gift_catalog ORDER BY stars ASC, price ASC` as any[]
    : await sql`SELECT * FROM gift_catalog WHERE active = 1 ORDER BY stars ASC, price ASC` as any[];
  const season = currentSeasonTag();
  return rows.map((r: any) => ({
    ...rowToGift(r),
    isCurrentSeason: r.seasonal_tag !== null && r.seasonal_tag === season,
  }));
}

export async function createGift(
  createdBy: string,
  data: { name: string; description?: string; icon?: string; imageUrl?: string; rarity: string; stars: number; price: number; seasonalTag?: string | null; limitedEdition?: boolean },
): Promise<GiftCatalogItem> {
  if (!data.name?.trim()) throw new Error('Gift name required.');
  // The owner makes image gifts only: a new gift without a picture is refused (old emoji-only ones still display).
  if (!isValidGiftImage(data.imageUrl)) throw new Error('საჩუქრის სურათი აუცილებელია (PNG, JPG ან WebP).');
  if (!Number.isInteger(data.price) || data.price < 0) throw new Error('Price must be a non-negative integer.');
  if (data.stars < 1 || data.stars > 5) throw new Error('Stars must be between 1 and 5.');
  const validRarities = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
  if (!validRarities.includes(data.rarity)) throw new Error('Invalid rarity.');

  const id = 'gift_' + generateId().replace(/-/g, '').slice(0, 10);
  const now = Date.now();
  const seasonalTag = data.seasonalTag ?? null;
  const limitedEdition = data.limitedEdition ? 1 : 0;
  await sql`
    INSERT INTO gift_catalog (id, name, description, icon, image_url, rarity, stars, price, active, seasonal_tag, limited_edition, created_by, created_at, updated_at)
    VALUES (${id}, ${data.name.trim()}, ${data.description ?? ''}, ${data.icon || '🎁'},
            ${data.imageUrl ?? ''}, ${data.rarity}, ${data.stars}, ${data.price}, 1,
            ${seasonalTag}, ${limitedEdition}, ${createdBy}, ${now}, ${now})
  `;
  const [row] = await sql`SELECT * FROM gift_catalog WHERE id = ${id}` as any[];
  return rowToGift(row);
}

export async function updateGift(
  giftId: string,
  data: Partial<{ name: string; description: string; icon: string; imageUrl: string; rarity: string; stars: number; price: number; active: boolean; seasonalTag: string | null; limitedEdition: boolean }>,
): Promise<GiftCatalogItem> {
  const [ex] = await sql`SELECT * FROM gift_catalog WHERE id = ${giftId}` as any[];
  if (!ex) throw new Error('Gift not found.');
  // A picture may be replaced but not taken away (a legacy emoji-only gift may stay as it is).
  if (data.imageUrl !== undefined && ex.image_url && !isValidGiftImage(data.imageUrl)) throw new Error('საჩუქრის სურათი აუცილებელია (PNG, JPG ან WebP).');
  if (data.imageUrl !== undefined && !ex.image_url && data.imageUrl && !isValidGiftImage(data.imageUrl)) throw new Error('სურათი უნდა იყოს PNG, JPG ან WebP.');

  const name          = data.name           !== undefined ? data.name.trim()              : ex.name;
  const description   = data.description    !== undefined ? data.description              : ex.description;
  const icon          = data.icon           !== undefined ? data.icon                     : ex.icon;
  const imageUrl      = data.imageUrl       !== undefined ? data.imageUrl                 : ex.image_url;
  const rarity        = data.rarity         !== undefined ? data.rarity                  : ex.rarity;
  const stars         = data.stars          !== undefined ? data.stars                   : Number(ex.stars);
  const price         = data.price          !== undefined ? data.price                   : Number(ex.price);
  const active        = data.active         !== undefined ? (data.active ? 1 : 0)        : Number(ex.active);
  const seasonalTag   = data.seasonalTag    !== undefined ? (data.seasonalTag ?? null)   : (ex.seasonal_tag ?? null);
  const limitedEdition = data.limitedEdition !== undefined ? (data.limitedEdition ? 1 : 0) : Number(ex.limited_edition ?? 0);

  await sql`
    UPDATE gift_catalog
    SET name = ${name}, description = ${description}, icon = ${icon}, image_url = ${imageUrl},
        rarity = ${rarity}, stars = ${stars}, price = ${price}, active = ${active},
        seasonal_tag = ${seasonalTag}, limited_edition = ${limitedEdition}, updated_at = ${Date.now()}
    WHERE id = ${giftId}
  `;
  const [row] = await sql`SELECT * FROM gift_catalog WHERE id = ${giftId}` as any[];
  return rowToGift(row);
}

function rowToGift(r: any): GiftCatalogItem {
  return {
    id: r.id,
    name: r.name,
    description: r.description ?? '',
    icon: r.icon ?? '🎁',
    imageUrl: r.image_url ?? '',
    rarity: r.rarity as GiftCatalogItem['rarity'],
    stars: Number(r.stars),
    price: Number(r.price),
    active: Number(r.active) === 1,
    category: r.category ?? 'symbols',
    limitedEdition: Number(r.limited_edition ?? 0) === 1,
    seasonalTag: r.seasonal_tag ?? null,
    displayOrder: Number(r.display_order ?? 0),
    createdBy: r.created_by ?? 'system',
    createdAt: Number(r.created_at),
    updatedAt: Number(r.updated_at),
  };
}

// ── Live gifts ────────────────────────────────────────────────────────
/*
 * The money side of a gift sent mid-broadcast.
 *
 * Two halves that deliberately do not happen together: the sender pays the
 * instant they tap, and the host is paid when the stream ends. Deferring the
 * charge would let somebody send two hundred coins of gifts holding three;
 * paying the host per tap would be a write per tap and a balance that jitters
 * while they are trying to talk to a camera.
 *
 * Both write a `coin_transactions` row, so the ledger reconciles: every coin
 * that leaves a viewer is one that arrives at a host, and the two rows name
 * each other through `related_user_id`.
 */

/** Charge the sender. Throws — in Georgian — when they cannot afford it. */
export async function spendOnLiveGift(
  senderId: string,
  hostId: string,
  gift: { id: string; name: string; price: number },
  sessionId: string,
): Promise<{ balance: number; sender: { name: string; avatar: string; avatarUrl: string | null } }> {
  const [row] = await sql`
    SELECT coins, username, avatar, avatar_url FROM players WHERE id = ${senderId}
  ` as any[];
  if (!row) throw new Error('Sender not found.');

  const have = Number(row.coins ?? 0);
  if (have < gift.price) {
    throw new Error(`არ გყოფნის ქოინები — საჭიროა ${gift.price}, გაქვს ${have}`);
  }

  const { balanceAfter } = await recordTransaction(
    senderId, 'gift_sent', -gift.price,
    `ეთერის საჩუქარი: ${gift.name}`,
    { relatedUserId: hostId, relatedGiftId: `live:${sessionId}:${gift.id}` },
  );
  return {
    balance: balanceAfter,
    sender: { name: row.username ?? '', avatar: row.avatar ?? '', avatarUrl: row.avatar_url ?? null },
  };
}

/**
 * Pay the host the evening's gifts.
 *
 * Called once per session — the caller holds the idempotency, through a
 * conditional UPDATE on `live_sessions.gifts_paid_at`, because that is where
 * the racing ends live and this function has no way to know it is the second
 * one. It does what it is told and records that it did.
 */
export async function creditLiveGifts(
  hostId: string, coins: number, sessionId: string,
): Promise<number> {
  if (!Number.isInteger(coins) || coins <= 0) return getCoins(hostId);
  const { balanceAfter } = await recordTransaction(
    hostId, 'gift_received', coins,
    `ეთერის საჩუქრები (${coins} ქოინი)`,
    { relatedGiftId: `live:${sessionId}` },
  );
  return balanceAfter;
}

const PROFILE_COMPLETE_BONUS = 300;

export async function checkProfileCompletionBonus(playerId: string): Promise<{ awarded: boolean; newBalance?: number }> {
  const [player] = await sql`
    SELECT avatar_url, community_cover_url FROM players WHERE id = ${playerId}
  ` as any[];
  if (!player) return { awarded: false };
  // a Void portrait we gave is not the player's own picture
  if (!player.avatar_url || isDefaultAvatar(player.avatar_url) || !player.community_cover_url) return { awarded: false };

  const [already] = await sql`
    SELECT 1 FROM coin_transactions
    WHERE player_id = ${playerId} AND description = 'Profile completion bonus (avatar + banner)'
    LIMIT 1
  ` as any[];
  if (already) return { awarded: false };

  const { balanceAfter } = await recordTransaction(
    playerId, 'grant', PROFILE_COMPLETE_BONUS,
    'Profile completion bonus (avatar + banner)',
  );
  return { awarded: true, newBalance: balanceAfter };
}

export function currentSeasonTag(): string | null {
  const now = new Date();
  const month = now.getMonth() + 1; // 1-12
  const day = now.getDate();
  if (month === 12 || (month === 1 && day <= 7)) return 'christmas';
  if (month === 10 && day >= 25 || month === 11 && day <= 3) return 'halloween';
  if (month === 2 && day <= 14) return 'valentines';
  if (month === 3 && day >= 17 && day <= 20) return 'spring';
  if (month === 6 || month === 7) return 'summer';
  return null;
}

export async function creditPurchasedCoins(
  profileId: string,
  amount: number,
  description: string,
): Promise<{ newBalance: number }> {
  if (!Number.isInteger(amount) || amount <= 0) throw new Error('Amount must be a positive integer.');
  const { balanceAfter } = await recordTransaction(profileId, 'grant', amount, description);
  return { newBalance: balanceAfter };
}

/**
 * Credit coins for a verified in-app purchase (Google Play / Apple / RevenueCat),
 * exactly once. The store_purchases UNIQUE(platform, transaction_id) row is
 * claimed first; if the row already exists (replayed token or re-delivered
 * webhook) this is a no-op that returns credited=false. Only on a fresh claim
 * are coins actually added to the balance.
 */
export async function creditStorePurchase(args: {
  profileId: string;
  platform: string;
  transactionId: string;
  productId: string;
  coins: number;
  raw?: unknown;
}): Promise<{ credited: boolean; newBalance: number | null }> {
  const { profileId, platform, transactionId, productId, coins } = args;
  if (!profileId) throw new Error('profileId required.');
  if (!platform || !transactionId) throw new Error('platform and transactionId required.');
  if (!Number.isInteger(coins) || coins <= 0) throw new Error('coins must be a positive integer.');

  // Claim, balance update, and ledger row share one transaction. A retry after
  // a crash can therefore never leave a claimed purchase without its credit.
  return sql.begin(async tx => {
    const rows = await tx`
      INSERT INTO store_purchases
        (id, player_id, platform, transaction_id, product_id, coins, raw, created_at)
      VALUES
        (${generateId()}, ${profileId}, ${platform}, ${transactionId}, ${productId},
         ${coins}, ${args.raw != null ? JSON.stringify(args.raw) : null}, ${Date.now()})
      ON CONFLICT (platform, transaction_id) DO NOTHING
      RETURNING id
    ` as any[];
    if (rows.length === 0) return { credited: false, newBalance: null };

    const [balance] = await tx`
      UPDATE players SET coins = coins + ${coins}
      WHERE id = ${profileId}
      RETURNING coins AS balance_after, coins - ${coins} AS balance_before, public_id
    ` as any[];
    if (!balance) throw new Error('Player record not found.');
    const transactionIdForLedger = generateId();
    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${transactionIdForLedger}, ${profileId}, ${balance.public_id ?? null}, 'grant', ${coins},
         ${Number(balance.balance_before)}, ${Number(balance.balance_after)}, NULL, NULL,
         ${`Purchase ${platform} ${productId} (${transactionId})`}, NULL, ${Date.now()})
    `;
    return { credited: true, newBalance: Number(balance.balance_after) };
  });
}
