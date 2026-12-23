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
  GIFT_INBOX_CAP, checkSendParties, createGiftLimiter, giftAnnouncement, rankContacts, sanitizeGiftMessage, senderFor,
  type ContactSignal,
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
  /** Shown in the header of the owner's profile (at most MAX_PINNED). */
  pinned: boolean;
  toUser: string;
  /** null when the viewer may not know (an anonymous gift seen by a stranger). */
  senderId: string | null;
  senderName: string;
  senderAvatar: string;
  senderAvatarUrl: string | null;
}

const SELECT_GIFT = sql`
  ug.id, ug.gift_id, ug.from_user, ug.to_user, ug.message, ug.anonymous, ug.created_at, ug.opened_at, ug.hidden, ug.pinned_at,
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
  // A sealed box is a surprise: nothing about WHICH gift it holds leaves the server until it is opened.
  const sealed = r.opened_at == null;
  return {
    id: r.id, giftId: sealed ? '' : r.gift_id,
    giftName: sealed ? '' : (r.gift_name ?? ''), giftIcon: sealed ? '🎁' : (r.gift_icon ?? '🎁'), giftImageUrl: sealed ? '' : (r.gift_img ?? ''),
    giftRarity: sealed ? 'common' : (r.gift_rarity ?? 'common'), giftStars: sealed ? 1 : Number(r.gift_stars ?? 1),
    message: r.message ?? '', anonymous: !!r.anonymous,
    createdAt: Number(r.created_at), openedAt: r.opened_at != null ? Number(r.opened_at) : null,
    hidden: !!r.hidden, pinned: !r.hidden && r.pinned_at != null, toUser: r.to_user,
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
    // Spoiler-free: no gift name, no image, no id — and an anonymous gift names (and shows) nobody.
    notification = await createNotification(
      recipientId, 'gift', giftAnnouncement(out.senderName, anonymous), '', 'gifts:inbox',
      anonymous ? undefined : { actorId: senderId, actorAvatarUrl: s?.avatar_url ?? null },
    );
  } catch { /* a notification must never undo a gift */ }

  suggestionCache.delete(senderId);
  return { newBalance: out.newBalance, giftId: p.giftId, gift, recipientUnread, notification };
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
    UPDATE user_gifts SET hidden = ${!!hidden}, pinned_at = CASE WHEN ${!!hidden} THEN NULL ELSE pinned_at END
    WHERE id = ${giftRowId} AND to_user = ${userId} AND opened_at IS NOT NULL
    RETURNING id
  ` as any[];
  if (!upd) throw new Error('საჩუქარი ვერ მოიძებნა.');
  return (await fetchGift(giftRowId, userId))!;
}

export const MAX_PINNED = 3;

/** Puts a gift in the header of your own profile, or takes it out. Your own, opened, shown, and at most three. */
export async function setGiftPinned(userId: string, giftRowId: string, pinned: boolean, now = Date.now()): Promise<UserGiftDTO> {
  await sql.begin(async tx => {
    // The player's row is the lock: two quick taps cannot make a fourth.
    await tx`SELECT id FROM players WHERE id = ${userId} FOR UPDATE`;
    const [g] = await tx`SELECT hidden, pinned_at FROM user_gifts WHERE id = ${giftRowId} AND to_user = ${userId} AND opened_at IS NOT NULL FOR UPDATE` as any[];
    if (!g) throw new Error('საჩუქარი ვერ მოიძებნა.');
    if (pinned) {
      if (g.hidden) throw new Error('დამალული საჩუქარი პროფილის თავში ვერ განთავსდება.');
      if (g.pinned_at != null) return;
      const [c] = await tx`SELECT COUNT(*)::int AS n FROM user_gifts WHERE to_user = ${userId} AND pinned_at IS NOT NULL AND hidden = false` as any[];
      if (Number(c?.n ?? 0) >= MAX_PINNED) throw new Error(`მაქსიმუმ ${MAX_PINNED} საყვარელი საჩუქარი შეგიძლია აირჩიო.`);
    }
    await tx`UPDATE user_gifts SET pinned_at = ${pinned ? now : null} WHERE id = ${giftRowId}`;
  });
  return (await fetchGift(giftRowId, userId))!;
}

