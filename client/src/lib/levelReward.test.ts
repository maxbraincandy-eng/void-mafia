import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeReward, nextRewardText, rewardCoinsText, rewardTitle } from './levelReward.ts';

test('the next level under your own level: coins from level 8, nothing to promise at the top', () => {
  assert.equal(nextRewardText(7, false), 'ლეველი 8 — ჯილდო: +100 ქოინი');
  assert.equal(nextRewardText(41, false), 'ლეველი 42 — ჯილდო: +100 ქოინი');
  assert.equal(nextRewardText(3, false), 'ლეველი 8-დან ყოველი ახალი ლეველი: +100 ქოინი');
  assert.equal(nextRewardText(100, true), null);
});

test('the popup words, and two rewards waiting behind a game become one', () => {
  assert.equal(`${rewardTitle(9)} ${rewardCoinsText(100)}`, 'ლეველი 9! +100 ქოინი');
  const a = mergeReward(null, { level: 8, coins: 100 });
  assert.deepEqual(mergeReward(a, { level: 10, coins: 200 }), { level: 10, coins: 300 });
});
