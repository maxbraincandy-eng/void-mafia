import { test } from 'node:test';
import { strict as assert } from 'assert';
import { clipName, shareLayout, SHARE_MAX_REST, SHARE_NAME_MAX, SHARE_W, SHARE_H, type ShareRow } from './shareResults';
import { GAME_GUIDES } from '../components/ui/gameGuides';

const rows = (n: number): ShareRow[] => Array.from({ length: n }, (_, i) => ({ name: `P${i + 1}`, place: i + 1, score: 10 - i }));

test('the picture is 1080x1350', () => { assert.equal(SHARE_W, 1080); assert.equal(SHARE_H, 1350); });

test('the podium is 2nd, 1st, 3rd with the winner tallest', () => {
  const { podium } = shareLayout(rows(5));
  assert.deepEqual(podium.map(s => s.row.place), [2, 1, 3]);
  const h = (p: number) => podium.find(s => s.row.place === p)!.h;
  assert.ok(h(1) > h(2) && h(2) > h(3));
});

test('the rest is capped and the overflow is counted', () => {
  const l = shareLayout(rows(20));
  assert.equal(l.rest.length, SHARE_MAX_REST);
  assert.equal(l.more, 20 - 3 - SHARE_MAX_REST);
  assert.equal(shareLayout(rows(2)).podium.length, 2);
  assert.equal(shareLayout([]).podium.length, 0);
});

test('names are clipped by characters, not bytes', () => {
  assert.equal(clipName('  Ana  '), 'Ana');
  const long = 'ა'.repeat(40);
  assert.equal(Array.from(clipName(long)).length, SHARE_NAME_MAX);
  assert.ok(clipName(long).endsWith('…'));
});

test('every guide has 3-4 short cards', () => {
  for (const [k, g] of Object.entries(GAME_GUIDES)) {
    assert.ok(g.cards.length >= 3 && g.cards.length <= 4, k);
    for (const c of g.cards) assert.ok(c.icon && c.text.length > 0 && c.text.length <= 110, `${k}: ${c.text}`);
  }
});
