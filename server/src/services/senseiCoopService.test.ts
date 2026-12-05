/**
 * სენსეის კუჭები, ორნი — the rooms, and what one phone may say to the other.
 *
 * What can go wrong here is quiet: a third person sitting down in a room for two; a stranger
 * changing the level; a round begun with one player; a seat held for ever by a phone that is never
 * coming back; and a message that is not what it says it is. So most of these are about what is
 * refused, and about what is left when somebody walks out.
 *
 *   npx tsx --test src/services/senseiCoopService.test.ts
 */

import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

import {
  createRoom, joinRoom, leaveRoom, listRooms, setConfig, startRound, backToLobby, peerOf, resumeForUser, disconnectSocket, sweepSeats, roomOf, getRoom,
  publicView, allowRelay, cleanState, cleanSync, _reset, MAX_PLAYERS, LEVEL_COUNT, SEAT_GRACE_MS,
} from './senseiCoopService.js';

beforeEach(() => _reset());

const T0 = 5_000_000;
/** A room of two: Alice made it, Bob came in. (`tag` makes another pair, with other people and other phones.) */
function pair(tag = '') {
  const r = createRoom(`alice${tag}`, `sa${tag}`, 'Alice', { avatar: '🙂' }, 0, T0);
  joinRoom(r.code, `bob${tag}`, `sb${tag}`, 'Bob', {}, T0);
  return r;
}

test('a room is made by Sensei, joined by Yavela, found by its code, and listed only while it has a free place', () => {
  const r = createRoom('alice', 'sa', 'Alice', { avatar: '🙂' }, 3, T0);
  assert.equal(r.status, 'lobby');
  assert.equal(r.level, 3);
  assert.equal(r.players[0]!.role, 'sensei');
  assert.deepEqual(listRooms().map(x => ({ code: x.code, hostName: x.hostName, level: x.level, playerCount: x.playerCount })), [{ code: r.code, hostName: 'Alice', level: 3, playerCount: 1 }]);
  const joined = joinRoom(r.code.toLowerCase(), 'bob', 'sb', 'Bob', {}, T0);
  assert.ok(joined);
  assert.equal(joined!.players[1]!.role, 'yavela');
  assert.equal(roomOf('bob')!.id, r.id);
  assert.deepEqual(listRooms(), [], 'a full room is still offered at the door');
  assert.equal(joinRoom('NOPE00', 'x', 'sx', 'X'), null);
});

test('a room holds two, and nobody sits down in one that has begun', () => {
  const r = pair();
  assert.equal(MAX_PLAYERS, 2);
  assert.equal(joinRoom(r.code, 'carol', 'sc', 'Carol'), null, 'a third sat down');
  assert.ok(startRound(r.id, 'alice'));
  leaveRoom(r.id, 'bob');
  assert.equal(joinRoom(r.code, 'carol', 'sc', 'Carol'), null, 'somebody joined a level in progress');
});

test('somebody who is already in is simply back on a new socket, in the same seat', () => {
  const r = pair();
  const again = joinRoom(r.code, 'bob', 'sb2', 'Bob');
  assert.equal(again, r);
  assert.equal(r.players.length, 2);
  assert.equal(r.players[1]!.socketId, 'sb2');
});

test('only the host chooses the level and who is who — and only before the start', () => {
  const r = pair();
  assert.equal(setConfig(r.id, 'bob', { level: 4 }), null, 'a guest changed the level');
  assert.equal(setConfig(r.id, 'alice', { level: 4 })!.level, 4);
  for (const bad of [-1, 15, 2.5, '3', null, NaN]) { setConfig(r.id, 'alice', { level: bad }); assert.equal(r.level, 4, `${String(bad)} was taken for a level`); }
  assert.equal(LEVEL_COUNT, 15);
  setConfig(r.id, 'alice', { level: 14 }); assert.equal(r.level, 14);

  setConfig(r.id, 'alice', { swap: true });
  assert.deepEqual(r.players.map(p => p.role), ['yavela', 'sensei']);
  setConfig(r.id, 'bob', { swap: true });
  assert.deepEqual(r.players.map(p => p.role), ['yavela', 'sensei'], 'a guest swapped them');
  setConfig(r.id, 'alice', { swap: true });
  assert.deepEqual(r.players.map(p => p.role), ['sensei', 'yavela']);

  startRound(r.id, 'alice');
  assert.equal(setConfig(r.id, 'alice', { level: 1 }), null, 'the level was changed under a round in progress');
});

test('a round takes two, both on the line, and is begun by the host', () => {
  const lone = createRoom('loner', 'sl', 'Loner', {}, 0, T0);
  assert.equal(startRound(lone.id, 'loner'), null, 'a round began with one player');
  const r = pair();
  assert.equal(startRound(r.id, 'bob'), null, 'a guest began it');
  const s = startRound(r.id, 'alice', { level: 6 }, T0 + 10);
  assert.ok(s);
  assert.equal(s!.status, 'playing');
  assert.equal(s!.round, 1);
  assert.equal(s!.level, 6);
  assert.equal(s!.startedAt, T0 + 10);

  // a phone has gone: the next level does not begin without it, and does when it is back
  disconnectSocket('sb');
  assert.equal(startRound(r.id, 'alice', { level: 7 }), null, 'it began with one phone gone');
  resumeForUser('bob', 'sb2');
  const n = startRound(r.id, 'alice', { level: 7 }, T0 + 99);
  assert.equal(n!.round, 2);
  assert.equal(n!.level, 7);

  assert.equal(backToLobby(r.id, 'bob'), null);
  assert.equal(backToLobby(r.id, 'alice')!.status, 'lobby');
});

