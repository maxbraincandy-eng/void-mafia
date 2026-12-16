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

import { sql } from '../db.js';
import { generateId } from '../utils/helpers.js';
import {
  GIFT_INBOX_CAP, checkSendParties, createGiftLimiter, sanitizeGiftMessage, senderFor,
} from './giftCore.js';
import { inspectMessage } from './autoModService.js';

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
  toUser: string;
  /** null when the viewer may not know (an anonymous gift seen by a stranger). */
  senderId: string | null;
  senderName: string;
  senderAvatar: string;
  senderAvatarUrl: string | null;
}

const SELECT_GIFT = sql`
  ug.id, ug.gift_id, ug.from_user, ug.to_user, ug.message, ug.anonymous, ug.created_at, ug.opened_at, ug.hidden,
  COALESCE(NULLIF(s.username, ''), NULLIF(ug.sender_name, ''), '—') AS sender_name,
  COALESCE(s.avatar, '') AS sender_avatar, s.avatar_url AS sender_avatar_url,
  gc.name AS gift_name, gc.icon AS gift_icon, COALESCE(gc.image_url, '') AS gift_img,
  gc.rarity AS gift_rarity, gc.stars AS gift_stars
`;

function toDTO(r: any, viewerId: string | null, viewerIsAdmin: boolean): UserGiftDTO {
  const sender = senderFor({
    anonymous: !!r.anonymous, toUser: r.to_user, fromUser: r.from_user,
    senderName: r.sender_name ?? '', senderAvatar: r.sender_avatar ?? '', senderAvatarUrl: r.sender_avatar_url ?? null,
  }, viewerId, viewerIsAdmin);
  return {
    id: r.id, giftId: r.gift_id,
    giftName: r.gift_name ?? '', giftIcon: r.gift_icon ?? '🎁', giftImageUrl: r.gift_img ?? '',
    giftRarity: r.gift_rarity ?? 'common', giftStars: Number(r.gift_stars ?? 1),
    message: r.message ?? '', anonymous: !!r.anonymous,
    createdAt: Number(r.created_at), openedAt: r.opened_at != null ? Number(r.opened_at) : null,
    hidden: !!r.hidden, toUser: r.to_user,
    senderId: sender.senderId, senderName: sender.senderName, senderAvatar: sender.senderAvatar, senderAvatarUrl: sender.senderAvatarUrl,
  };
}

const limiter = createGiftLimiter();
/** Test hook: forget every sender's recent sends. */
export function _resetGiftLimiter(): void { limiter.reset(); }

async function fetchGift(id: string, viewerId: string | null, viewerIsAdmin = false): Promise<UserGiftDTO | null> {
  const [r] = await sql`
    SELECT ${SELECT_GIFT}
    FROM user_gifts ug
    JOIN gift_catalog gc ON gc.id = ug.gift_id
    LEFT JOIN players s ON s.id = ug.from_user
    WHERE ug.id = ${id}
  ` as any[];
  return r ? toDTO(r, viewerId, viewerIsAdmin) : null;
}

export async function getUnreadGiftCount(userId: string): Promise<number> {
  const [r] = await sql`SELECT COUNT(*)::int AS c FROM user_gifts WHERE to_user = ${userId} AND opened_at IS NULL` as any[];
  return Number(r?.c ?? 0);
}

