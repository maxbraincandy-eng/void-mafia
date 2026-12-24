import { test } from 'node:test';
import { strict as assert } from 'assert';
import { whenShort, whenLong, until, elapsed, isSoon, fromParts, daysAhead } from './format';

const now = new Date(2026, 11, 24, 12, 0).getTime();
test('today, tomorrow and later, in Georgian', () => {
  assert.equal(whenShort(new Date(2026, 11, 24, 20, 0).getTime(), 'ka', now), 'დღეს 20:00');
  assert.equal(whenShort(new Date(2026, 11, 25, 9, 5).getTime(), 'ka', now), 'ხვალ 09:05');
  assert.equal(whenShort(new Date(2026, 11, 31, 20, 0).getTime(), 'ka', now), '31 დეკემბერი 20:00');
  assert.equal(whenLong(new Date(2026, 11, 24, 20, 0).getTime(), 'ka'), 'ხუთშაბათი, 24 დეკემბერი, 20:00');
});
test('countdown, elapsed, highlight, the form’s wheels', () => {
  assert.equal(until(now + 25 * 60_000, 'ka', now), '25 წუთში');
  assert.equal(until(now + 3.5 * 3_600_000, 'ka', now), '3 საათში');
  assert.equal(until(now - 1, 'ka', now), '');
  assert.equal(elapsed(3_729_000), '1:02:09');
  assert.equal(isSoon(now + 23 * 3_600_000, now), true);
  assert.equal(isSoon(now + 25 * 3_600_000, now), false);
  const at = fromParts(2, 20, 30, now);
  assert.equal(daysAhead(at, now), 2);
  assert.equal(new Date(at).getHours(), 20);
});
