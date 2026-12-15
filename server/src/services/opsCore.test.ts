import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audienceSocketIds, UpdateGate, isGatedEvent, mayDo, maskEmail, signInMethod, accountCard, cleanBroadcast, cleanAutoHide, type AdmEvent } from './opsCore.js';

const socks = [
  { id: 'a', profileId: 'p1', roomId: null, rooms: ['a'] },
  { id: 'b', profileId: 'p2', roomId: null, rooms: ['b', 'uno:t1'] },
  { id: 'c', profileId: 'p3', roomId: 'r1', rooms: ['c', 'r1'] },
  { id: 'd', profileId: null, roomId: null, rooms: ['d'] },
  { id: 'e', profileId: 'p5', roomId: null, rooms: ['e', 'lounge:x'] },
];
test('audience selection', () => {
  assert.deepEqual(audienceSocketIds('all', socks), ['a', 'b', 'c', 'e']);
  assert.deepEqual(audienceSocketIds('tables', socks), ['b']);
  assert.deepEqual(audienceSocketIds('mafia', socks), ['c']);
  assert.deepEqual(audienceSocketIds('community', socks), ['a', 'e']);
});
test('broadcast text/autohide cleaning', () => {
  assert.equal(cleanBroadcast('  a \n b '.padEnd(500, 'x')).length, 200);
  assert.equal(cleanAutoHide(9999), 300); assert.equal(cleanAutoHide('x'), 0); assert.equal(cleanAutoHide(8), 8);
});
test('update gate phases, block window, cancel', () => {
  let t = 1_000_000; const g = new UpdateGate(() => t);
  assert.equal(g.phase(), 'idle'); assert.equal(g.blocking(), false);
  assert.throws(() => g.start(0, 'x')); assert.throws(() => g.start(31, 'x'));
  g.start(2, 'owner');
  assert.equal(g.phase(), 'countdown'); assert.equal(g.blocking(), false);
  t += 59_999; assert.equal(g.phase(), 'countdown');
  t += 1; assert.equal(g.phase(), 'blocking'); assert.equal(g.blocking(), true);
  t += 60_000; assert.equal(g.phase(), 'updating'); assert.equal(g.blocking(), true);
  g.cancel(); assert.equal(g.phase(), 'idle'); assert.equal(g.blocking(), false);
  assert.equal(g.state().endsAt, null);
});
test('gated events', () => {
  for (const e of ['room:create', 'game:start', 'uno:create', 'alias:start', 'ludo:create', 'xm:start', 'spy:create']) assert.ok(isGatedEvent(e), e);
  for (const e of ['clan:create', 'dm:start', 'uno:join', 'alias:start_turn', 'debate:create', 'room:join']) assert.ok(!isGatedEvent(e), e);
});
test('permission matrix', () => {
  const evs: AdmEvent[] = ['broadcast', 'update_start', 'update_cancel', 'account_search', 'account_recovery', 'account_signout_all'];
  for (const e of evs) {
    assert.equal(mayDo('moderator', e), false); assert.equal(mayDo('senior_moderator', e), false);
    assert.equal(mayDo(null, e), false); assert.equal(mayDo('bogus', e), false);
    assert.equal(mayDo('owner', e), true);
    assert.equal(mayDo('admin', e), e !== 'account_signout_all');
  }
});
test('email masking and sign-in method', () => {
  assert.equal(maskEmail('Giorgi@Gmail.com'), 'G***@Gmail.com'); assert.equal(maskEmail(null), null); assert.equal(maskEmail('x'), '***');
  assert.equal(signInMethod({ id: 'guest_1' }), 'guest'); assert.equal(signInMethod({ id: 'oauth_go_1', email: 'a@b.c' }), 'oauth');
  assert.equal(signInMethod({ id: 'u1', email: 'a@b.c', password_hash: 'h' }), 'email'); assert.equal(signInMethod({ id: 'u1', email: 'a@b.c' }), 'unknown');
});
test('account card: owner sees e-mail, admin masked; hints', () => {
  const row = { id: 'oauth_go_1', username: 'u', email: ' Foo@Bar.com', password_hash: null, account_frozen: 1, joined_at: '5', last_seen_at: '6', recovery_hash: 'h', recovery_issued_at: '7' };
  const ex = { banned: true, muted: false, reports: 2, notes: 1 };
  const a = accountCard(row, ex, 'admin'), o = accountCard(row, ex, 'owner');
  assert.equal(a.email, 'F***@Bar.com'); assert.equal(o.email, ' Foo@Bar.com');
  assert.equal(a.hasRecovery, true); assert.equal(a.frozen, true); assert.equal(a.method, 'oauth');
  assert.equal(a.hints.length, 4); assert.ok(!JSON.stringify(a).includes('password_hash'));
});
