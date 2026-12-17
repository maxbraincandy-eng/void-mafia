/**
 * What every table has the same way: who watches, who may be removed, who holds it, who may be woken, and
 * whose voices may be heard.
 *
 * What can go wrong is quiet. A watcher who is counted as a player; one who can remove people; a kick that
 * works for anybody; a "wake up" that works from a watcher or on a watcher, or can be sent a hundred times; and
 * a voice room that lets a stranger speak.
 *
 *   npx tsx --test src/services/tableKit.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  addWatcher, dropWatcher, kickTarget, handOver, nextHost, nudgeTarget, publicWatchers, viewerFlags, voiceRights, person, lookOf,
  waitAtTable, seatWaiting, canWait, waitingCount, isWaiting, isWatcher, isPlayer, hasSomeoneIn, MAX_SPECTATORS, NUDGE_COOLDOWN_MS, type Table, type Seat,
} from './tableKit.js';

const seat = (userId: string, extra: Partial<Seat> = {}): Seat =>
  ({ userId, socketId: `s_${userId}`, nickname: userId.toUpperCase(), connected: true, ...person(), ...extra });

/** A table of three: Ann hosts, Bo and Cy play. */
function table(): Table {
  return { id: 't1', hostId: 'ann', players: [seat('ann'), seat('bo'), seat('cy')], spectators: [], kicked: new Set(), nudgedAt: new Map() };
}

test('a watcher sits at the screen and not at the table', () => {
  const m = table();
  assert.deepEqual(addWatcher(m, 'eve', 's_eve', 'Eve', { avatar: '👀' }), { isNew: true });
  assert.equal(m.players.length, 3, 'the watcher was counted as a player');
  assert.equal(isWatcher(m, 'eve'), true);
  assert.equal(isPlayer(m, 'eve'), false);
  assert.deepEqual(publicWatchers(m), [{ userId: 'eve', nickname: 'Eve', avatar: '👀', avatarUrl: null, frame: null }]);
  assert.deepEqual(viewerFlags(m, 'eve'), { amSpectator: true, canModerate: false, amWaiting: false });
  assert.deepEqual(viewerFlags(m, 'bo'), { amSpectator: false, canModerate: false, amWaiting: false });
  assert.deepEqual(viewerFlags(m, 'ann'), { amSpectator: false, canModerate: true, amWaiting: false });
});

test('the same watcher twice is one pair of eyes; a player who asks to watch is back at their own seat', () => {
  const m = table();
  addWatcher(m, 'eve', 's1', 'Eve');
  assert.deepEqual(addWatcher(m, 'eve', 's2', 'Eve2'), { isNew: false });
  assert.equal(m.spectators.length, 1);
  assert.equal(m.spectators[0]!.socketId, 's2');
  assert.deepEqual(addWatcher(m, 'bo', 's_new', 'Bo'), { isNew: false });
  assert.equal(m.spectators.length, 1, 'a player was also made a watcher');
  assert.equal(m.players.find(p => p.userId === 'bo')!.socketId, 's_new');
});

test('only so many can watch, and somebody who was removed cannot sit back down', () => {
  const m = table();
  for (let i = 0; i < MAX_SPECTATORS; i++) assert.ok(addWatcher(m, `w${i}`, `sw${i}`, `W${i}`));
  assert.equal(addWatcher(m, 'one_too_many', 'sx', 'X'), null);
  const n = table();
  addWatcher(n, 'eve', 's', 'Eve');
  kickTarget(n, 'ann', 'eve');
  dropWatcher(n, 'eve');
  assert.equal(addWatcher(n, 'eve', 's', 'Eve'), null, 'a removed watcher sat back down');
  n.kicked.add('bo');
  assert.equal(addWatcher(n, 'bo', 's', 'Bo'), null, 'a removed player sat down to watch');
});

test('a watcher getting up changes nothing but the audience', () => {
  const m = table();
  addWatcher(m, 'eve', 's', 'Eve'); addWatcher(m, 'fay', 's2', 'Fay');
  assert.equal(dropWatcher(m, 'eve'), true);
  assert.equal(dropWatcher(m, 'eve'), false);
  assert.deepEqual(m.spectators.map(s => s.userId), ['fay']);
  assert.equal(m.players.length, 3);
});

