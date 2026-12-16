import { test } from 'node:test';
import { strict as assert } from 'assert';
import {
  clampMessage, senderLabel, isAnonymousToOthers, badgeText, openedOnly, publicDisplay, showcaseOrder, ceremonyOrder,
  stackByType, collectionStats, withHidden, applyOpened, giftDate, rarityRank,
  giftAnnouncement, giftFormProblem, pickableContacts, isGiftableId, SEALED_RARITY,
} from './giftLogic.js';
import type { UserGift } from '../types/index.js';

let n = 0;
const gift = (o: Partial<UserGift> = {}): UserGift => ({
  id: `g${++n}`, giftId: 'gift_skull', giftName: 'Skull', giftIcon: '💀', giftImageUrl: '', giftRarity: 'common', giftStars: 1,
  message: '', anonymous: false, createdAt: 1000 + n, openedAt: 2000 + n, hidden: false, toUser: 'me',
  senderId: 's1', senderName: 'Sender', senderAvatar: '🎩', senderAvatarUrl: null, ...o,
});

test('the message is capped at 80 characters, counted as people count them', () => {
  assert.equal(Array.from(clampMessage('ა'.repeat(200))).length, 80);
  assert.equal(clampMessage('🎁'.repeat(100)), '🎁'.repeat(80));
  assert.equal(clampMessage('a\nb'), 'a b');
  assert.equal(clampMessage(undefined as any), '');
});

test('the sender line names the sender or the mask', () => {
  assert.equal(senderLabel(gift({ senderName: 'Nino' })), 'Nino');
  assert.equal(senderLabel(gift({ senderId: null, anonymous: true, senderName: 'ანონიმური' })), 'ანონიმური');
  assert.equal(isAnonymousToOthers(gift({ anonymous: true })), true, 'the recipient is told it is anonymous to others');
  assert.equal(isAnonymousToOthers(gift({ anonymous: true, senderId: null })), false, 'a stranger just sees the mask');
});

test('the badge shows nothing for zero and 9+ past nine', () => {
  assert.deepEqual([0, 1, 9, 10, 250].map(badgeText), ['', '1', '9', '9+', '9+']);
});

test('sealed boxes are not a collection and not a display; hidden ones are not displayed', () => {
  const sealed = gift({ openedAt: null });
  const shown = gift();
  const hidden = gift({ hidden: true });
  assert.deepEqual(openedOnly([sealed, shown, hidden]).map(g => g.id), [shown.id, hidden.id]);
  assert.deepEqual(publicDisplay([sealed, shown, hidden]).map(g => g.id), [shown.id]);
  assert.deepEqual(collectionStats([sealed, shown, hidden]), { total: 2, shown: 1, hidden: 1, types: 1 });
  assert.deepEqual(collectionStats([]), { total: 0, shown: 0, hidden: 0, types: 0 });
});

test('the showcase puts the rarest first, newest first within a rarity', () => {
  const a = gift({ giftRarity: 'common', openedAt: 5000 });
  const b = gift({ giftRarity: 'legendary', openedAt: 100 });
  const c = gift({ giftRarity: 'common', openedAt: 9000 });
  const d = gift({ giftRarity: 'epic', openedAt: 1 });
  assert.deepEqual(showcaseOrder([a, b, c, d]).map(g => g.id), [b.id, d.id, c.id, a.id]);
  assert.ok(rarityRank('legendary') > rarityRank('epic') && rarityRank('nonsense') === 0);
});

test('a queue of boxes opens oldest first', () => {
  const x = gift({ createdAt: 30 }), y = gift({ createdAt: 10 }), z = gift({ createdAt: 20 });
  assert.deepEqual(ceremonyOrder([x, y, z]).map(g => g.id), [y.id, z.id, x.id]);
});

