/**
 * Gifts: the rules that need no database.
 *
 * A gift goes through three states for the person it was sent to:
 *   sent (a sealed box, in their inbox) -> opened (part of their collection) -> shown or hidden.
 * Only an opened gift is ever counted or displayed; a sealed one exists for the recipient alone.
 * Everything here is pure so the rules can be tested without a server.
 */

export const GIFT_MESSAGE_MAX = 80;
/** Gifts one sender may send per minute (a mass-gifting script costs coins, but also spams a person's inbox). */
export const GIFT_SEND_PER_MIN = 20;
/** The most sealed boxes one person can be holding; beyond it a sender is told to wait. */
export const GIFT_INBOX_CAP = 200;

/** A short free-text line that rides with a gift: control characters out, runs of spaces folded, 80 characters at most. */
export function sanitizeGiftMessage(raw: unknown): string {
  const s = String(raw ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // Count characters, not UTF-16 units, so an emoji is not cut in half.
  return Array.from(s).slice(0, GIFT_MESSAGE_MAX).join('').trim();
}

/** A sliding-window limiter keyed by sender. `now` is injectable for tests. */
export function createGiftLimiter(max = GIFT_SEND_PER_MIN, windowMs = 60_000) {
  const hits = new Map<string, number[]>();
  return {
    /** Records an attempt and returns whether it is allowed. */
    take(key: string, now = Date.now()): boolean {
      const arr = (hits.get(key) ?? []).filter(t => now - t < windowMs);
      if (arr.length >= max) { hits.set(key, arr); return false; }
      arr.push(now);
      hits.set(key, arr);
      return true;
    },
    reset(): void { hits.clear(); },
  };
}

export interface GiftSenderInfo {
  senderId: string | null;
  senderName: string;
  senderAvatar: string;
  senderAvatarUrl: string | null;
}

export const ANON_SENDER: GiftSenderInfo = { senderId: null, senderName: 'ანონიმური', senderAvatar: '🎭', senderAvatarUrl: null };

/**
 * Who may see the real sender of a gift. A named gift shows its sender to everyone; an anonymous one only to
 * the recipient and to staff (so an abusive message can always be traced).
 */
export function canSeeSender(row: { anonymous: boolean; toUser: string; fromUser: string }, viewerId: string | null, viewerIsAdmin: boolean): boolean {
  if (!row.anonymous) return true;
  if (viewerIsAdmin) return true;
  return !!viewerId && viewerId === row.toUser;
}

/** The sender block to put on a gift for this viewer: the real one, or the mask. */
export function senderFor(
  row: { anonymous: boolean; toUser: string; fromUser: string; senderName: string; senderAvatar: string; senderAvatarUrl: string | null },
  viewerId: string | null,
  viewerIsAdmin: boolean,
): GiftSenderInfo {
  if (!canSeeSender(row, viewerId, viewerIsAdmin)) return ANON_SENDER;
  return { senderId: row.fromUser, senderName: row.senderName, senderAvatar: row.senderAvatar, senderAvatarUrl: row.senderAvatarUrl };
}

/**
 * Whether a gift appears on a player's public display for this viewer. Sealed gifts never do (not even for the
 * owner: they live in the inbox). The owner also sees the ones they hid, flagged; everyone else does not.
 */
export function isListedFor(row: { openedAt: number | null; hidden: boolean; toUser: string }, viewerId: string | null): boolean {
  if (row.openedAt == null) return false;
  if (!row.hidden) return true;
  return !!viewerId && viewerId === row.toUser;
}

export type SendCheck = { ok: true } | { ok: false; error: string };

/** The checks on who is sending to whom, before any money moves. */
export function checkSendParties(senderId: string | null | undefined, recipientId: string | null | undefined): SendCheck {
  if (!senderId) return { ok: false, error: 'საჩუქრის გასაგზავნად საჭიროა ანგარიში.' };
  if (!recipientId) return { ok: false, error: 'მიმღები არ არის მითითებული.' };
  if (senderId === recipientId) return { ok: false, error: 'საკუთარ თავს საჩუქარს ვერ გაუგზავნი.' };
  if (/^(bot|lkbot)/i.test(recipientId)) return { ok: false, error: 'ამ მოთამაშეს საჩუქარს ვერ გაუგზავნი.' };
  return { ok: true };
}