test('the host may remove anybody at the table, a player may not, and nobody may remove themselves', () => {
  const m = table();
  addWatcher(m, 'eve', 's', 'Eve');
  assert.equal(kickTarget(m, 'bo', 'cy'), null, 'a player removed another player');
  assert.equal(kickTarget(m, 'eve', 'cy'), null, 'a watcher removed a player');
  assert.equal(kickTarget(m, 'ann', 'ann'), null, 'the host removed themselves');
  assert.equal(kickTarget(m, 'ann', 'nobody'), null);
  assert.equal(m.kicked.size, 0, 'something was written down that did not happen');
  assert.equal(kickTarget(m, 'ann', 'cy')!.userId, 'cy');
  assert.equal(kickTarget(m, 'ann', 'eve')!.userId, 'eve', 'the host cannot remove a watcher');
  assert.deepEqual([...m.kicked].sort(), ['cy', 'eve']);
});

test('staff may remove people from a table they do not run — the host too — and only if they are at it', () => {
  const m = table();
  addWatcher(m, 'mod', 's', 'Mod', { staff: true });
  assert.equal(kickTarget(m, 'mod', 'ann')!.userId, 'ann', 'staff cannot remove a host');
  const n = table();
  assert.equal(kickTarget(n, 'mod', 'cy'), null, 'staff who is not at the table removed somebody');
  const k = table();
  k.players[1]!.staff = true;                                  // Bo is staff, and plays
  assert.equal(kickTarget(k, 'bo', 'cy')!.userId, 'cy');
});

test('the host hands the table to a player who is there — not to a watcher, not to somebody gone, not to themselves', () => {
  const m = table();
  addWatcher(m, 'eve', 's', 'Eve');
  assert.equal(handOver(m, 'bo', 'cy'), false, 'a player handed the table over');
  assert.equal(handOver(m, 'ann', 'ann'), false);
  assert.equal(handOver(m, 'ann', 'eve'), false, 'the table went to a watcher');
  m.players[2]!.connected = false;
  assert.equal(handOver(m, 'ann', 'cy'), false, 'the table went to somebody who is gone');
  assert.equal(handOver(m, 'ann', 'bo'), true);
  assert.equal(m.hostId, 'bo');
  assert.equal(handOver(m, 'ann', 'cy'), false, 'the old host handed it over again');
});

test('who holds the table when the host has gone: somebody who is still there, else the first, else nobody', () => {
  const m = table();
  m.players[0]!.connected = false;
  assert.equal(nextHost(m.players), 'bo', 'somebody who is still there comes before the first');
  assert.equal(nextHost(m.players.filter(p => p.userId !== 'ann')), 'bo');
  m.players.forEach(p => { p.connected = false; });
  assert.equal(nextHost(m.players), 'ann', 'the first is only a fallback');
  assert.equal(nextHost([]), null);
});

test('waking somebody up: players only, never oneself, and not over and over', () => {
  const m = table();
  addWatcher(m, 'eve', 's', 'Eve');
  const t0 = 1_000_000;
  const first = nudgeTarget(m, 'bo', 'cy', t0);
  assert.ok(first && first !== 'cooldown');
  assert.equal((first as { from: string }).from, 'BO');
  assert.equal(nudgeTarget(m, 'bo', 'cy', t0 + NUDGE_COOLDOWN_MS - 1), 'cooldown');
  assert.ok(nudgeTarget(m, 'bo', 'cy', t0 + NUDGE_COOLDOWN_MS), 'it never opens again');
  assert.ok(nudgeTarget(m, 'cy', 'bo', t0), 'the other way round has a pace of its own');
  assert.equal(nudgeTarget(m, 'bo', 'bo', t0), null, 'woke themselves');
  assert.equal(nudgeTarget(m, 'eve', 'cy', t0), null, 'a watcher woke a player');
  assert.equal(nudgeTarget(m, 'bo', 'eve', t0), null, 'a player woke a watcher');
  assert.equal(nudgeTarget(m, 'bo', 'nobody', t0), null);
});

