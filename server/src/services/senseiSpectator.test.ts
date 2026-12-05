/**
 * სენსეის კუჭები, ორნი — watching a room.
 *
 * A watcher gets the screen and the sound and nothing else: no seat, no role, no say in the level —
 * and the players can see who is looking. What can go wrong is quiet: a watcher who is counted as a
 * player fills the room or lets a round begin without its second player; one who can speak in the
 * players' voice room is a stranger the players hear; and one who is left behind when the room closes
 * stares at a level that is never going to move.
 *
 *   npx tsx --test src/services/senseiSpectator.test.ts
 */

import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

import {
  createRoom, joinRoom, spectateRoom, leaveRoom, listRooms, listWatchable, startRound, backToLobby, resumeForUser, disconnectSocket,
  roomOf, getRoom, publicView, rememberFull, senseiVoiceRights, senseiVoiceRoom, isWatcher, isPlayer, _reset, MAX_SPECTATORS,
  type Sync,
} from './senseiCoopService.js';

beforeEach(() => _reset());

const T0 = 7_000_000;
/** A room of two, Alice and Bob. */
function pair() {
  const r = createRoom('alice', 'sa', 'Alice', { avatar: '🙂' }, 2, T0);
  joinRoom(r.code, 'bob', 'sb', 'Bob', {}, T0);
  return r;
}
const full = (taken: number[]): Sync => ({ taken, killed: [], broken: [], flags: [], zones: [], boss: null, done: null, full: true });

test('a watcher sees the room but is not in it', () => {
  const r = pair();
  const res = spectateRoom(r.code, 'eye', 'se', 'Eye', { avatar: '👀' });
  assert.ok(res);
  assert.equal(res!.isNew, true);
  assert.equal(r.players.length, 2, 'the watcher was counted as a player');
  assert.equal(isWatcher(r, 'eye'), true);
  assert.equal(isPlayer(r, 'eye'), false);
  assert.equal(roomOf('eye')!.id, r.id, 'the watcher is at the room');
  // Everybody — the players above all — is shown who is watching, and only what is safe to show.
  assert.deepEqual(publicView(r).spectators, [{ userId: 'eye', nickname: 'Eye', avatar: '👀', avatarUrl: null, frame: null }]);
  assert.deepEqual(publicView(r).players.map(p => p.userId), ['alice', 'bob']);
  assert.ok(!('socketId' in publicView(r).spectators[0]!));
});

test('a watcher takes no place: a room with one player is still joinable and still needs a second to start', () => {
  const r = createRoom('alice', 'sa', 'Alice', {}, 0, T0);
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  assert.deepEqual(listRooms().map(x => x.playerCount), [1], 'a watcher filled the room');
  assert.equal(startRound(r.id, 'alice', {}, T0), null, 'a round began with one player and an audience');
  // Bob can still come in, as Yavela.
  const joined = joinRoom(r.code, 'bob', 'sb', 'Bob', {}, T0);
  assert.equal(joined!.players[1]!.role, 'yavela');
  assert.ok(startRound(r.id, 'alice', {}, T0));
});

test('there is nothing to watch where nobody is playing, and no such room to watch', () => {
  assert.equal(spectateRoom('NOSUCH', 'eye', 'se', 'Eye'), null);
  const r = createRoom('alice', 'sa', 'Alice', {}, 0, T0);
  disconnectSocket('sa', T0);                                   // the only player is gone: the room was only a lobby, so it is gone
  assert.equal(getRoom(r.id), null);
  assert.equal(spectateRoom(r.code, 'eye', 'se', 'Eye'), null);

  const q = pair();
  startRound(q.id, 'alice', {}, T0);
  disconnectSocket('sa', T0);
  disconnectSocket('sb', T0);                                   // in a level a seat is kept, but nobody is on the line
  assert.equal(spectateRoom(q.code, 'eye', 'se', 'Eye'), null, 'somebody sat down to watch an empty level');
  assert.deepEqual(listWatchable(), []);
});

test('somebody who is playing and asks to watch is back at their own seat', () => {
  const r = pair();
  const res = spectateRoom(r.code, 'bob', 'sb2', 'Bob');
  assert.equal(res!.isNew, false);
  assert.equal(r.spectators.length, 0, 'a player was also made a watcher');
  assert.equal(r.players.find(p => p.userId === 'bob')!.socketId, 'sb2');
});

test('the same person sitting down twice is one pair of eyes', () => {
  const r = pair();
  spectateRoom(r.code, 'eye', 'se1', 'Eye');
  const again = spectateRoom(r.code, 'eye', 'se2', 'Eye');
  assert.equal(again!.isNew, false);
  assert.equal(r.spectators.length, 1);
  assert.equal(r.spectators[0]!.socketId, 'se2');
});

test('only so many can watch', () => {
  const r = pair();
  for (let i = 0; i < MAX_SPECTATORS; i++) assert.ok(spectateRoom(r.code, `eye${i}`, `se${i}`, `Eye${i}`));
  assert.equal(spectateRoom(r.code, 'one_too_many', 'sx', 'X'), null);
  assert.deepEqual(listWatchable(), [], 'a room that cannot take another is still offered');
});

