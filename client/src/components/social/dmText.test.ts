import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agoLong, classifyPreview, clock, dateTime, dayLabel, filterConversations, listTime, seenAgo } from './dmText.ts';

const now = new Date(2026, 11, 23, 15, 0).getTime();
const ago = (ms: number) => now - ms;

test('times are Georgian and 24-hour', () => {
  assert.equal(clock(new Date(2026, 11, 23, 13, 57).getTime()), '13:57');
  assert.equal(listTime(ago(10_000), 'ka', now), 'ახლა');
  assert.equal(listTime(ago(5 * 60_000), 'ka', now), '5 წთ');
  assert.equal(listTime(ago(3 * 3600_000), 'ka', now), '3 სთ');
  assert.equal(listTime(new Date(2026, 11, 22, 23, 0).getTime(), 'ka', now), 'გუშინ');
  assert.equal(listTime(new Date(2026, 11, 12, 10, 0).getTime(), 'ka', now), '12 დეკ');
  assert.equal(listTime(new Date(2025, 11, 12, 10, 0).getTime(), 'ka', now), '12 დეკ 2025');
  assert.equal(seenAgo(ago(2 * 86_400_000), 'ka', now), '2 დღის წინ');
  assert.equal(dayLabel(now, 'ka', now), 'დღეს');
  assert.equal(dayLabel(new Date(2026, 11, 21, 9, 0).getTime(), 'ka', now), 'ორშაბათი, 21 დეკემბერი');
  assert.equal(dayLabel(new Date(2026, 11, 1, 9, 0).getTime(), 'ka', now), '1 დეკემბერი');
});

test('server and client previews are recognised', () => {
  for (const s of ['🎙 Voice message', '🎭 Voice message', '🎙 ხმოვანი მესიჯი']) assert.equal(classifyPreview(s, 'ka').kind, 'voice', s);
  assert.equal(classifyPreview('🖼 სურათი', 'ka').kind, 'photo');
  assert.equal(classifyPreview('✨ GIF', 'ka').kind, 'gif');
  assert.equal(classifyPreview('📸 ერთჯერადი ფოტო', 'ka').kind, 'viewOnce');
  assert.equal(classifyPreview('🎩 სტიკერი', 'ka').kind, 'sticker');
  assert.equal(classifyPreview('ჩემი სტიკერი', 'ka').kind, 'text');
  assert.equal(classifyPreview('🎮 მოწვევა თამაშში', 'ka').kind, 'invite');
  assert.deepEqual(classifyPreview('📹 გამოტოვებული ვიდეო ზარი', 'ka'), { kind: 'videoCall', text: 'გამოტოვებული ვიდეო ზარი', missed: true });
  assert.equal(classifyPreview('📸 სთორის პასუხი', 'ka').kind, 'story');
});

test('filter: newest first, unread only, by name or line', () => {
  const rows = [
    { otherUsername: 'Nino', lastMessage: '🖼 სურათი', lastMessageAt: 1, createdAt: 0, unread: false },
    { otherUsername: 'გიო', lastMessage: 'საღამოს', lastMessageAt: 5, createdAt: 0, unread: true },
  ];
  const u = (c: (typeof rows)[number]) => c.unread;
  assert.deepEqual(filterConversations(rows, '', false, u, 'ka').map(r => r.otherUsername), ['გიო', 'Nino']);
  assert.deepEqual(filterConversations(rows, '', true, u, 'ka').map(r => r.otherUsername), ['გიო']);
  assert.deepEqual(filterConversations(rows, 'nin', false, u, 'ka').map(r => r.otherUsername), ['Nino']);
  assert.deepEqual(filterConversations(rows, 'ფოტო', false, u, 'ka').map(r => r.otherUsername), ['Nino']);
});

test('voidgram times are spelled out', () => {
  assert.equal(agoLong(ago(10_000), 'ka', now), 'ახლახან');
  assert.equal(agoLong(ago(5 * 60_000), 'ka', now), '5 წუთის წინ');
  assert.equal(agoLong(ago(16 * 3600_000), 'ka', now), '16 საათის წინ');
  assert.equal(agoLong(ago(86_400_000), 'ka', now), '1 დღის წინ');
  assert.equal(agoLong(new Date(2026, 9, 1, 12, 0).getTime(), 'ka', now), '1 ოქტ');
  assert.equal(dateTime(new Date(2026, 11, 27, 20, 0).getTime(), 'ka', now), '27 დეკემბერი, 20:00');
});