test('walking out: the one who is left goes on, as host, and as Sensei if it is back to a room of one', () => {
  const r = pair();
  setConfig(r.id, 'alice', { swap: true });                 // Alice is Yavela now, Bob is Sensei
  leaveRoom(r.id, 'bob');
  assert.equal(r.hostId, 'alice');
  assert.equal(r.players.length, 1);
  assert.equal(r.players[0]!.role, 'sensei');
  assert.equal(roomOf('bob'), null);
  leaveRoom(r.id, 'alice');
  assert.equal(getRoom(r.id), null, 'an empty room stayed');
  // the host leaves: the other is host
  const q = pair();
  leaveRoom(q.id, 'alice');
  assert.equal(q.hostId, 'bob');
});

test('a phone that goes in the lobby has left; one that goes in a round keeps its seat for a while — and loses it after', () => {
  const r = pair('1');
  const left = disconnectSocket('sb1');
  assert.equal(left!.room!.players.length, 1, 'a phone that dropped in the lobby still holds a place');
  assert.equal(r.players.length, 1);

  const q = pair('2');
  startRound(q.id, 'alice2', {}, T0);
  const res = disconnectSocket('sa2', T0 + 1000);
  assert.equal(res!.room!.players.find(p => p.userId === 'alice2')!.connected, false);
  assert.equal(q.players.length, 2, 'the seat was given up at once');
  assert.deepEqual(sweepSeats(T0 + 1000 + SEAT_GRACE_MS - 1), []);
  // it comes back in time
  const back = resumeForUser('alice2', 'sa2b', T0 + 5000);
  assert.equal(back!.players.find(p => p.userId === 'alice2')!.connected, true);
  assert.deepEqual(sweepSeats(T0 + 5000 + SEAT_GRACE_MS * 2), [], 'a seat that was taken back was given up anyway');
  // it does not
  disconnectSocket('sa2b', T0 + 6000);
  assert.deepEqual(sweepSeats(T0 + 6000 + SEAT_GRACE_MS + 1), [q.id]);
  assert.equal(q.players.length, 1);
  assert.equal(q.hostId, 'bob2');
});

test('each of the two is told who the other is, and nobody else', () => {
  const r = pair();
  assert.equal(peerOf(r.id, 'alice')!.userId, 'bob');
  assert.equal(peerOf(r.id, 'bob')!.userId, 'alice');
  assert.equal(peerOf(r.id, 'zed')!.userId, 'alice', 'documented: the caller checks membership first');
  const v = publicView(r, 123);
  assert.equal(v.serverNow, 123);
  assert.deepEqual(Object.keys(v.players[0]!).sort(), ['avatar', 'avatarUrl', 'connected', 'frame', 'nickname', 'role', 'userId']);
  assert.ok(!JSON.stringify(v).includes('sa'.repeat(1) + '"'), 'a socket id was sent to the screens');
});

test('a phone is not heard more often than a thumb could make it', () => {
  assert.equal(allowRelay('u', 'state', 30, 1000), true);
  assert.equal(allowRelay('u', 'state', 30, 1010), false);
  assert.equal(allowRelay('u', 'sync', 60, 1010), true, 'kinds were counted together');
  assert.equal(allowRelay('v', 'state', 30, 1010), true, 'people were counted together');
  assert.equal(allowRelay('u', 'state', 30, 1031), true);
});

test('a position is a short list of plain numbers, and nothing else is passed on', () => {
  assert.deepEqual(cleanState([10.123, 20, -3, 4, 5, 6]), [10.12, 20, -3, 4, 5, 6]);
  for (const bad of [null, 'x', {}, [1, 2, 3], new Array(13).fill(1), [1, 2, 3, NaN], [1, 2, 3, Infinity], [1, 2, 3, '4'], [1, 2, 3, 1e9], [1, 2, 3, null]]) {
    assert.equal(cleanState(bad as unknown), null, `${JSON.stringify(bad)} was passed on`);
  }
});

test('what a phone knows about the level is cut down to what it should be: whole numbers, in lists of sane length', () => {
  const huge = Array.from({ length: 5000 }, (_, i) => i);
  const c = cleanSync({
    taken: [1, 2.5, -3, '4', 5, 2_000_000, 60100], killed: huge, broken: [7], flags: [1, 2], zones: [3], boss: 4.9,
    done: { items: 31, gold: 2, secrets: 1, deaths: 3, time: 123.4, capKept: true, legendary: true, role: 'yavela', evil: '<script>' }, full: true, extra: 'x',
  })!;
  assert.deepEqual(c.taken, [1, 5, 60100]);
  assert.equal(c.killed.length, 300);
  assert.deepEqual(c.broken, [7]);
  assert.equal(c.boss, 4);
  assert.deepEqual(c.done, { items: 31, gold: 2, secrets: 1, deaths: 3, time: 123.4, capKept: true, legendary: true, role: 'yavela' });
  assert.equal(c.full, true);
  assert.ok(!('extra' in c));

  const empty = cleanSync({})!;
  assert.deepEqual(empty, { taken: [], killed: [], broken: [], flags: [], zones: [], boss: null, done: null, full: false });
  assert.equal(cleanSync(null), null);
  assert.equal(cleanSync('x'), null);
  const bad = cleanSync({ done: { items: -5, gold: 'many', time: 1e99, role: 'king' }, boss: 1000 })!;
  assert.deepEqual(bad.done, { items: 0, gold: 0, secrets: 0, deaths: 0, time: 0, capKept: false, legendary: false, role: 'sensei' });
  assert.equal(bad.boss, null);
});