/** The favourites of a player, as `viewerId` may see them, in the order they were pinned. */
export async function getPinnedGifts(targetId: string, viewerId: string | null): Promise<UserGiftDTO[]> {
  const rows = await sql`
    SELECT ${SELECT_GIFT}
    FROM user_gifts ug
    JOIN gift_catalog gc ON gc.id = ug.gift_id
    LEFT JOIN players s ON s.id = ug.from_user
    WHERE ug.to_user = ${targetId} AND ug.opened_at IS NOT NULL AND ug.hidden = false AND ug.pinned_at IS NOT NULL
    ORDER BY ug.pinned_at, ug.id
    LIMIT ${MAX_PINNED}
  ` as any[];
  return rows.map(r => toDTO(r, viewerId, false));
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

// ── "My people": whom to offer first when sending a gift ──────────────────

const SUGGEST_TTL_MS = 60_000;
const suggestionCache = new Map<string, { at: number; list: GiftSuggestion[] }>();
/** Test hook. */
export function _resetSuggestionCache(): void { suggestionCache.clear(); }

export interface GiftSuggestion { id: string; username: string; avatar: string; avatarUrl: string | null }

/**
 * The people the viewer has dealt with, best first (top 30, cached for a minute): friends, DM contacts, people
 * from their recent games, people they already sent gifts to. Blocked pairs (either way) and bots never appear.
 */
export async function getGiftSuggestions(userId: string, now = Date.now()): Promise<GiftSuggestion[]> {
  const hit = suggestionCache.get(userId);
  if (hit && now - hit.at < SUGGEST_TTL_MS) return hit.list;

  const [games, friends, dms, sent] = await Promise.all([
    sql`
      SELECT gp2.player_id AS id, gh.ended_at AS at
      FROM game_players gp1
      JOIN game_history gh ON gh.id = gp1.game_id
      JOIN game_players gp2 ON gp2.game_id = gp1.game_id AND gp2.player_id <> ${userId}
      WHERE gp1.player_id = ${userId}
      ORDER BY gh.ended_at DESC LIMIT 400` as unknown as Promise<any[]>,
    sql`
      SELECT CASE WHEN from_id = ${userId} THEN to_id ELSE from_id END AS id, created_at AS at
      FROM friendships
      WHERE status = 'accepted' AND (from_id = ${userId} OR to_id = ${userId})
      LIMIT 300` as unknown as Promise<any[]>,
    sql`
      SELECT CASE WHEN participant1 = ${userId} THEN participant2 ELSE participant1 END AS id, COALESCE(last_message_at, created_at) AS at
      FROM conversations
      WHERE participant1 = ${userId} OR participant2 = ${userId}
      ORDER BY COALESCE(last_message_at, created_at) DESC LIMIT 200` as unknown as Promise<any[]>,
    sql`
      SELECT to_user AS id, created_at AS at
      FROM user_gifts WHERE from_user = ${userId}
      ORDER BY created_at DESC LIMIT 200` as unknown as Promise<any[]>,
  ]);
  const signals: ContactSignal[] = [
    ...games.map(r => ({ id: r.id, at: Number(r.at), weight: 1 })),
    ...friends.map(r => ({ id: r.id, at: Number(r.at), weight: 4 })),
    ...dms.map(r => ({ id: r.id, at: Number(r.at), weight: 3 })),
    ...sent.map(r => ({ id: r.id, at: Number(r.at), weight: 3 })),
  ];
  // A few extra candidates: blocked / deleted ones drop out below.
  const ids = rankContacts(signals, userId, now, 45);
  let list: GiftSuggestion[] = [];
  if (ids.length) {
    const rows = await sql`
      SELECT p.id, p.username, p.avatar, p.avatar_url FROM players p
      WHERE p.id IN ${sql(ids)}
        AND NOT EXISTS (
          SELECT 1 FROM friendships f WHERE f.status = 'blocked'
            AND ((f.from_id = p.id AND f.to_id = ${userId}) OR (f.from_id = ${userId} AND f.to_id = p.id)))
    ` as any[];
    const by = new Map(rows.map(r => [r.id as string, r]));
    list = ids.map(id => by.get(id)).filter(Boolean).slice(0, 30)
      .map((r: any) => ({ id: r.id, username: r.username ?? '', avatar: r.avatar ?? '', avatarUrl: r.avatar_url ?? null }));
  }
  suggestionCache.set(userId, { at: now, list });
  return list;
}