export interface SendResult {
  newBalance: number;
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
export async function sendUserGift(p: {
  senderId: string | null | undefined; recipientId: string; giftId: string;
  message?: unknown; anonymous?: boolean; now?: number;
}): Promise<SendResult> {
  const parties = checkSendParties(p.senderId, p.recipientId);
  if (!parties.ok) throw new Error(parties.error);
  const senderId = p.senderId as string;
  const recipientId = p.recipientId;
  if (!p.giftId || typeof p.giftId !== 'string') throw new Error('საჩუქარი არ არის არჩეული.');
  const now = p.now ?? Date.now();

  if (!limiter.take(senderId, now)) throw new Error('ძალიან სწრაფად აგზავნი საჩუქრებს — ერთი წუთი დაელოდე.');

  const message = sanitizeGiftMessage(p.message);
  if (message) {
    const verdict = inspectMessage(`gift:${senderId}`, message, now);
    if (verdict.flag === 'slur') throw new Error('ტექსტი დაიბლოკა ავტომატური ფილტრით.');
  }

  // Someone who blocked you does not receive from you (friendships.status = 'blocked', from_id = the blocker).
  const [blocked] = await sql`
    SELECT 1 FROM friendships WHERE status = 'blocked' AND from_id = ${recipientId} AND to_id = ${senderId} LIMIT 1
  ` as any[];
  if (blocked) throw new Error('ამ მოთამაშეს საჩუქარს ვერ გაუგზავნი.');

  const anonymous = !!p.anonymous;
  const transactionId = generateId();
  const giftRowId = generateId();

  const out = await sql.begin(async tx => {
    const [giftRow] = await tx`SELECT * FROM gift_catalog WHERE id = ${p.giftId} AND active = 1` as any[];
    if (!giftRow) throw new Error('საჩუქარი ვერ მოიძებნა ან მიუწვდომელია.');
    const [senderRow] = await tx`SELECT username, public_id FROM players WHERE id = ${senderId} FOR UPDATE` as any[];
    if (!senderRow) throw new Error('გამგზავნი ვერ მოიძებნა.');
    const [recipientRow] = await tx`SELECT username FROM players WHERE id = ${recipientId}` as any[];
    if (!recipientRow) throw new Error('მიმღები ვერ მოიძებნა.');
    const [pending] = await tx`SELECT COUNT(*)::int AS c FROM user_gifts WHERE to_user = ${recipientId} AND opened_at IS NULL` as any[];
    if (Number(pending?.c ?? 0) >= GIFT_INBOX_CAP) throw new Error('ამ მოთამაშეს ძალიან ბევრი გაუხსნელი საჩუქარი აქვს.');

    const price = Number(giftRow.price);
    const [paid] = await tx`
      UPDATE players SET coins = coins - ${price}
      WHERE id = ${senderId} AND coins >= ${price}
      RETURNING coins AS balance_after, coins + ${price} AS balance_before
    ` as any[];
    if (!paid) throw new Error('საკმარისი ქოინები არ გაქვს ამ საჩუქრისთვის.');

    await tx`
      INSERT INTO coin_transactions
        (id, player_id, public_id, type, amount, balance_before, balance_after,
         related_user_id, related_gift_id, description, granted_by, created_at)
      VALUES
        (${transactionId}, ${senderId}, ${senderRow.public_id != null ? Number(senderRow.public_id) : null}, 'gift_sent', ${-price},
         ${Number(paid.balance_before)}, ${Number(paid.balance_after)},
         ${recipientId}, ${p.giftId}, ${`Sent gift: ${giftRow.name} → ${recipientRow.username}`}, NULL, ${now})
    `;
    await tx`
      INSERT INTO user_gifts (id, gift_id, from_user, to_user, message, anonymous, created_at, opened_at, hidden, coin_cost, transaction_id, sender_name)
      VALUES (${giftRowId}, ${p.giftId}, ${senderId}, ${recipientId}, ${message}, ${anonymous}, ${now}, NULL, false, ${price}, ${transactionId}, ${senderRow.username ?? ''})
    `;
    return { newBalance: Number(paid.balance_after), giftName: giftRow.name as string, senderName: (senderRow.username ?? '') as string };
  });

  const gift = (await fetchGift(giftRowId, recipientId))!;
  const recipientUnread = await getUnreadGiftCount(recipientId);

  // The recipient's notification list (and its red dot). Best effort: the gift is already theirs.
  let notification: SendResult['notification'] = null;
  try {
    const { createNotification } = await import('./communityService.js');
    const [s] = await sql`SELECT avatar_url FROM players WHERE id = ${senderId}` as any[];
    notification = await createNotification(
      recipientId, 'gift', `შენ მიიღე საჩუქარი 🎁 — ${out.senderName}`,
      message ? `${out.giftName} · „${message}"` : out.giftName, 'gifts:inbox',
      { actorId: senderId, actorAvatarUrl: s?.avatar_url ?? null },
    );
  } catch { /* a notification must never undo a gift */ }

  return { newBalance: out.newBalance, gift, recipientUnread, notification };
}

/** The sealed boxes waiting for someone: theirs alone, newest first. */
export async function getInbox(userId: string): Promise<UserGiftDTO[]> {
  const rows = await sql`
    SELECT ${SELECT_GIFT}
    FROM user_gifts ug
    JOIN gift_catalog gc ON gc.id = ug.gift_id
    LEFT JOIN players s ON s.id = ug.from_user
    WHERE ug.to_user = ${userId} AND ug.opened_at IS NULL
    ORDER BY ug.created_at DESC
    LIMIT ${GIFT_INBOX_CAP}
  ` as any[];
  return rows.map(r => toDTO(r, userId, false));
}

/**
 * Open one box. Idempotent: the first call sets opened_at, any later one returns the same gift with
 * `firstOpen: false` and leaves the time alone. Opening someone else's gift is "not found".
 */
export async function openGift(userId: string, giftRowId: string, now = Date.now()): Promise<{ gift: UserGiftDTO; firstOpen: boolean; unread: number }> {
  const [upd] = await sql`
    UPDATE user_gifts SET opened_at = ${now}
    WHERE id = ${giftRowId} AND to_user = ${userId} AND opened_at IS NULL
    RETURNING id
  ` as any[];
  const gift = await fetchGift(giftRowId, userId);
  if (!gift || gift.toUser !== userId) throw new Error('საჩუქარი ვერ მოიძებნა.');
  return { gift, firstOpen: !!upd, unread: await getUnreadGiftCount(userId) };
}

/** Open every sealed box at once (oldest first, the order a ceremony plays them in). */
export async function openAllGifts(userId: string, now = Date.now()): Promise<{ gifts: UserGiftDTO[]; unread: number }> {
  const rows = await sql`
    UPDATE user_gifts SET opened_at = ${now}
    WHERE to_user = ${userId} AND opened_at IS NULL
    RETURNING id, created_at
  ` as any[];
  rows.sort((a, b) => Number(a.created_at) - Number(b.created_at));
  const gifts: UserGiftDTO[] = [];
  for (const r of rows) { const g = await fetchGift(r.id, userId); if (g) gifts.push(g); }
  return { gifts, unread: await getUnreadGiftCount(userId) };
}

/** Everything someone has opened — shown and hidden — newest first. Their own view. */
export async function getCollection(userId: string): Promise<UserGiftDTO[]> {
  const rows = await sql`
    SELECT ${SELECT_GIFT}
    FROM user_gifts ug
    JOIN gift_catalog gc ON gc.id = ug.gift_id
    LEFT JOIN players s ON s.id = ug.from_user
    WHERE ug.to_user = ${userId} AND ug.opened_at IS NOT NULL
    ORDER BY ug.opened_at DESC, ug.created_at DESC
    LIMIT 500
  ` as any[];
  return rows.map(r => toDTO(r, userId, false));
}

/** Show or hide one opened gift on the public display. A sealed gift cannot be toggled (it is not displayed anyway). */
export async function setGiftHidden(userId: string, giftRowId: string, hidden: boolean): Promise<UserGiftDTO> {
  const [upd] = await sql`
    UPDATE user_gifts SET hidden = ${!!hidden}
    WHERE id = ${giftRowId} AND to_user = ${userId} AND opened_at IS NOT NULL
    RETURNING id
  ` as any[];
  if (!upd) throw new Error('საჩუქარი ვერ მოიძებნა.');
  return (await fetchGift(giftRowId, userId))!;
}

/**
 * The gifts on a player's display, as `viewerId` may see them: opened only; hidden ones only for the player
 * themself (flagged `hidden`); an anonymous gift's sender masked for everyone but the recipient and staff.
 */
export async function getGiftsOf(targetId: string, viewerId: string | null, viewerIsAdmin = false): Promise<{ gifts: UserGiftDTO[]; total: number }> {
  const own = !!viewerId && viewerId === targetId;
  const rows = await sql`
    SELECT ${SELECT_GIFT}
    FROM user_gifts ug
    JOIN gift_catalog gc ON gc.id = ug.gift_id
    LEFT JOIN players s ON s.id = ug.from_user
    WHERE ug.to_user = ${targetId} AND ug.opened_at IS NOT NULL ${own ? sql`` : sql`AND ug.hidden = false`}
    ORDER BY ug.opened_at DESC, ug.created_at DESC
    LIMIT 120
  ` as any[];
  const [c] = await sql`
    SELECT COUNT(*)::int AS c FROM user_gifts
    WHERE to_user = ${targetId} AND opened_at IS NOT NULL ${own ? sql`` : sql`AND hidden = false`}
  ` as any[];
  return { gifts: rows.map(r => toDTO(r, viewerId, viewerIsAdmin)), total: Number(c?.c ?? rows.length) };
}

/** Top gift senders (by coins; anonymous gifts do not count toward a name) and receivers (by opened gifts). */
export async function giftLeaderboard(): Promise<{ topGifters: any[]; topRecipients: any[] }> {
  const topGifters = await sql`
    SELECT p.id AS "profileId", p.username, p.avatar, p.avatar_url AS "avatarUrl",
           COUNT(ug.id)::int AS "giftCount", COALESCE(SUM(ug.coin_cost), 0)::int AS "totalSpent"
    FROM user_gifts ug JOIN players p ON p.id = ug.from_user
    WHERE ug.anonymous = false
    GROUP BY p.id, p.username, p.avatar, p.avatar_url
    ORDER BY "totalSpent" DESC, "giftCount" DESC LIMIT 10
  ` as any[];
  const topRecipients = await sql`
    SELECT p.id AS "profileId", p.username, p.avatar, p.avatar_url AS "avatarUrl",
           COUNT(ug.id)::int AS "giftCount", COALESCE(SUM(ug.coin_cost), 0)::int AS "totalReceived"
    FROM user_gifts ug JOIN players p ON p.id = ug.to_user
    WHERE ug.opened_at IS NOT NULL
    GROUP BY p.id, p.username, p.avatar, p.avatar_url
    ORDER BY "totalReceived" DESC, "giftCount" DESC LIMIT 10
  ` as any[];
  return { topGifters, topRecipients };
}
