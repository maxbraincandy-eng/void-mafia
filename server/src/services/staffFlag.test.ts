import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shapeStaffFlag, shapeShine } from './playerService.js';

test('shapeStaffFlag exposes admin, owner and senior moderator (black name)', () => {
  assert.equal(shapeStaffFlag('senior_moderator'), 'sr');
  assert.equal(shapeStaffFlag('admin'), 'admin');
  assert.equal(shapeStaffFlag('owner'), 'owner');
  for (const v of ['moderator', null, undefined, '', 'ADMIN', 5]) assert.equal(shapeStaffFlag(v), null);
});

test('only an owner has a moving name, and only in the two offered colours', () => {
  assert.equal(shapeShine('owner', 'blue'), 'blue');
  assert.equal(shapeShine('owner', 'gold'), 'gold');
  assert.equal(shapeShine('owner', 'red'), null);
  assert.equal(shapeShine('owner', null), null);
  for (const level of ['admin', 'senior_moderator', 'moderator', 'none', null]) assert.equal(shapeShine(level, 'blue'), null, String(level));
});
