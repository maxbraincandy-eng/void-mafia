import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { describeLog, durationsFor, maxMinutes, actionsFor, geError, niceReason } from './modShared.js';

const log = (action: string, reason = '', targetName = 'Nika') => describeLog({ action, reason, targetName });

test('room removal and voice tools are not worded as kicking a player', () => {
  assert.equal(log('kick', 'Closed room: spam', 'AB12').verb, 'დახურა ოთახი');
  assert.equal(log('kick', 'Closed room: spam', 'AB12').note, 'spam');
  assert.equal(log('kick', 'Voice: cleared forced mute').group, 'lift');
  assert.equal(log('kick', 'trolling').verb, 'გააგდო');
});
test('broadcast rows say what was done', () => {
  assert.equal(log('broadcast', 'Maintenance mode: true', 'system').target, '');
  assert.equal(log('broadcast', 'Announce (popup): გამარჯობა', 'all').note, 'გამარჯობა');
  assert.equal(log('broadcast', 'broadcast: [all→3] text', 'all').note, 'text');
  assert.equal(log('role_change', 'none -> admin').verb, 'როლი მიანიჭა (ადმინი):');
});
test('automatic English reasons are not shown', () => {
  assert.equal(niceReason('Manual unban'), '');
  assert.equal(niceReason('[spam] ბევრი'), 'ბევრი');
});
test('durations and actions never exceed the level', () => {
  assert.equal(maxMinutes('ban', 0), 0);
  assert.deepEqual(durationsFor('ban', 1).map(d => d.mins), [60, 360, 1440]);
  assert.ok(durationsFor('mute', 0).every(d => d.mins <= 1440));
  assert.equal(durationsFor('ban', 3).at(-1)!.mins, 525600);
  assert.ok(!actionsFor(0).includes('ban'));
});
test('server refusals are read in Georgian', () => {
  assert.equal(geError('Insufficient permissions.'), 'ამისთვის შენი დონე არ კმარა.');
  assert.equal(geError('ჩანაწერი ცარიელია.'), 'ჩანაწერი ცარიელია.');
});
