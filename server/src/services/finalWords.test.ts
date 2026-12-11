import { test } from 'node:test';
import { strict as assert } from 'assert';
import { createRoom } from './roomService.js';
import { setPhase } from './gameService.js';

test('final words last a full minute (90 s with the extended-final-words event)', () => {
  const room = createRoom('fw1', 'P0', null);
  setPhase(room, 'final_words');
  assert.equal(room.timer, 60);
  assert.equal(room.maxTimer, 60);
});
