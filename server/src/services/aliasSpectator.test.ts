/**
 * ალიასი — watching a table.
 *
 * A watcher gets the screen and the sound and nothing else: no seat, no team, no word, no say in
 * how the game goes — and the players can see who is looking. What can go wrong is quiet: a
 * watcher who is counted as a player stops the table from starting, one who is handed the word
 * spoils the round, and one who is left behind when the game closes stares at a screen that never
 * moves.
 *
 *   npx tsx --test src/services/aliasSpectator.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveSpectator, leaveMatch, dissolveMatch, startMatch, startTurn,
  markWord, switchTeam, resumeForUser, disconnectSocket, getSafeState, getMatch, listMatches, listWatchable,
  aliasVoiceRights, aliasVoiceRoom, MAX_SPECTATORS,
} from './aliasService.js';

/** A lobby with two players, one on each team. */
function lobby(tag: string) {
  const m = createMatch(`${tag}_host`, `${tag}_sock_host`, 'Host', {});
  joinMatch(m.id, `${tag}_two`, `${tag}_sock_two`, 'Two');
  return m;
}

function watch(m: ReturnType<typeof lobby>, tag: string, n = 1) {
  const r = spectateMatch(m.id, `${tag}_eye${n}`, `${tag}_sock_eye${n}`, `Eye${n}`);
  assert.ok(r, 'the spectator was not let in');
  return r;
}

test('a spectator sees the table but is not at it', () => {
  const m = lobby('sp1');
  const r = watch(m, 'sp1');
  assert.equal(r.isNew, true);
  assert.equal(m.players.length, 2, 'the spectator was counted as a player');

  const eye = getSafeState(m, 'sp1_eye1');
  assert.equal(eye.amSpectator, true);
  assert.equal(eye.myTeam, null);
  assert.equal(eye.amDescriber, false);
  assert.equal(eye.myWord, null);

  const host = getSafeState(m, 'sp1_host');
  assert.equal(host.amSpectator, false);
  // Everybody — the players above all — is shown who is watching.
  assert.deepEqual(host.spectators, [{ userId: 'sp1_eye1', nickname: 'Eye1', avatar: '', avatarUrl: null, frame: null }]);
  assert.deepEqual(eye.spectators, host.spectators);
});

test('a spectator cannot play, and never sees the word', () => {
  const m = lobby('sp2');
  watch(m, 'sp2');
  assert.equal(switchTeam(m.id, 'sp2_eye1'), null, 'a spectator switched teams');
  assert.equal(startMatch(m.id, 'sp2_eye1'), null, 'a spectator started the match');
  assert.ok(startMatch(m.id, 'sp2_host'));

  assert.equal(startTurn(m.id, 'sp2_eye1'), null, 'a spectator started a turn');
  assert.ok(startTurn(m.id, 'sp2_host'));
  assert.ok(getSafeState(m, 'sp2_host').myWord, 'the describer has no word');
  assert.equal(getSafeState(m, 'sp2_eye1').myWord, null, 'the word was shown to a spectator');
  assert.equal(markWord(m.id, 'sp2_eye1', true), null, 'a spectator marked a word');
  assert.equal(m.scores[0] + m.scores[1], 0);
});

test('a player who asks to watch their own table is still a player', () => {
  const m = lobby('sp3');
  const r = spectateMatch(m.id, 'sp3_host', 'sp3_sock_host2', 'Host');
  assert.equal(r?.isNew, false);
  assert.equal(m.spectators.length, 0);
  assert.equal(getSafeState(m, 'sp3_host').amSpectator, false);
});

test('a finished table cannot be watched, and the audience has a limit', () => {
  const done = lobby('sp4');
  done.status = 'finished';
  assert.equal(spectateMatch(done.id, 'sp4_late', 'sp4_sock_late', 'Late'), null);

  const m = lobby('sp5');
  for (let i = 0; i < MAX_SPECTATORS; i++) watch(m, 'sp5', i);
  assert.equal(spectateMatch(m.id, 'sp5_one_too_many', 'sp5_sock_x', 'X'), null, 'the audience went past its limit');
  // Someone already in is not turned away because the room is full.
  assert.equal(spectateMatch(m.id, 'sp5_eye0', 'sp5_sock_new', 'Eye0')?.isNew, false);
});

