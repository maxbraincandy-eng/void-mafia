/**
 * სენსეის კუჭები — the menu of levels: what may be picked, what is finished, what is locked.
 *
 *   npx tsx --test src/components/sensei/senseiMenu.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { levelMenu, canPlay, stageStatus, stageInfo, continueIndex, isReplay, nextIndex, showsEnding, progress, isLevel } from './senseiMenu.js';
import { freshSave, applyResult, grant, parseSave, type Save, type Result } from './senseiSave.js';
import { TOTAL_LEVELS, LEVEL_COUNT, levelAt } from './senseiLevels.js';

const won = (o: Partial<Result> = {}): Result => ({ kuchebi: 10, gold: 0, secrets: 0, time: 100, capKept: false, boss: null, legendary: false, ...o });
/** Somebody who has finished the first `n` levels, one after the other, the way the game lets him. */
function played(n: number): Save {
  const s = freshSave();
  for (let i = 0; i < n; i++) applyResult(s, i, won({ kuchebi: 10 + i, time: 60 + i }));
  return s;
}

test('a new player has the first level open and every other one locked', () => {
  const s = freshSave();
  assert.equal(stageStatus(s, 0), 'open');
  for (let i = 1; i < TOTAL_LEVELS; i++) assert.equal(stageStatus(s, i), 'locked', `level ${i}`);
  assert.ok(canPlay(s, 0) && !canPlay(s, 1));
  assert.equal(continueIndex(s), 0);
  assert.deepEqual(progress(s), { done: 0, total: 21, storyDone: false, bonusOpen: false });
});

test('finishing a level opens the next one, and a finished one stays open to be played again', () => {
  const s = played(4);
  for (let i = 0; i < 4; i++) { assert.equal(stageStatus(s, i), 'done', `level ${i}`); assert.ok(canPlay(s, i)); assert.ok(isReplay(s, i)); }
  assert.equal(stageStatus(s, 4), 'open');
  assert.ok(!isReplay(s, 4));
  for (let i = 5; i < TOTAL_LEVELS; i++) assert.equal(stageStatus(s, i), 'locked');
  assert.equal(continueIndex(s), 4);
  assert.equal(progress(s).done, 4);
});

test('a level may be picked if and only if the one before it is finished (or it is the first, or it is done itself)', () => {
  for (const n of [0, 1, 7, 14, 15, 20, 21]) {
    const s = played(n);
    for (let i = 0; i < TOTAL_LEVELS; i++) {
      const mayBe = i === 0 || stageStatus(s, i - 1) === 'done' || stageStatus(s, i) === 'done';
      assert.equal(canPlay(s, i), mayBe, `after ${n} levels, ${i}`);
    }
  }
});

test('the menu lists seven worlds of three, the two last of them bright, each with what is remembered of its stages', () => {
  const s = played(6);
  const m = levelMenu(s);
  assert.equal(m.length, 7);
  assert.deepEqual(m.map(w => w.bonus), [false, false, false, false, false, true, true]);
  assert.ok(m.every(w => w.stages.length === 3 && w.stages.every((st, i) => st.stage === i + 1 && st.world === w.world)));
  assert.deepEqual(m.map(w => w.done), [3, 3, 0, 0, 0, 0, 0]);
  assert.deepEqual(m.map(w => w.playable), [3, 3, 1, 0, 0, 0, 0]);
  const first = m[0]!.stages[0]!;
  assert.equal(first.id, '1-1'); assert.equal(first.status, 'done');
  assert.equal(first.record!.kuchebi, 10); assert.equal(first.record!.time, 60);
  assert.equal(m[2]!.stages[1]!.record, null, 'something is remembered of a level never played');
  // the bosses are shown where they stand
  assert.deepEqual(m.flatMap(w => w.stages.filter(st => st.boss).map(st => [st.id, st.boss])), [['2-3', 'soup'], ['3-3', 'guardian'], ['4-3', 'dough'], ['5-3', 'chef'], ['7-3', 'naz']]);
  assert.ok(m[5]!.stages.every(st => st.bonus) && m[4]!.stages.every(st => !st.bonus));
});