test('a watcher who takes the free place is a player now, not both', () => {
  const r = createRoom('alice', 'sa', 'Alice', {}, 0, T0);
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  const joined = joinRoom(r.code, 'eye', 'se', 'Eye', {}, T0);
  assert.ok(joined);
  assert.equal(joined!.players.length, 2);
  assert.equal(joined!.spectators.length, 0);
});

test('a watcher getting up changes nothing about the game', () => {
  const r = pair();
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  startRound(r.id, 'alice', {}, T0);
  const after = leaveRoom(r.id, 'eye');
  assert.ok(after);
  assert.equal(after!.status, 'playing');
  assert.deepEqual(after!.players.map(p => p.userId), ['alice', 'bob']);
  assert.equal(after!.hostId, 'alice');
  assert.equal(roomOf('eye'), null, 'the watcher is still at the room');
});

test('a watcher whose phone goes is simply not watching any more', () => {
  const r = pair();
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  const res = disconnectSocket('se', T0);
  assert.equal(res!.roomId, r.id);
  assert.equal(getRoom(r.id)!.spectators.length, 0);
  assert.equal(roomOf('eye'), null);
  // …and a phone that comes back is not given a place it was never promised: it sits down again by the code.
  assert.equal(resumeForUser('eye', 'se2', T0), null);
});

test('when the last player goes the room is over, and the watchers are not left pointing at it', () => {
  const r = pair();
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  leaveRoom(r.id, 'bob');
  assert.ok(getRoom(r.id), 'the room closed while a player was still in it');
  assert.equal(leaveRoom(r.id, 'alice'), null);
  assert.equal(getRoom(r.id), null);
  assert.equal(roomOf('eye'), null, 'a watcher is still attached to a room that is gone');
});

test('the host passes on and a room of one is Sensei again — with watchers or without', () => {
  const r = pair();
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  leaveRoom(r.id, 'alice');
  const left = getRoom(r.id)!;
  assert.equal(left.hostId, 'bob');
  assert.equal(left.players[0]!.role, 'sensei');
  assert.equal(left.spectators.length, 1);
});

test('what can be watched: every room with somebody on the line, in the lobby or in a level', () => {
  const a = pair();
  const b = createRoom('carol', 'sc', 'Carol', {}, 4, T0);
  spectateRoom(a.code, 'eye', 'se', 'Eye');
  startRound(a.id, 'alice', {}, T0);
  const list = listWatchable();
  assert.equal(list.length, 2);
  const la = list.find(x => x.id === a.id)!;
  assert.equal(la.status, 'playing');
  assert.equal(la.playerCount, 2);
  assert.equal(la.spectatorCount, 1);
  assert.deepEqual(la.names, ['Alice', 'Bob']);
  assert.equal(la.hostName, 'Alice');
  assert.equal(list.find(x => x.id === b.id)!.status, 'lobby');
  assert.equal(list.find(x => x.id === b.id)!.level, 4);
});

test('a late watcher is given what the players last said in full — and only a whole list counts, and only for this level', () => {
  const r = pair();
  startRound(r.id, 'alice', {}, T0);
  rememberFull(r.id, 'sensei', full([1, 2, 3]));
  rememberFull(r.id, 'yavela', { ...full([9]), full: false });     // a few new things, not the whole: not kept
  assert.deepEqual(r.lastFull.sensei!.taken, [1, 2, 3]);
  assert.equal(r.lastFull.yavela, undefined);
  rememberFull(r.id, 'sensei', full([1, 2, 3, 4]));
  assert.deepEqual(r.lastFull.sensei!.taken, [1, 2, 3, 4], 'the older list was kept');
  // the next level, or the lobby, starts from nothing
  startRound(r.id, 'alice', { level: 3 }, T0);
  assert.deepEqual(r.lastFull, {});
  rememberFull(r.id, 'sensei', full([5]));
  backToLobby(r.id, 'alice');
  assert.deepEqual(r.lastFull, {});
});

test('the voice room: the two players may be heard; a watcher, or anyone who only knows the id, may only listen', () => {
  const r = pair();
  spectateRoom(r.code, 'eye', 'se', 'Eye');
  const room = senseiVoiceRoom(r.id);
  assert.deepEqual(senseiVoiceRights(room, 'alice'), { canPublish: true });
  assert.deepEqual(senseiVoiceRights(room, 'bob'), { canPublish: true });
  assert.deepEqual(senseiVoiceRights(room, 'eye'), { canPublish: false }, 'a watcher can be heard');
  assert.deepEqual(senseiVoiceRights(room, 'somebody_who_knows_the_id'), { canPublish: false });
  assert.deepEqual(senseiVoiceRights(senseiVoiceRoom('no_such_room'), 'alice'), { canPublish: false });
  assert.equal(senseiVoiceRights('alias_x', 'alice'), null, 'another game\'s room was ruled on');
  assert.equal(senseiVoiceRights('mafia_room_1', 'alice'), null);
});
