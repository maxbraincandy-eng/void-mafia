import { test } from 'node:test';
import { strict as assert } from 'assert';
import { LATE_MS, MIDNIGHT, dayParts, leftText, midnightStep } from './logic';

test('midnight is 00:00 in Tbilisi, whatever the phone\'s zone', () => {
  assert.equal(MIDNIGHT, Date.parse('2026-12-31T20:00:00Z'));
});

test('the fireworks wait for midnight, show once, and are not shown late', () => {
  assert.deepEqual(midnightStep(MIDNIGHT - 1000, false), { do: 'wait', ms: 1000 });
  assert.deepEqual(midnightStep(MIDNIGHT, false), { do: 'show' });
  assert.deepEqual(midnightStep(MIDNIGHT + LATE_MS - 1, false), { do: 'show' });
  assert.deepEqual(midnightStep(MIDNIGHT + LATE_MS, false), { do: 'nothing' });
  assert.deepEqual(midnightStep(MIDNIGHT, true), { do: 'nothing' });
});

test('what is left, in words', () => {
  assert.equal(leftText(30 * 60_000), '30:00');
  assert.equal(leftText(3_600_000 + 61_000), '01:01:01');
  assert.equal(leftText(999), '00:01');
  assert.equal(leftText(-5000), '00:00');
  assert.equal(leftText(2 * 86_400_000 + 3 * 3_600_000), '2 დღე 03 სთ');
  assert.deepEqual(dayParts('2026-12-31'), { n: 31, month: 'დეკ' });
  assert.deepEqual(dayParts('2027-01-05'), { n: 5, month: 'იან' });
});
