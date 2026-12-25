import test from 'node:test';
import assert from 'node:assert/strict';
import { byDay, byFlow, describeTx, goodsName, totals } from './coinText.ts';

const d = (description: string, type = 'grant') => describeTx({ type, description });

test('describeTx: every description the server writes is recognised', () => {
  const rows = [
    'Daily reward', 'Daily reward (+25% magnet)', 'Owner grant', 'Owner deduction', 'Purchased cosmetic: Neon City', 'Perk: Voice Mask',
    'Refund for tx abc', 'Sent gift: Red Rose → Nika', 'ეთერის საჩუქარი: ვარდი', 'ეთერის საჩუქრები (30 ქოინი)',
    'Profile completion bonus (avatar + banner)', 'Purchase google coins_100 (GPA.1)', 'Referral bonus — invited a new player',
    'Referral bonus — joined via invite link', 'Merge Evolution — Common Chest', 'Merge Evolution — ენერგიის შევსება', 'ლოგიკის გამოცდა',
    'ლოგიკის აკადემია', 'ტკბილეული თუ ხრიკი — კანფეტის გადაცვლა', 'ტკბილეული თუ ხრიკი — სეზონის #2 ადგილი', 'Weekly leaderboard #1 reward',
    'Clan League #3 — Wolves', 'King of Games 2026-11 #1', 'ლეველი 8 — ჯილდო',
  ];
  for (const r of rows) assert.notEqual(d(r).key, null, r);
  assert.deepEqual(d('Sent gift: Red Rose → Nika').params, { name: 'Red Rose', to: 'Nika' });
  assert.deepEqual(d('Clan League #3 — Wolves').params, { n: '3', name: 'Wolves' });
});

test('describeTx: an unknown note keeps its words and gets an icon from the type', () => {
  const t = d('for the tournament', 'gift_sent');
  assert.equal(t.key, null); assert.equal(t.raw, 'for the tournament'); assert.equal(t.icon, 'gift');
  assert.equal(d('').key, null);
});

test('goodsName: translated, English kept for en and for names we do not know', () => {
  assert.equal(goodsName('Voice Mask', 'ka'), 'ხმის მოდულატორი');
  assert.equal(goodsName('Voice Mask', 'en'), 'Voice Mask');
  assert.equal(goodsName('Something New', 'ka'), 'Something New');
});

test('totals, byFlow and byDay', () => {
  const at = (day: number, h: number) => new Date(2026, 11, day, h).getTime();
  const list = [{ amount: 50, createdAt: at(23, 20) }, { amount: -30, createdAt: at(23, 1) }, { amount: 10, createdAt: at(22, 23) }];
  assert.deepEqual(totals(list), { income: 60, expense: 30 });
  assert.equal(byFlow(list, 'out').length, 1); assert.equal(byFlow(list, 'in').length, 2); assert.equal(byFlow(list, 'all').length, 3);
  assert.deepEqual(byDay(list).map(g => g.rows.length), [2, 1]);
});