test('who is still at the table, for a list that should be advertised only while somebody is there', () => {
  assert.equal(hasSomeoneIn([{ connected: false }, { connected: true }]), true);
  assert.equal(hasSomeoneIn([{ connected: false }]), false);
  assert.equal(hasSomeoneIn([]), false);
});

test('how somebody looks is passed on as it is, and a guest has nothing', () => {
  assert.deepEqual(person(), { avatar: '', avatarUrl: null, frame: null, staff: false });
  assert.deepEqual(lookOf(seat('x', { avatar: '🙂', avatarUrl: 'u', frame: 'gold' })), { avatar: '🙂', avatarUrl: 'u', frame: 'gold' });
});

test('the voice room: the players may be heard; a watcher, or anyone who only knows the id, may only listen', () => {
  const m = table();
  addWatcher(m, 'eve', 's', 'Eve');
  const tables = new Map([[m.id, m]]);
  const rights = voiceRights('lies', id => tables.get(id) ?? null);
  assert.deepEqual(rights('lies_t1', 'ann'), { canPublish: true });
  assert.deepEqual(rights('lies_t1', 'bo'), { canPublish: true });
  assert.deepEqual(rights('lies_t1', 'eve'), { canPublish: false }, 'a watcher can be heard');
  assert.deepEqual(rights('lies_t1', 'somebody_who_knows_the_id'), { canPublish: false });
  assert.deepEqual(rights('lies_no_such_table', 'ann'), { canPublish: false });
  assert.equal(rights('alias_t1', 'ann'), null, 'another game\'s room was ruled on');
  assert.equal(rights('mafia_room_1', 'ann'), null);
  assert.equal(rights('liesel_t1', 'ann'), null, 'a room that only starts the same was ruled on');
});

test('waiting for the next game: watches meanwhile, counts against the seats, is seated in order, and is forgotten on leaving', () => {
  const m = table();
  assert.equal(canWait(m, 4), true);
  assert.deepEqual(waitAtTable(m, 4, 'eve', 's_eve', 'Eve'), { isNew: true });
  assert.equal(isWaiting(m, 'eve'), true);
  assert.equal(viewerFlags(m, 'eve').amWaiting, true);
  assert.equal(viewerFlags(m, 'eve').amSpectator, true, 'a waiting person watches like a spectator');
  assert.equal(canWait(m, 4), false, 'three seats + one waiting = a full table of four');
  assert.equal(waitAtTable(m, 4, 'fay', 's_fay', 'Fay'), null, 'no seat is left for her');
  assert.deepEqual(waitAtTable(m, 4, 'eve', 's_eve2', 'Eve'), { isNew: false }, 'the same person coming back is not a second one');
  assert.equal(waitingCount(m), 1);
  const sat = seatWaiting(m, 4, s => ({ ...s }));
  assert.deepEqual(sat.map(p => p.userId), ['eve']);
  assert.equal(isPlayer(m, 'eve'), true);
  assert.equal(isWatcher(m, 'eve'), false);
  assert.equal(isWaiting(m, 'eve'), false);
  // leaving clears the wait; a table with no room seats nobody; a removed or gone person is not seated
  const n = table(); n.players.pop();
  waitAtTable(n, 4, 'gus', 's_g', 'Gus'); dropWatcher(n, 'gus');
  assert.equal(waitingCount(n), 0); assert.equal(seatWaiting(n, 4, s => ({ ...s })).length, 0);
  waitAtTable(n, 4, 'hal', 's_h', 'Hal'); waitAtTable(n, 4, 'ivy', 's_i', 'Ivy');
  n.spectators.find(s => s.userId === 'hal')!.connected = false;
  assert.deepEqual(seatWaiting(n, 4, s => ({ ...s })).map(p => p.userId), ['ivy'], 'the one who left is not given a seat');
  const full = table(); waitAtTable(full, 4, 'jo', 's_j', 'Jo');
  assert.deepEqual(seatWaiting(full, 3, s => ({ ...s })), [], 'no room: stays waiting');
  assert.equal(isWaiting(full, 'jo'), true);
});
