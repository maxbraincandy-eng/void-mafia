import { test } from 'node:test';
import { strict as assert } from 'assert';
import {
  GIFT_MESSAGE_MAX, GIFT_SEND_PER_MIN, ANON_SENDER, sanitizeGiftMessage, createGiftLimiter,
  canSeeSender, senderFor, isListedFor, checkSendParties,
  giftAnnouncement, giftPushPayload, rankContacts, isValidGiftImage, GIFT_NOTE_ANON,
} from './giftCore.js';

test('a gift message is trimmed, folded and capped at 80 characters', () => {
  assert.equal(sanitizeGiftMessage('  გამარჯობა   მეგობარო \n\t'), 'გამარჯობა მეგობარო');
  assert.equal(sanitizeGiftMessage(null), '');
  assert.equal(sanitizeGiftMessage('a\u0000b‮c'), 'a b c');
  const long = sanitizeGiftMessage('ა'.repeat(300));
  assert.equal(Array.from(long).length, GIFT_MESSAGE_MAX);
});

test('an emoji at the cut is not split in half', () => {
  const s = sanitizeGiftMessage('x'.repeat(79) + '🎁🎁');
  assert.equal(Array.from(s).length, GIFT_MESSAGE_MAX);
  assert.ok(s.endsWith('🎁'));
  assert.ok(!/[\ud800-\udbff]$/.test(s), 'no lone surrogate');
});

test('the limiter allows 20 a minute per sender and forgets after the window', () => {
  const l = createGiftLimiter();
  const t0 = 1_000_000;
  for (let i = 0; i < GIFT_SEND_PER_MIN; i++) assert.equal(l.take('a', t0 + i), true);
  assert.equal(l.take('a', t0 + 100), false, 'the 21st is refused');
  assert.equal(l.take('b', t0 + 100), true, 'another sender is unaffected');
  assert.equal(l.take('a', t0 + 60_001 + GIFT_SEND_PER_MIN), true, 'a minute later the window has slid');
});

test('who sees the sender of an anonymous gift: the recipient and staff, nobody else', () => {
  const row = { anonymous: true, toUser: 'r', fromUser: 's', senderName: 'Sender', senderAvatar: '😎', senderAvatarUrl: null };
  assert.equal(canSeeSender(row, 'r', false), true);
  assert.equal(canSeeSender(row, 'x', true), true);
  assert.equal(canSeeSender(row, 'x', false), false);
  assert.equal(canSeeSender(row, 's', false), false, 'not even the sender sees their own name on the public wall');
  assert.equal(canSeeSender(row, null, false), false);
  assert.deepEqual(senderFor(row, 'x', false), ANON_SENDER);
  assert.equal(senderFor(row, 'x', false).senderId, null, 'the id is masked too, not just the name');
  assert.equal(senderFor(row, 'r', false).senderName, 'Sender');
  assert.equal(senderFor({ ...row, anonymous: false }, 'x', false).senderName, 'Sender');
});

test('listing: sealed never, hidden only for the owner', () => {
  const opened = { openedAt: 5, hidden: false, toUser: 'r' };
  assert.equal(isListedFor(opened, 'x'), true);
  assert.equal(isListedFor(opened, null), true);
  assert.equal(isListedFor({ ...opened, openedAt: null }, 'r'), false, 'sealed is not displayed even to its owner');
  assert.equal(isListedFor({ ...opened, hidden: true }, 'x'), false);
  assert.equal(isListedFor({ ...opened, hidden: true }, null), false);
  assert.equal(isListedFor({ ...opened, hidden: true }, 'r'), true, 'the owner still sees what they hid');
});

test('who may send to whom', () => {
  assert.equal(checkSendParties('a', 'b').ok, true);
  assert.equal(checkSendParties('a', 'a').ok, false);
  assert.equal(checkSendParties(null, 'b').ok, false);
  assert.equal(checkSendParties('a', '').ok, false);
  assert.equal(checkSendParties('a', 'bot_3').ok, false);
  assert.equal(checkSendParties('a', 'lkbot_1').ok, false);
});

test('the announcement never carries a gift: only the sender, or nobody when anonymous', () => {
  assert.equal(giftAnnouncement('Alice', false), 'შენ მიიღე საჩუქარი 🎁 — Alice');
  assert.equal(giftAnnouncement('Alice', true), GIFT_NOTE_ANON);
  assert.equal(GIFT_NOTE_ANON, 'ვიღაცამ გამოგიგზავნა საჩუქარი 🎁');
  const named = giftPushPayload('Alice', false);
  assert.equal(named.title, '🎁 საჩუქარი');
  assert.ok(named.body.includes('Alice'));
  const anon = giftPushPayload('Alice', true);
  assert.equal(JSON.stringify(anon).includes('Alice'), false, 'anonymous push names nobody');
});

test('rankContacts: recent and frequent first; self, bots and repeats dropped; capped', () => {
  const now = 1_000_000_000_000; const day = 86_400_000;
  const out = rankContacts([
    { id: 'old', at: now - 200 * day, weight: 4 },
    { id: 'recent', at: now - day, weight: 1 },
    { id: 'often', at: now - 3 * day, weight: 3 }, { id: 'often', at: now - 4 * day, weight: 3 },
    { id: 'me', at: now, weight: 9 }, { id: 'bot_7', at: now, weight: 9 }, { id: 'lkbot1', at: now, weight: 9 },
  ], 'me', now);
  assert.deepEqual(out, ['often', 'recent', 'old']);
  const many = Array.from({ length: 50 }, (_, i) => ({ id: `u${i}`, at: now - i * day, weight: 1 }));
  assert.equal(rankContacts(many, 'me', now).length, 30);
  assert.equal(rankContacts(many, 'me', now)[0], 'u0');
  assert.deepEqual(rankContacts([], 'me', now), []);
});

test('a gift image must be a png/jpeg/webp data URL or a link, never empty or an emoji', () => {
  for (const ok of ['data:image/png;base64,iVBORw0KGgo=', 'data:image/jpeg;base64,/9j/4AAQ', 'data:image/webp;base64,UklGRg==', 'https://x.test/a.png', '/uploads/a.webp'])
    assert.equal(isValidGiftImage(ok), true, ok);
  for (const bad of ['', '  ', '🎁', null, undefined, 5, 'data:text/html;base64,AAAA', 'data:image/svg+xml;base64,AAAA', 'javascript:alert(1)'])
    assert.equal(isValidGiftImage(bad as any), false, String(bad));
});
