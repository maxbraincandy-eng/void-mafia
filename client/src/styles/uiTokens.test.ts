import test from 'node:test';
import assert from 'node:assert/strict';
import { tint, stepValue, groupNav, clampPct, friendlyError } from './uiTokens.ts';

test('tint: hex to hex+alpha, non-hex untouched', () => {
  assert.equal(tint('#4d9fff', 0.5), '#4d9fff80');
  assert.equal(tint('#abc', 1), '#aabbccff');
  assert.equal(tint('var(--x)', 0.3), 'var(--x)');
  assert.equal(tint('#000000', 7), '#000000ff');
});
test('stepValue: clamps and snaps', () => {
  assert.equal(stepValue(4, 1, 4, 12), 5);
  assert.equal(stepValue(12, 1, 4, 12), 12);
  assert.equal(stepValue(4, -1, 4, 12), 4);
  assert.equal(stepValue(7, 1, 4, 12, 2), 10);
  assert.equal(stepValue(NaN, 1, 2, 9), 3);
});
test('groupNav: wraps and handles Home/End', () => {
  assert.equal(groupNav(3, 2, 'ArrowRight'), 0);
  assert.equal(groupNav(3, 0, 'ArrowLeft'), 2);
  assert.equal(groupNav(3, 1, 'End'), 2);
  assert.equal(groupNav(3, 1, 'Home'), 0);
  assert.equal(groupNav(3, 1, 'a'), null);
  assert.equal(groupNav(0, 0, 'ArrowRight'), null);
});
test('clampPct', () => { assert.equal(clampPct(-5), 0); assert.equal(clampPct(140), 100); assert.equal(clampPct(NaN), 0); assert.equal(clampPct(42), 42); });
test('friendlyError: never leaks technical text', () => {
  assert.match(friendlyError(new Error('Failed to fetch')), /კავშირი/);
  assert.match(friendlyError('timeout of 5000ms'), /დიდხანს/);
  assert.equal(friendlyError('ოთახი სავსეა'), 'ოთახი სავსეა');
  assert.match(friendlyError(new Error('TypeError x is undefined')), /რაღაც არ გამოვიდა/);
  assert.match(friendlyError(undefined), /რაღაც არ გამოვიდა/);
});
