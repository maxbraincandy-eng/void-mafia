import { test } from 'node:test';
import { strict as assert } from 'assert';
import { floorOf } from './courtFloor';

test('the floor: everybody outside speeches, the speakers in them, only the objector in a protest', () => {
  const r = { status: 'play' as const, phase: 'accuse' as const, speakers: ['a'], objection: null };
  assert.deepEqual(floorOf(r), ['a']);
  assert.deepEqual(floorOf({ ...r, objection: { by: 'b' } }), ['b']);
  assert.equal(floorOf({ ...r, phase: 'vote' }), null);
  assert.equal(floorOf({ ...r, status: 'lobby' }), null);
  assert.equal(floorOf(null), null);
});
