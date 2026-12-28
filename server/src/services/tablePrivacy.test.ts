import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  isListed, isMember, mayWatchByCode, setPrivacy, privacyView, markCreatePrivate, bornPrivate, CodeGuard, normalizeCode,
  CODE_TRIES, CODE_WINDOW_MS, type PrivacyTable,
} from './tablePrivacy.js';
import { setPrivateRoomsAllowed } from './tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

const table = (over: Partial<PrivacyTable> = {}): PrivacyTable =>
  ({ id: 't1', hostId: 'h', code: 'ABC123', players: [{ userId: 'h' }, { userId: 'p' }], spectators: [{ userId: 'w' }], ...over });

test('a table is listed unless it is private', () => {
  assert.equal(isListed({}), true);
  assert.equal(isListed({ isPrivate: false }), true);
  assert.equal(isListed({ isPrivate: true }), false);
});

test('members: players as a list or by id, watchers, a watch party\'s members', () => {
  assert.equal(isMember(table(), 'p'), true);
  assert.equal(isMember(table(), 'w'), true);
  assert.equal(isMember(table(), 'x'), false);
  assert.equal(isMember(table({ players: { a: {}, b: {} } }), 'a'), true);
  assert.equal(isMember(table({ players: {}, spectators: undefined, members: [{ userId: 'm' }] }), 'm'), true);
});

test('watching by code: open tables always, private ones for members or when the host allows it', () => {
  assert.equal(mayWatchByCode(table(), 'x'), true);
  assert.equal(mayWatchByCode(table({ isPrivate: true }), 'x'), false);
  assert.equal(mayWatchByCode(table({ isPrivate: true }), 'w'), true);
  assert.equal(mayWatchByCode(table({ isPrivate: true, allowWatch: true }), 'x'), true);
});

test('only the host switches a table, either way, and watching goes with privacy', () => {
  const m = table();
  assert.equal(setPrivacy(m, 'p', { isPrivate: true }), false);
  assert.equal(m.isPrivate, undefined);
  assert.equal(setPrivacy(m, 'h', { isPrivate: true }), true);
  assert.equal(m.isPrivate, true);
  assert.equal(setPrivacy(m, 'h', { allowWatch: true }), true);
  assert.equal(m.allowWatch, true);
  assert.equal(setPrivacy(m, 'h', { isPrivate: 'yes' as unknown as boolean }), true);   // not a boolean: ignored
  assert.equal(m.isPrivate, true);
  assert.equal(setPrivacy(m, 'h', { isPrivate: false }), true);
  assert.equal(m.isPrivate, false);
  assert.equal(m.allowWatch, false, 'a public table has nothing to allow');
});

test('what a member is told includes the code; allowWatch is only meaningful on a private table', () => {
  assert.deepEqual(privacyView(table({ isPrivate: true, allowWatch: true })), { id: 't1', isPrivate: true, allowWatch: true, code: 'ABC123' });
  assert.deepEqual(privacyView(table({ allowWatch: true })), { id: 't1', isPrivate: false, allowWatch: false, code: 'ABC123' });
});

test('a table is born private only for the host who asked, once, for the game they asked in', () => {
  const t = 1_000_000;
  assert.deepEqual(bornPrivate('lies', 'h', t), {});
  markCreatePrivate('lies', 'h', true, t);
  assert.deepEqual(bornPrivate('alias', 'h', t), {}, 'another game');
  assert.deepEqual(bornPrivate('lies', 'other', t), {}, 'another person');
  assert.deepEqual(bornPrivate('lies', 'h', t + 1), { isPrivate: true });
  assert.deepEqual(bornPrivate('lies', 'h', t + 2), {}, 'used once');
  markCreatePrivate('lies', 'h', true, t);
  markCreatePrivate('lies', 'h', false, t);   // asked again, public this time
  assert.deepEqual(bornPrivate('lies', 'h', t), {});
  markCreatePrivate('lies', 'h', true, t);
  assert.deepEqual(bornPrivate('lies', 'h', t + 60_000), {}, 'a stale ask does not make a later table private');
});

test('guessing codes: five misses a minute, then refused until the minute has passed', () => {
  const g = new CodeGuard();
  const t = 5_000_000;
  for (let i = 0; i < CODE_TRIES; i++) { assert.equal(g.allowed('s1', t + i), true); g.miss('s1', t + i); }
  assert.equal(g.allowed('s1', t + 10), false);
  assert.equal(g.allowed('s2', t + 10), true, 'another asker has its own tries');
  assert.equal(g.allowed('s1', t + CODE_WINDOW_MS + 3), true, 'the misses age out');
  g.miss('s1', t + CODE_WINDOW_MS + 3);
  assert.equal(g.allowed('s1', t + CODE_WINDOW_MS + 4), true);
  g.forget('s1');
});

test('a code is read the way people type it', () => {
  assert.equal(normalizeCode('  abc123 '), 'ABC123');
  assert.equal(normalizeCode(undefined), '');
});