test('the bright worlds open when the story is over, and not before', () => {
  const almost = played(LEVEL_COUNT - 1);
  assert.equal(stageStatus(almost, LEVEL_COUNT), 'locked');
  assert.equal(progress(almost).bonusOpen, false);
  const s = played(LEVEL_COUNT);
  assert.equal(stageStatus(s, LEVEL_COUNT), 'open');
  assert.equal(levelAt(LEVEL_COUNT).world, 6);
  assert.deepEqual(progress(s), { done: 15, total: 21, storyDone: true, bonusOpen: true });
  assert.equal(continueIndex(s), 15);
  // an old save that had finished the last boss has them open too
  const old = parseSave(JSON.stringify({ v: 1, unlocked: 14, records: { '5-3': { kuchebi: 1, gold: 0, secrets: 0, time: 9, capKept: false } } }));
  assert.equal(stageStatus(old, 15), 'open');
});

test('playing a finished level again keeps every record, opens nothing new, and gives no prize twice', () => {
  const s = played(8);
  grant(s);
  const snap = JSON.stringify(s);
  // run level 3 again, worse than before and with less time
  applyResult(s, 2, won({ kuchebi: 1, time: 999 }));
  assert.equal(s.records['1-3']!.kuchebi, 12, 'a worse run replaced the best');
  assert.equal(s.records['1-3']!.time, 62);
  assert.equal(s.unlocked, 8, 'an old level opened a new one');
  assert.equal(s.total, JSON.parse(snap).total);
  assert.deepEqual(grant(s), []);
  assert.deepEqual(progress(s), { done: 8, total: 21, storyDone: false, bonusOpen: false });
  // run it again, better: the record moves, and only the difference is added
  applyResult(s, 2, won({ kuchebi: 20, time: 40 }));
  assert.equal(s.records['1-3']!.kuchebi, 20); assert.equal(s.records['1-3']!.time, 40);
  assert.equal(s.total, JSON.parse(snap).total + 8);
});

test('going on from a level: the next one, and after the very last there is none', () => {
  assert.equal(nextIndex(0), 1);
  assert.equal(nextIndex(14), 15, 'the story hands over to the bright worlds');
  assert.equal(nextIndex(TOTAL_LEVELS - 2), TOTAL_LEVELS - 1);
  assert.equal(nextIndex(TOTAL_LEVELS - 1), null);
  assert.equal(nextIndex(-1), null);
});

test('the story\'s ending belongs to the first time its last boss falls', () => {
  assert.equal(showsEnding(14, false), true);
  assert.equal(showsEnding(14, true), false, 'the ending again, every time he comes back');
  assert.equal(showsEnding(13, false), false);
  assert.equal(showsEnding(20, false), false, 'the last bright stage is not the end of the story');
});

test('nothing outside the twenty-one can be picked or looked up', () => {
  const s = played(21);
  for (const bad of [-1, 21, 99, 2.5, NaN]) { assert.ok(!isLevel(bad), `${bad}`); assert.ok(!canPlay(s, bad), `${bad}`); assert.equal(stageStatus(s, bad), 'locked'); }
  assert.ok(isLevel(0) && isLevel(20));
  assert.equal(stageInfo(s, 20).id, '7-3');
  assert.deepEqual(progress(s), { done: 21, total: 21, storyDone: true, bonusOpen: true });
  assert.equal(continueIndex(s), 20);
});

test('a save cannot be made to open levels it has not earned, or to hide the ones it has', () => {
  const lie = parseSave(JSON.stringify({ v: 1, unlocked: 500, records: { '9-9': { kuchebi: 1 } } }));
  assert.equal(lie.unlocked, TOTAL_LEVELS - 1);
  assert.deepEqual(Object.keys(lie.records), []);
  const back = parseSave(JSON.stringify(played(10)));
  assert.deepEqual(levelMenu(back), levelMenu(played(10)));
});
