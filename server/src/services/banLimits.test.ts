import { test } from 'node:test';
import assert from 'node:assert/strict';
import { banRefusal } from './modQuickCore.js';

test('every ban door keeps the role limits', () => {
  assert.ok(banRefusal(null, 60));
  assert.ok(banRefusal('moderator', 60));
  assert.equal(banRefusal('senior_moderator', 86_400), null);
  assert.ok(banRefusal('senior_moderator', 86_401));
  assert.equal(banRefusal('admin', 7 * 86_400), null);
  assert.ok(banRefusal('admin', 7 * 86_400 + 1));
  assert.equal(banRefusal('owner', 365 * 86_400), null);
  assert.ok(banRefusal('owner', 400 * 86_400));
  for (const bad of [NaN, Infinity, '3600', undefined, 0, -5]) assert.ok(banRefusal('admin', bad), String(bad));
  // „permanent“ (the feed's 0) is the owner's alone
  assert.equal(banRefusal('owner', 0, true), null);
  assert.ok(banRefusal('admin', 0, true));
});