test('the same gift received three times is one tile with a count of three', () => {
  const r1 = gift({ giftId: 'rose', giftRarity: 'uncommon', openedAt: 10 });
  const r2 = gift({ giftId: 'rose', giftRarity: 'uncommon', openedAt: 30 });
  const r3 = gift({ giftId: 'rose', giftRarity: 'uncommon', openedAt: 20 });
  const crown = gift({ giftId: 'crown', giftRarity: 'epic', openedAt: 5 });
  const st = stackByType([r1, r2, crown, r3]);
  assert.deepEqual(st.map(s => [s.giftId, s.count]), [['crown', 1], ['rose', 3]]);
  assert.equal(st[1].gift.id, r2.id, 'the newest is the face of the stack');
});

test('hiding is applied locally without touching the other gifts', () => {
  const a = gift(), b = gift();
  const next = withHidden([a, b], a.id, true);
  assert.equal(next[0].hidden, true);
  assert.equal(next[1].hidden, false);
  assert.equal(a.hidden, false, 'the original is untouched');
});

test('opening moves boxes from the inbox into the collection, newest first, without duplicates', () => {
  const s1 = gift({ openedAt: null }), s2 = gift({ openedAt: null });
  const old = gift({ openedAt: 50 });
  const opened1 = { ...s1, openedAt: 9000 };
  const r = applyOpened([s1, s2], [old], [opened1]);
  assert.deepEqual(r.inbox.map(g => g.id), [s2.id]);
  assert.deepEqual(r.collection.map(g => g.id), [opened1.id, old.id]);
  const again = applyOpened(r.inbox, r.collection, [opened1]);
  assert.equal(again.collection.length, 2, 'opening twice does not duplicate');
});

test('dates read in Georgian: today, yesterday, days ago, then the date', () => {
  const now = new Date(2026, 5, 15, 12, 0).getTime();
  const at = (d: number) => new Date(2026, 5, 15 - d, 23, 0).getTime();
  assert.equal(giftDate(now, now), 'დღეს');
  assert.equal(giftDate(at(1), now), 'გუშინ');
  assert.equal(giftDate(at(3), now), '3 დღის წინ');
  assert.equal(giftDate(new Date(2026, 4, 1).getTime(), now), '01.05.2026');
});

test('the arrival line never names a gift; anonymous names nobody', () => {
  assert.equal(giftAnnouncement(gift({ senderName: 'Alice', senderId: 'a', anonymous: false })), 'შენ მიიღე საჩუქარი 🎁 — Alice');
  assert.equal(giftAnnouncement(gift({ senderName: 'Alice', senderId: 'a', anonymous: true })), 'ვიღაცამ გამოგიგზავნა საჩუქარი 🎁');
  const g = gift({ giftName: 'Void Bird', senderName: 'Alice', senderId: 'a' });
  assert.equal(giftAnnouncement(g).includes('Void Bird'), false);
  assert.equal(SEALED_RARITY, 'common');
});

test('pickable contacts: no self, bots or repeats; order kept', () => {
  const c = (id: string) => ({ id, username: id, avatar: '', avatarUrl: null });
  assert.deepEqual(pickableContacts([c('a'), c('bot_1'), c('me'), c('b'), c('a'), c('lkbot2')], 'me').map(x => x.id), ['a', 'b']);
  assert.equal(isGiftableId('', 'me'), false);
});

test('the gift form: a new gift needs a name and a picture; an old emoji gift may stay without one', () => {
  const ok = { name: 'Bird', imageUrl: 'data:image/png;base64,AA==', price: 10, legacy: false };
  assert.equal(giftFormProblem(ok), null);
  assert.match(giftFormProblem({ ...ok, imageUrl: '' })!, /სურათ/);
  assert.equal(giftFormProblem({ ...ok, imageUrl: '', legacy: true }), null);
  assert.match(giftFormProblem({ ...ok, name: '  ' })!, /სახელ/);
  assert.match(giftFormProblem({ ...ok, price: -1 })!, /ფას/);
});
