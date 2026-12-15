import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseFx } from './fxSettings';

test('fx settings parse with safe defaults', () => {
  assert.deepEqual(parseFx(null), { sound: true, vibration: true, volume: 0.6 });
  assert.deepEqual(parseFx('{bad'), { sound: true, vibration: true, volume: 0.6 });
  assert.deepEqual(parseFx('{"sound":false,"vibration":false,"volume":5}'), { sound: false, vibration: false, volume: 1 });
  assert.equal(parseFx('{"volume":"x"}').volume, 0.6);
});
