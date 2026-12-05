/**
 * თოკო და ქაშაყუნები — what is remembered, and what is earned.
 *
 *   npx tsx --test src/components/toko/tokoSave.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { freshSave, parseSave, applyRun, earned, grant } from './tokoSave.js';
import { ACHIEVEMENTS } from './tokoText.js';
import { FISH_IDS } from './tokoTypes.js';

test('a new book is empty, and reads back as it was written', () => {
  const s = freshSave();
  assert.equal(s.total, 0);
  applyRun(s, { score: 120, caught: { common: 4, golden: 1 }, junk: { shoe: 1 }, bestCombo: 3, perfects: 2 });
  assert.equal(s.total, 5);
  assert.equal(s.sessions, 1);
  const back = parseSave(JSON.stringify(s));
  assert.deepEqual(back, s);
});

test('a day goes in the book: the best is kept, the totals add up', () => {
  const s = freshSave();
  applyRun(s, { score: 300, caught: { common: 10 }, junk: {}, bestCombo: 6, perfects: 1 });
  applyRun(s, { score: 120, caught: { small: 3, shiny: 2 }, junk: { bottle: 2 }, bestCombo: 2, perfects: 0 });
  assert.equal(s.best, 300, 'a worse day replaced the best');
  assert.equal(s.bestCombo, 6);
  assert.equal(s.total, 15);
  assert.equal(s.caught.common, 10);
  assert.equal(s.caught.small, 3);
  assert.equal(s.junk.bottle, 2);
  assert.equal(s.sessions, 2);
});

test('what is read back is believed no more than it can be checked', () => {
  assert.deepEqual(parseSave(null), freshSave());
  assert.deepEqual(parseSave('not json'), freshSave());
  assert.deepEqual(parseSave(JSON.stringify({ v: 2, best: 5 })), freshSave());
  const s = parseSave(JSON.stringify({ v: 1, best: -5, bestCombo: 'x', caught: { common: 7, zzz: 99, golden: -1 }, junk: { shoe: 2.9 }, achievements: ['first', 'nonsense', 4], sound: 'yes', music: false }));
  assert.equal(s.best, 0);
  assert.equal(s.bestCombo, 0);
  assert.equal(s.caught.common, 7);
  assert.equal(s.caught.golden, 0);
  assert.equal(s.junk.shoe, 2);
  assert.equal(s.total, 7, 'the total is what the fish add up to, not what is claimed');
  assert.deepEqual(s.achievements, ['first']);
  assert.equal(s.sound, null);
  assert.equal(s.music, false);
});

test('an achievement is given the moment it is earned, in the middle of a day, and only once', () => {
  const s = freshSave();
  assert.deepEqual(grant(s), []);
  assert.deepEqual(grant(s, { caught: { common: 1 } }), ['first']);
  assert.deepEqual(grant(s, { caught: { common: 1 } }), [], 'given twice');
  assert.ok(grant(s, { caught: { common: 10 } }).includes('ten'));
  assert.ok(earned(s, { combo: 5 }).includes('combo5'));
  assert.ok(!earned(s, { combo: 4 }).includes('combo5'));
  assert.ok(earned(s, { combo: 10 }).includes('combo10'));
  assert.ok(earned(s, { junk: { shoe: 1 } }).includes('shoe'));
  assert.ok(earned(s, { score: 500 }).includes('score500'));
  assert.ok(earned(s, { perfects: 1 }).includes('perfect'));
});

test('every achievement there is can be earned, and one for having caught every kind', () => {
  const s = freshSave();
  const caught = Object.fromEntries(FISH_IDS.map(id => [id, 100]));
  applyRun(s, { score: 900, caught, junk: { shoe: 1 }, bestCombo: 12, perfects: 3 });
  assert.deepEqual(earned(s).sort(), ACHIEVEMENTS.map(a => a.id).sort());
  const part = freshSave();
  applyRun(part, { score: 10, caught: { common: 3 }, junk: {}, bestCombo: 1, perfects: 0 });
  assert.ok(!earned(part).includes('allfish'));
});
