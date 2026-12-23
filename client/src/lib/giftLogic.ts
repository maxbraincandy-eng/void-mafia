/**
 * Gifts, the parts that need no screen: how a list is ordered and grouped, what is counted, who is named.
 * (The server decides what each viewer may see; these only arrange what arrived.)
 */
import type { GiftRarity, UserGift } from '@/types/index';

export const GIFT_MESSAGE_MAX = 80;

export const RARITY_ORDER: GiftRarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];
export const rarityRank = (r: string): number => Math.max(0, RARITY_ORDER.indexOf(r as GiftRarity));

export const RARITY_LABEL_KA: Record<GiftRarity, string> = {
  common: 'ჩვეულებრივი', uncommon: 'იშვიათი', rare: 'ძვირფასი', epic: 'ეპიკური', legendary: 'ლეგენდარული',
};

/** At most 80 characters (not UTF-16 units: an emoji counts once), control characters out. Mirrors the server. */
export function clampMessage(raw: string, max = GIFT_MESSAGE_MAX): string {
  // eslint-disable-next-line no-control-regex
  return Array.from(String(raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')).slice(0, max).join('');
}

export const ANON_NAME = 'ანონიმური';
/** The catalogue's first five gifts were stored in English; an owner's own names are kept as written. */
const GIFT_NAME_KA: Record<string, string> = { Skull: 'თავის ქალა', 'Red Rose': 'წითელი ვარდი', Dagger: 'ხანჯალი', Crown: 'გვირგვინი', 'Godfather Ring': 'ნათლიის ბეჭედი' };
export const giftNameKa = (name: string): string => GIFT_NAME_KA[name] ?? name;
/** What to print for "from": the name, or the mask when the server hid it. */
export function senderLabel(g: Pick<UserGift, 'senderName' | 'senderId' | 'anonymous'>): string {
  return g.senderId == null && g.anonymous ? ANON_NAME : (g.senderName || '—');
}
/** The recipient is told a gift was sent anonymously (they see the name; everyone else does not). */
export const isAnonymousToOthers = (g: Pick<UserGift, 'anonymous' | 'senderId'>): boolean => !!g.anonymous && g.senderId != null;

/** The red-dot text: nothing for 0, "9+" past nine. */
export const badgeText = (n: number): string => (n <= 0 ? '' : n > 9 ? '9+' : String(n));

const byNewest = (a: UserGift, b: UserGift) => (b.openedAt ?? b.createdAt) - (a.openedAt ?? a.createdAt) || b.createdAt - a.createdAt;

/** Only opened gifts count as part of a collection or display; a sealed box is not one yet. */
export const openedOnly = (list: UserGift[]): UserGift[] => list.filter(g => g.openedAt != null);

/** What a stranger would see: opened and not hidden. */
export const publicDisplay = (list: UserGift[]): UserGift[] => openedOnly(list).filter(g => !g.hidden);

/** Showcase order: the rarest first, newest first within a rarity. */
export function showcaseOrder(list: UserGift[]): UserGift[] {
  return [...list].sort((a, b) => rarityRank(b.giftRarity) - rarityRank(a.giftRarity) || byNewest(a, b));
}

/** The order boxes are opened in a queue: the oldest first, so the story reads in the order it happened. */
export const ceremonyOrder = (list: UserGift[]): UserGift[] => [...list].sort((a, b) => a.createdAt - b.createdAt);

export interface GiftStack { giftId: string; gift: UserGift; count: number; items: UserGift[] }

/** The same gift type received several times collapses into one tile with a count (the newest is the face). */
export function stackByType(list: UserGift[]): GiftStack[] {
  const map = new Map<string, GiftStack>();
  for (const g of [...list].sort(byNewest)) {
    const s = map.get(g.giftId);
    if (s) { s.count++; s.items.push(g); } else map.set(g.giftId, { giftId: g.giftId, gift: g, count: 1, items: [g] });
  }
  return [...map.values()].sort((a, b) => rarityRank(b.gift.giftRarity) - rarityRank(a.gift.giftRarity) || byNewest(a.gift, b.gift));
}

export interface CollectionStats { total: number; shown: number; hidden: number; types: number }
export function collectionStats(list: UserGift[]): CollectionStats {
  const opened = openedOnly(list);
  const hidden = opened.filter(g => g.hidden).length;
  return { total: opened.length, shown: opened.length - hidden, hidden, types: new Set(opened.map(g => g.giftId)).size };
}

/** Flip one gift's `hidden` in a local list (optimistic update); returns a new array. */
export const withHidden = (list: UserGift[], id: string, hidden: boolean): UserGift[] =>
  list.map(g => (g.id === id ? { ...g, hidden, pinned: hidden ? false : g.pinned } : g));

export const MAX_PINNED = 3;
/** The owner's favourites, in the order the list gives them; a hidden gift is never one. */
export const pinnedOf = (list: UserGift[]): UserGift[] => openedOnly(list).filter(g => g.pinned && !g.hidden).slice(0, MAX_PINNED);

/** Move an opened gift from the inbox into the collection list. */
export function applyOpened(inbox: UserGift[], collection: UserGift[], opened: UserGift[]): { inbox: UserGift[]; collection: UserGift[] } {
  const ids = new Set(opened.map(o => o.id));
  const rest = collection.filter(c => !ids.has(c.id));
  return { inbox: inbox.filter(g => !ids.has(g.id)), collection: [...opened, ...rest].sort(byNewest) };
}

const DAY = 86_400_000;
/** A short Georgian date: today / yesterday / N days ago / dd.mm.yyyy. */
export function giftDate(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(new Date(now)) - startOf(d)) / DAY);
  if (days <= 0) return 'დღეს';
  if (days === 1) return 'გუშინ';
  if (days < 7) return `${days} დღის წინ`;
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// ── Spoiler-free arrival, and picking a recipient ─────────────────────────

/** The announcement for a gift that is still sealed: who it is from, never what it is. Mirrors the server's text. */
export function giftAnnouncement(g: Pick<UserGift, 'senderName' | 'senderId' | 'anonymous'>): string {
  return g.anonymous ? 'ვიღაცამ გამოგიგზავნა საჩუქარი 🎁' : `შენ მიიღე საჩუქარი 🎁 — ${senderLabel(g)}`;
}

/** Sealed boxes all look the same: a neutral tint, whatever is inside. */
export const SEALED_RARITY: GiftRarity = 'common';

export interface Contact { id: string; username: string; avatar: string; avatarUrl: string | null }

/** Bots (and the viewer) cannot be sent a gift. */
export const isGiftableId = (id: string, selfId?: string | null): boolean => !!id && id !== selfId && !/^(bot|lkbot)/i.test(id);

/** A tidy list of people to pick from: no self, no bots, no repeats, in the order given. */
export function pickableContacts<T extends { id: string }>(list: T[], selfId?: string | null): T[] {
  const seen = new Set<string>();
  return list.filter(c => isGiftableId(c.id, selfId) && !seen.has(c.id) && !!seen.add(c.id));
}

/** A short, Georgian reason a gift cannot be saved yet (null when it can). A new gift needs a picture; an old emoji one does not. */
export function giftFormProblem(f: { name: string; imageUrl: string; price: number; legacy: boolean }): string | null {
  if (!f.name.trim()) return 'ჩაწერე საჩუქრის სახელი.';
  if (!f.imageUrl && !f.legacy) return 'ატვირთე საჩუქრის სურათი (PNG, JPG ან WebP).';
  if (!Number.isInteger(f.price) || f.price < 0) return 'ფასი უნდა იყოს 0 ან მეტი.';
  return null;
}