test('a watcher can walk out, drop out, and come back', () => {
  const m = lobby('sp6');
  watch(m, 'sp6', 1);
  watch(m, 'sp6', 2);

  // Back on a new socket after a drop: the same seat in the audience, and the new socket is used.
  assert.equal(resumeForUser('sp6_eye1', 'sp6_sock_eye1_b')?.id, m.id);
  assert.equal(m.spectators.find(s => s.userId === 'sp6_eye1')!.socketId, 'sp6_sock_eye1_b');

  // A dropped connection takes the watcher out — nothing is waiting for them.
  assert.equal(disconnectSocket('sp6_sock_eye1_b'), m.id);
  assert.equal(m.spectators.some(s => s.userId === 'sp6_eye1'), false);
  assert.equal(resumeForUser('sp6_eye1', 'sp6_sock_eye1_c'), null);

  // Standing up is the same, and the game is untouched.
  assert.ok(leaveSpectator(m.id, 'sp6_eye2'));
  assert.equal(m.spectators.length, 0);
  assert.equal(m.players.length, 2);
  assert.equal(m.status, 'waiting');
});

test('when the last player goes the watchers are told, and the table goes when they do', () => {
  const solo = createMatch('sp7_host', 'sp7_sock_host', 'Host', {});
  spectateMatch(solo.id, 'sp7_eye', 'sp7_sock_eye', 'Eye');
  const left = leaveMatch(solo.id, 'sp7_host');
  assert.ok(left, 'the table vanished under its watcher');
  const eye = getSafeState(left!, 'sp7_eye');
  assert.equal(eye.status, 'finished');
  assert.equal(eye.dissolved, true);
  assert.equal(leaveSpectator(solo.id, 'sp7_eye'), null);
  assert.equal(getMatch(solo.id), null, 'an empty table was kept');

  // The same in play: the host walks out and the table is dissolved, but the watcher is not dropped.
  const playing = lobby('sp8');
  watch(playing, 'sp8');
  assert.ok(startMatch(playing.id, 'sp8_host'));
  const ended = dissolveMatch(playing.id, 'sp8_host');
  assert.equal(ended?.dissolved, true);
  assert.equal(getSafeState(ended!, 'sp8_eye1').dissolved, true);

  // And a table with nobody at it and nobody watching is simply deleted.
  const empty = createMatch('sp9_host', 'sp9_sock_host', 'Host', {});
  assert.equal(leaveMatch(empty.id, 'sp9_host'), null);
  assert.equal(getMatch(empty.id), null);
});

test('tables that can be watched include the ones in play; the open list has the running ones too', () => {
  const m = lobby('sp10');
  watch(m, 'sp10', 1);
  watch(m, 'sp10', 2);
  assert.ok(listMatches().some(x => x.id === m.id), 'a lobby is not in the open list');
  const inLobby = listWatchable().find(x => x.id === m.id);
  assert.equal(inLobby?.spectatorCount, 2);
  assert.equal(inLobby?.status, 'waiting');

  assert.ok(startMatch(m.id, 'sp10_host'));
  assert.equal(listMatches().some(x => x.id === m.id), true, 'a running table is offered too (joining it means waiting for the next game)');
  const inPlay = listWatchable().find(x => x.id === m.id);
  assert.equal(inPlay?.status, 'play');
  assert.equal(inPlay?.hostName, 'Host');
});

test('only the players are heard in a match\'s voice room', () => {
  const m = lobby('sp11');
  watch(m, 'sp11');
  const room = aliasVoiceRoom(m.id);
  assert.deepEqual(aliasVoiceRights(room, 'sp11_host'), { canPublish: true });
  assert.deepEqual(aliasVoiceRights(room, 'sp11_two'), { canPublish: true });
  assert.deepEqual(aliasVoiceRights(room, 'sp11_eye1'), { canPublish: false }, 'a spectator can be heard');
  assert.deepEqual(aliasVoiceRights(room, 'somebody_who_knows_the_id'), { canPublish: false });
  assert.deepEqual(aliasVoiceRights(aliasVoiceRoom('no_such_match'), 'sp11_host'), { canPublish: false });
  assert.equal(aliasVoiceRights('mafia_room_1', 'sp11_host'), null, 'another game\'s room was ruled on');
});
