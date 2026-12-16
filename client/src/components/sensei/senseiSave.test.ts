/**
 * სენსეის კუჭები — what is remembered, and that it is remembered honestly.
 *
 *   npx tsx --test src/components/sensei/senseiSave.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { freshSave, parseSave, applyResult, earned, grant, formatTime, type Save, type Result } from './senseiSave.js';
import { ACHIEVEMENTS } from './senseiText.js';
import { LEVEL_COUNT, TOTAL_LEVELS } from './senseiLevels.js';

const result = (o: Partial<Result> = {}): Result => ({ kuchebi: 50, gold: 1, secrets: 1, time: 100, capKept: false, boss: null, legendary: false, ...o });

test('nothing stored, or nonsense stored, is a fresh game', () => {
  assert.deepEqual(parseSave(null), freshSave());
  assert.deepEqual(parseSave('not json'), freshSave());
  assert.deepEqual(parseSave('{"v":2}'), freshSave());
  assert.deepEqual(parseSave('[]'), freshSave());
  assert.deepEqual(parseSave('null'), freshSave());
});

test('a save survives being written and read, and cannot be made to claim more than the game allows', () => {
  const s = freshSave();
  applyResult(s, 0, result());
  s.achievements = ['first']; s.seenOpening = true; s.sound = false;
  const back = parseSave(JSON.stringify(s));
  assert.deepEqual(back, s);
  const lie = parseSave(JSON.stringify({ ...s, unlocked: 999, total: -5, achievements: ['first', 'nonsense'], records: { '9-9': { kuchebi: 1 }, '1-1': { kuchebi: 'many' } }, bosses: ['soup', 'dragon'] }));
  assert.equal(lie.unlocked, TOTAL_LEVELS - 1);
  assert.equal(lie.total, 0);
  assert.deepEqual(lie.achievements, ['first']);
  assert.deepEqual(Object.keys(lie.records), ['1-1']);
  assert.equal(lie.records['1-1']!.kuchebi, 0);
  assert.deepEqual(lie.bosses, ['soup']);
});

test('finishing a level adds what was eaten, opens the next one, and keeps the best of each', () => {
  const s = freshSave();
  applyResult(s, 0, result({ kuchebi: 40, time: 120 }));
  assert.equal(s.total, 40);
  assert.equal(s.unlocked, 1);
  applyResult(s, 0, result({ kuchebi: 60, time: 90, capKept: true }));
  assert.equal(s.total, 60, 'the 40 eaten before were counted again');
  assert.equal(s.unlocked, 1, 'going back opened a further level');
  assert.equal(s.records['1-1']!.kuchebi, 60);
  assert.equal(s.records['1-1']!.time, 90);
  assert.equal(s.records['1-1']!.capKept, true);
  applyResult(s, 0, result({ kuchebi: 10, time: 300, capKept: false }));
  assert.equal(s.records['1-1']!.kuchebi, 60, 'a worse run replaced the best');
  assert.equal(s.records['1-1']!.time, 90);
  assert.equal(s.records['1-1']!.capKept, true, 'the cap he kept once he kept');
  assert.equal(s.total, 60, 'a worse run added kuchebi');
  applyResult(s, TOTAL_LEVELS - 1, result());
  assert.equal(s.unlocked, TOTAL_LEVELS - 1, 'a level past the last was opened');
});

test('a boss, once beaten, is beaten for good', () => {
  const s = freshSave();
  applyResult(s, 5, result({ boss: 'soup' }));
  applyResult(s, 5, result({ boss: 'soup' }));
  assert.deepEqual(s.bosses, ['soup']);
});

test('achievements are given when they are earned — including for what is being eaten right now — and only once', () => {
  const s = freshSave();
  assert.deepEqual(grant(s, { kuchebi: 0 }), []);
  assert.deepEqual(grant(s, { kuchebi: 1 }), ['first']);
  assert.deepEqual(grant(s, { kuchebi: 1 }), [], 'given twice');
  s.total = 480;
  assert.deepEqual(grant(s, { kuchebi: 30 }).sort(), ['abilities', 'eat100', 'eat500']);
  s.gold = 5; s.secrets = 1; s.thiefCaught = true; s.hatlessFlag = true; s.deaths = 10; s.capTaps = 5; s.konami = true;
  assert.deepEqual(grant(s).sort(), ['cap5', 'die10', 'gold', 'gold5', 'hatless', 'konami', 'secret', 'thief']);
});

test('keeping the cap for a whole level, and finishing the first world, are noticed', () => {
  const s = freshSave();
  applyResult(s, 0, result({ capKept: true }));
  assert.ok(grant(s).includes('capkeeper'));
  applyResult(s, 2, result());
  assert.ok(grant(s).includes('world1'));
});

test('the last boss only counts once the legendary kuchi has been eaten', () => {
  const s = freshSave();
  applyResult(s, 14, result({ boss: 'chef', legendary: false }));
  assert.ok(!earned(s).includes('chef'));
  applyResult(s, 14, result({ boss: 'chef', legendary: true }));
  assert.ok(earned(s).includes('chef'));
});

test('every achievement there is can be earned', () => {
  const s: Save = {
    ...freshSave(), total: 2000, deaths: 20, gold: 9, secrets: 4, thiefCaught: true, hatlessFlag: true, capTaps: 9, konami: true, together: 1,
    bosses: ['soup', 'guardian', 'dough', 'chef', 'naz'], legendary: true,
    records: {
      '1-1': { kuchebi: 1, gold: 0, secrets: 0, time: 1, capKept: true }, '1-3': { kuchebi: 1, gold: 0, secrets: 0, time: 1, capKept: false },
      ...Object.fromEntries(['6-1', '6-2', '6-3', '7-1', '7-2', '7-3'].map(id => [id, { kuchebi: 1, gold: 0, secrets: 0, time: 1, capKept: false }])),
    },
  };
  assert.deepEqual(earned(s).sort(), ACHIEVEMENTS.map(a => a.id).sort());
});

test('a level played by two keeps the medals apart from the kuchebi, and counts toward the abilities and a trophy of its own', () => {
  const s = freshSave();
  applyResult(s, 0, { kuchebi: 0, medals: 40, gold: 1, secrets: 0, time: 80, capKept: true, boss: null, legendary: false, together: true });
  assert.equal(s.total, 0, 'a medal was counted as a kuchi');
  assert.equal(s.medals, 40);
  assert.equal(s.together, 1);
  assert.equal(s.unlocked, 1);
  assert.ok(earned(s).includes('together'));
  assert.ok(!earned(freshSave()).includes('together'));
  // read back, the medals are still there; and an old save without them reads as none
  assert.equal(parseSave(JSON.stringify(s)).medals, 40);
  assert.equal(parseSave(JSON.stringify({ v: 1, total: 5 })).medals, 0);
  assert.equal(parseSave(JSON.stringify({ v: 1, medals: -3, together: 'x' })).medals, 0);
  // eaten and taken together open every ability
  const t = freshSave(); t.total = 100; t.medals = 70;
  assert.ok(earned(t).includes('abilities'));
});

test('times read as minutes and seconds', () => {
  assert.equal(formatTime(0), '0:00');
  assert.equal(formatTime(65), '1:05');
  assert.equal(formatTime(600), '10:00');
});

test('a level played again does not feed the totals twice, and never gives a prize twice', () => {
  const s = freshSave();
  applyResult(s, 3, result({ kuchebi: 50 }));
  const first = grant(s);
  assert.ok(first.includes('first'));
  const before = { total: s.total, ach: [...s.achievements], unlocked: s.unlocked };
  for (let i = 0; i < 5; i++) applyResult(s, 3, result({ kuchebi: 50 }));
  assert.equal(s.total, before.total, 'the same fifty kuchebi, five more times');
  assert.deepEqual(grant(s), [], 'a prize was handed out again');
  assert.deepEqual(s.achievements, before.ach);
  assert.equal(s.unlocked, before.unlocked, 'playing an old level opened a new one');
  // a better run counts only what is more
  applyResult(s, 3, result({ kuchebi: 58 }));
  assert.equal(s.total, 58);
});

test('Naz, once beaten, is the wolf-hunter for good, and the two bright worlds make a happy ending', () => {
  const s = freshSave();
  assert.ok(!earned(s).includes('wolf'));
  applyResult(s, 20, result({ boss: 'naz' }));
  assert.deepEqual(s.bosses, ['naz']);
  assert.ok(earned(s).includes('wolf'));
  assert.ok(!earned(s).includes('bonus'), 'one stage is not both worlds');
  for (let i = 15; i < 21; i++) applyResult(s, i, result());
  assert.ok(earned(s).includes('bonus'));
  const back = parseSave(JSON.stringify(s));
  assert.deepEqual(back.bosses, ['naz']);
  assert.equal(back.records['7-3']!.kuchebi, s.records['7-3']!.kuchebi);
  assert.deepEqual(parseSave(JSON.stringify({ ...s, bosses: ['naz', 'wolf'], seenWorlds: [6, 7, 8] })).seenWorlds, [6, 7]);
});

test('somebody who finished the story before the bright worlds existed finds them open', () => {
  const old = { v: 1, unlocked: 14, total: 900, records: { '5-3': { kuchebi: 40, gold: 0, secrets: 0, time: 200, capKept: false } } };
  assert.equal(parseSave(JSON.stringify(old)).unlocked, LEVEL_COUNT);
  const not = { v: 1, unlocked: 14, total: 900, records: {} };
  assert.equal(parseSave(JSON.stringify(not)).unlocked, 14);
});
