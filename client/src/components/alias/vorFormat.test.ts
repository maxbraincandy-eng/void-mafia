import { test } from 'node:test';
import { strict as assert } from 'assert';
import { fmtPts, fmtDelta, nextMark } from './vorFormat.js';

test('half points are shown as ½', () => {
  assert.equal(fmtPts(0), '0'); assert.equal(fmtPts(1), '1'); assert.equal(fmtPts(0.5), '½'); assert.equal(fmtPts(2.5), '2½'); assert.equal(fmtPts(30), '30');
  assert.equal(fmtPts(-1), '−1'); assert.equal(fmtPts(-0.5), '−½');
});

test('a turn\'s change is signed', () => {
  assert.equal(fmtDelta(3), '+3'); assert.equal(fmtDelta(0.5), '+½'); assert.equal(fmtDelta(-2), '−2'); assert.equal(fmtDelta(0), '0');
});

test('one tap on a word goes ✓ → ½ → ✗ → ✓', () => {
  assert.equal(nextMark('ok'), 'half'); assert.equal(nextMark('half'), 'skip'); assert.equal(nextMark('skip'), 'ok');
});
