/**
 * The owner's stealth, as every table asks about it.
 *
 *   npx tsx --test src/lib/stealth.test.ts
 */

import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

import {
  setInvisible, isInvisible, setGhost, isGhost, visibleWatchers, bindStealthIo, isHiddenSocket, visibleSocketIds, _resetStealthForTests,
} from './stealth.js';

beforeEach(() => _resetStealthForTests());

test('nobody is invisible until the owner says so, and nobody who is not an account can be', () => {
  assert.equal(isInvisible('owner'), false);
  assert.equal(isInvisible(null), false);
  assert.equal(isInvisible(undefined), false);
  assert.equal(isInvisible(''), false);
  setInvisible('owner', true);
  assert.equal(isInvisible('owner'), true);
  assert.equal(isInvisible('somebody_else'), false, 'the switch of one person hid another');
  setInvisible('owner', false);
  assert.equal(isInvisible('owner'), false);
});

test('ghost mode forces invisible on; turning ghost off leaves invisible as it was', () => {
  setGhost('owner', true);
  assert.equal(isGhost('owner'), true);
  assert.equal(isInvisible('owner'), true, 'ghost did not imply invisible');
  setGhost('owner', false);
  assert.equal(isGhost('owner'), false);
  assert.equal(isInvisible('owner'), true, 'turning ghost off switched invisible off too');
  assert.equal(isGhost(null), false);
});

test('a watcher in stealth is left out of what the others are shown — and only they', () => {
  const watchers = [{ userId: 'a', nickname: 'A' }, { userId: 'owner', nickname: 'Owner' }, { userId: 'b', nickname: 'B' }];
  assert.deepEqual(visibleWatchers(watchers).map(w => w.userId), ['a', 'owner', 'b']);
  setInvisible('owner', true);
  assert.deepEqual(visibleWatchers(watchers).map(w => w.userId), ['a', 'b']);
  assert.equal(watchers.length, 3, 'the list itself was changed — the table still has to serve them');
  setInvisible('owner', false);
  assert.equal(visibleWatchers(watchers).length, 3, 'visible again when stealth is off');
});

test('sockets are traced back to their owner when asked, so a toggle needs no bookkeeping', () => {
  const sockets = new Map<string, { data: { profileId: string | null } }>([
    ['s1', { data: { profileId: 'a' } }], ['s2', { data: { profileId: 'owner' } }], ['s3', { data: { profileId: null } }],
  ]);
  bindStealthIo({ sockets: { sockets } });
  assert.deepEqual(visibleSocketIds(['s1', 's2', 's3', 'gone']), ['s1', 's2', 's3', 'gone']);
  setInvisible('owner', true);
  assert.equal(isHiddenSocket('s2'), true);
  assert.equal(isHiddenSocket('s1'), false);
  assert.equal(isHiddenSocket('s3'), false, 'a guest was hidden');
  assert.equal(isHiddenSocket('gone'), false, 'a socket that is not there was hidden');
  assert.deepEqual(visibleSocketIds(['s1', 's2', 's3', 'gone']), ['s1', 's3', 'gone']);
  setInvisible('owner', false);
  assert.deepEqual(visibleSocketIds(['s2']), ['s2']);
});

test('with no socket server handed over, nothing is hidden by socket (a test, or a start-up that has not got that far)', () => {
  setInvisible('owner', true);
  assert.equal(isHiddenSocket('s2'), false);
  assert.deepEqual(visibleSocketIds(['s1', 's2']), ['s1', 's2']);
});
