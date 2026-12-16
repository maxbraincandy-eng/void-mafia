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

// ── Spoiler-free announcements ────────────────────────────────────────────
// What a recipient is told before they open a box. Never the gift's name, image, rarity or id: the gift is a
// surprise until it is opened, so every announcement (notification row, toast, push) is built from these.

export const GIFT_NOTE_ANON = 'ვიღაცამ გამოგიგზავნა საჩუქარი 🎁';

/** The one line that announces a received gift. An anonymous gift does not name its sender. */
export function giftAnnouncement(senderName: string, anonymous: boolean): string {
  return anonymous ? GIFT_NOTE_ANON : `შენ მიიღე საჩუქარი 🎁 — ${senderName || '—'}`;
}

/** The push notification for a gift: a fixed title (no sender, no gift) and the announcement as the body. */
export function giftPushPayload(senderName: string, anonymous: boolean): { title: string; body: string } {
  return { title: '🎁 საჩუქარი', body: giftAnnouncement(senderName, anonymous) };
}

// ── Whom to suggest as a recipient ────────────────────────────────────────

export interface ContactSignal { id: string; at: number; weight: number }

/** Half-life of a contact's relevance: someone played with yesterday outranks a friend added a year ago. */
export const SUGGEST_HALF_LIFE_MS = 14 * 24 * 3600 * 1000;

/**
 * Rank people by how recently and how often the viewer dealt with them. Each signal (a shared game, a friendship,
 * a DM, a gift sent) is worth its weight, halved every two weeks; the sum decides. Bots, the viewer and
 * repeated ids are dropped. Ties go to the more recent contact.
 */
export function rankContacts(signals: ContactSignal[], viewerId: string, now: number, limit = 30): string[] {
  const score = new Map<string, { s: number; last: number }>();
  for (const g of signals) {
    if (!g.id || g.id === viewerId || /^(bot|lkbot)/i.test(g.id)) continue;
    const age = Math.max(0, now - g.at);
    const v = g.weight * Math.pow(0.5, age / SUGGEST_HALF_LIFE_MS);
    const cur = score.get(g.id) ?? { s: 0, last: 0 };
    cur.s += v; cur.last = Math.max(cur.last, g.at);
    score.set(g.id, cur);
  }
  return [...score.entries()].sort((a, b) => b[1].s - a[1].s || b[1].last - a[1].last).slice(0, limit).map(([id]) => id);
}

/** A gift's image must be an uploaded picture (data URL of png/jpeg/webp) or a link/path to one. */
export function isValidGiftImage(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const u = url.trim();
  if (!u) return false;
  if (/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/i.test(u)) return true;
  return /^(https?:\/\/|\/)[^\s]+$/i.test(u);
}
