import { test } from 'node:test';
import { strict as assert } from 'assert';
import { fromTbilisi, newYearOffered, tbilisiInputs, whenKa } from './scheduleTime';

const MIDNIGHT = Date.parse('2026-12-31T20:00:00Z');

test('the form is in Tbilisi time whatever the phone says', () => {
  assert.equal(fromTbilisi('2027-01-01', '00:00'), MIDNIGHT);
  assert.deepEqual(tbilisiInputs(MIDNIGHT), { date: '2027-01-01', time: '00:00' });
  assert.ok(Number.isNaN(fromTbilisi('', '10:00')));
  assert.ok(Number.isNaN(fromTbilisi('2027-01-01', '')));
});

test('when, in words', () => {
  assert.equal(whenKa(MIDNIGHT, Date.parse('2026-12-24T12:00:00Z')), '1 იანვარი, 00:00');
});

test('the New Year preset is there until midnight', () => {
  assert.equal(newYearOffered(Date.parse('2026-12-24T12:00:00Z')), true);
  assert.equal(newYearOffered(MIDNIGHT), false);
  assert.equal(newYearOffered(Date.parse('2026-10-01T00:00:00Z')), false);
});
