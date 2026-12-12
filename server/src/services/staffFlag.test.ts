import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeStaffFlag } from './playerService.js';

test('shapeStaffFlag exposes only admin and owner', () => {
  assert.equal(shapeStaffFlag('admin'), 'admin');
  assert.equal(shapeStaffFlag('owner'), 'owner');
  for (const v of ['moderator', 'senior_moderator', null, undefined, '', 'ADMIN', 5]) assert.equal(shapeStaffFlag(v), null);
});
