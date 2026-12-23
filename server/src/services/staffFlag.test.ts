import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeStaffFlag } from './playerService.js';

test('shapeStaffFlag exposes admin, owner and senior moderator (black name)', () => {
  assert.equal(shapeStaffFlag('senior_moderator'), 'sr');
  assert.equal(shapeStaffFlag('admin'), 'admin');
  assert.equal(shapeStaffFlag('owner'), 'owner');
  for (const v of ['moderator', null, undefined, '', 'ADMIN', 5]) assert.equal(shapeStaffFlag(v), null);
});
