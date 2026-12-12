import { test } from 'node:test';
import { strict as assert } from 'assert';
import { LEADERBOARD_PRIZES } from './communityService.js';

test('weekly prizes: 500/400/300 for the podium, 100 for places 4–10', () => {
  assert.deepEqual(LEADERBOARD_PRIZES, [500, 400, 300, 100, 100, 100, 100, 100, 100, 100]);
});
