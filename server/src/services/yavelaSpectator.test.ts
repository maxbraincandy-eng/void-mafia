/**
 * ყაველას თავგადასავალი — watching a room.
 *
 * A watcher gets the screen, the sound and the position of each thumb, and nothing else: no seat, no
 * score, no say in when a round ends — and the players can see who is looking. What can go wrong is
 * quiet: a watcher who is counted as a player holds a round open for ever (they never finish); one who
 * can report a score gets onto the board; one who can speak in the players' voice room is a stranger
 * the players hear; and a thumb's position that is passed on to the other players is a window onto
 * their rivals' play.
 *
 *   npx tsx --test src/services/yavelaSpectator.test.ts
 */

import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveMatch, listMatches, listWatchable, startMatch, report, relayPos, allFinished, finalize, rematch, live,
  disconnectSocket, resumeForUser, publicView, tableOf, getMatch, isWatcher, yavelaVoiceRights, yavelaVoiceRoom, _reset,
  COUNTDOWN_MS, MAX_SPECTATORS, MIN_POS_GAP_MS,
} from './yavelaService.js';

beforeEach(() => _reset());

const T0 = 3_000_000;
/** A room of `n` players, the first of them the host. */
function room(n: number) {
  const m = createMatch('p1', 's1', 'Host', { saved: true }, T0);
  for (let i = 2; i <= n; i++) joinMatch(m.code, `p${i}`, `s${i}`, `P${i}`, { saved: true });
  return m;
}

test('a watcher sees the room but is not in it', () => {
  const m = room(2);
  const res = spectateMatch(m.code, 'eye', 'se', 'Eye', { avatar: '👀' });
  assert.ok(res);
  assert.equal(res!.isNew, true);
  assert.equal(m.players.length, 2, 'the watcher was counted as a player');
  assert.equal(isWatcher(m, 'eye'), true);
  assert.equal(tableOf('eye')!.id, m.id);
  assert.deepEqual(publicView(m).spectators, [{ userId: 'eye', nickname: 'Eye', avatar: '👀', avatarUrl: null, frame: null }]);
  assert.ok(!('socketId' in publicView(m).spectators[0]!));
  assert.deepEqual(live(m).map(r => r.userId), ['p1', 'p2'], 'a watcher is on the scoreboard');
});

test('a watcher takes no place: a full room is still full, and a lobby is not filled by an audience', () => {
  const m = room(7);
  for (let i = 0; i < 5; i++) spectateMatch(m.code, `eye${i}`, `se${i}`, `Eye${i}`);
  assert.ok(joinMatch(m.code, 'p8', 's8', 'P8', {}), 'the audience took the eighth place');
  assert.equal(joinMatch(m.code, 'p9', 's9', 'P9', {}), null);
  assert.deepEqual(listMatches().length, 1);
});

test('a round does not wait for a watcher to finish, and a watcher cannot finish one early', () => {
  const m = room(2);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  startMatch(m.id, 'p1', T0);
  const at = T0 + COUNTDOWN_MS + 5000;
  report(m.id, 'p1', { counts: { bronze: 0, silver: 0, gold: 0, cup: 0 }, hits: 0, ms: 5000 }, at, true);
  report(m.id, 'p2', { counts: { bronze: 0, silver: 0, gold: 0, cup: 0 }, hits: 0, ms: 5000 }, at, true);
  assert.equal(allFinished(m), true, 'the round was held open for somebody who is only watching');
  // A watcher's "report" is nobody's: it changes nothing and is not heard.
  assert.equal(report(m.id, 'eye', { counts: { bronze: 99, silver: 99, gold: 99, cup: 99 }, hits: 0, ms: 5000 }, at, true), false);
  const done = finalize(m.id)!;
  assert.deepEqual(done.match.results!.map(r => r.userId).sort(), ['p1', 'p2']);
  assert.deepEqual(done.awards.map(a => a.userId).sort(), ['p1', 'p2'], 'a watcher was given a prize');
});

test('somebody who is playing and asks to watch is back at their own seat; the same watcher twice is one', () => {
  const m = room(2);
  const back = spectateMatch(m.code, 'p2', 's2b', 'P2');
  assert.equal(back!.isNew, false);
  assert.equal(m.spectators.length, 0);
  assert.equal(m.players.find(p => p.userId === 'p2')!.socketId, 's2b');
  spectateMatch(m.code, 'eye', 'se1', 'Eye');
  assert.equal(spectateMatch(m.code, 'eye', 'se2', 'Eye')!.isNew, false);
  assert.equal(m.spectators.length, 1);
  assert.equal(m.spectators[0]!.socketId, 'se2');
});

test('only so many can watch, and a room that is gone cannot be watched', () => {
  const m = room(2);
  for (let i = 0; i < MAX_SPECTATORS; i++) assert.ok(spectateMatch(m.code, `eye${i}`, `se${i}`, `Eye${i}`));
  assert.equal(spectateMatch(m.code, 'one_too_many', 'sx', 'X'), null);
  assert.deepEqual(listWatchable(), [], 'a room that cannot take another is still offered');
  assert.equal(spectateMatch('NOSUCH', 'eye', 'se', 'Eye'), null);
});

test('a watcher who takes a seat is a player now, not both', () => {
  const m = room(1);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  const joined = joinMatch(m.code, 'eye', 'se', 'Eye', {});
  assert.equal(joined!.players.length, 2);
  assert.equal(joined!.spectators.length, 0);
});

test('a watcher getting up changes nothing; a phone that goes is no longer watching', () => {
  const m = room(2);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  spectateMatch(m.code, 'eye2', 'se2', 'Eye2');
  startMatch(m.id, 'p1', T0);
  assert.ok(leaveMatch(m.id, 'eye'));
  assert.equal(getMatch(m.id)!.status, 'round');
  assert.deepEqual(getMatch(m.id)!.players.map(p => p.userId), ['p1', 'p2']);
  assert.equal(getMatch(m.id)!.hostId, 'p1');
  assert.equal(tableOf('eye'), null);

  assert.equal(disconnectSocket('se2'), m.id);
  assert.equal(getMatch(m.id)!.spectators.length, 0);
  assert.equal(resumeForUser('eye2', 'se2b'), null, 'a watcher was held a place');
});

test('when the last player goes the room is over, and the watchers are not left pointing at it', () => {
  const m = room(2);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  leaveMatch(m.id, 'p2');
  assert.ok(getMatch(m.id));
  assert.equal(leaveMatch(m.id, 'p1'), null);
  assert.equal(getMatch(m.id), null);
  assert.equal(tableOf('eye'), null);
});

test('the same, when the results are on the screen and the last phone drops', () => {
  const m = room(2);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  startMatch(m.id, 'p1', T0);
  const at = T0 + COUNTDOWN_MS + 5000;
  for (const id of ['p1', 'p2']) report(m.id, id, { counts: { bronze: 0, silver: 0, gold: 0, cup: 0 }, hits: 0, ms: 5000 }, at, true);
  finalize(m.id);
  disconnectSocket('s1'); disconnectSocket('s2');
  assert.equal(getMatch(m.id), null);
  assert.equal(tableOf('eye'), null, 'a watcher is still attached to a room that is gone');
});

test('a rematch keeps the watchers where they are', () => {
  const m = room(2);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  startMatch(m.id, 'p1', T0);
  const at = T0 + COUNTDOWN_MS + 5000;
  for (const id of ['p1', 'p2']) report(m.id, id, { counts: { bronze: 0, silver: 0, gold: 0, cup: 0 }, hits: 0, ms: 5000 }, at, true);
  finalize(m.id);
  const again = rematch(m.id, 'p1')!;
  assert.equal(again.status, 'lobby');
  assert.deepEqual(again.spectators.map(w => w.userId), ['eye']);
});

test('what can be watched: every room with somebody on the line, in the lobby, in a round or over its results', () => {
  const a = room(2);
  const b = createMatch('q1', 'qs1', 'Quentin', { saved: true }, T0);
  spectateMatch(a.code, 'eye', 'se', 'Eye');
  startMatch(a.id, 'p1', T0);
  const list = listWatchable();
  assert.equal(list.length, 2);
  const la = list.find(x => x.id === a.id)!;
  assert.equal(la.status, 'round');
  assert.equal(la.playerCount, 2);
  assert.equal(la.spectatorCount, 1);
  assert.deepEqual(la.names, ['Host', 'P2']);
  assert.equal(la.hostName, 'Host');
  assert.equal(list.find(x => x.id === b.id)!.status, 'lobby');
  // the front door still shows only the lobbies that can be joined
  assert.deepEqual(listMatches().map(x => x.id), [b.id]);
  disconnectSocket('qs1');
  assert.equal(listWatchable().some(x => x.id === b.id), false, 'a room nobody is in was offered');
});

test('where a thumb is goes to the watchers: only while somebody is watching, only for a player who is still playing, never faster than a thumb moves', () => {
  const m = room(2);
  startMatch(m.id, 'p1', T0);
  const t = T0 + COUNTDOWN_MS + 1000;
  assert.equal(relayPos(m.id, 'p1', 100, t), null, 'a position was passed on to nobody');
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  assert.equal(relayPos(m.id, 'p1', 100.4, t), 100);
  assert.equal(relayPos(m.id, 'p1', 120, t + MIN_POS_GAP_MS - 1), null, 'too soon after the last');
  assert.equal(relayPos(m.id, 'p1', 120, t + MIN_POS_GAP_MS), 120);
  assert.equal(relayPos(m.id, 'p2', 40, t), 40, 'each player has a pace of their own');
  assert.equal(relayPos(m.id, 'eye', 40, t + 1000), null, 'a watcher said where a thumb is');
  assert.equal(relayPos(m.id, 'stranger', 40, t + 1000), null);
  assert.equal(relayPos('no_such_room', 'p1', 40, t + 1000), null);
});

test('a position is cut down to the arena, and anything that is not a number is not passed on', () => {
  const m = room(1);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  startMatch(m.id, 'p1', T0);
  let t = T0 + COUNTDOWN_MS + 1000;
  const next = () => (t += MIN_POS_GAP_MS + 1);
  assert.equal(relayPos(m.id, 'p1', -50, next()), 0);
  assert.equal(relayPos(m.id, 'p1', 9999, next()), 360);
  for (const bad of ['12', null, undefined, NaN, Infinity, {}, [1]]) assert.equal(relayPos(m.id, 'p1', bad, next()), null, `${String(bad)} was passed on`);
});

test('no position before the countdown has run down, none from somebody who has finished, none outside a round', () => {
  const m = room(1);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  assert.equal(relayPos(m.id, 'p1', 10, T0), null, 'a position in the lobby');
  startMatch(m.id, 'p1', T0);
  assert.equal(relayPos(m.id, 'p1', 10, T0 + 100), null, 'a position in the countdown');
  const t = T0 + COUNTDOWN_MS + 3000;
  assert.equal(relayPos(m.id, 'p1', 10, t), 10);
  report(m.id, 'p1', { counts: { bronze: 0, silver: 0, gold: 0, cup: 0 }, hits: 0, ms: 3000 }, t, true);
  assert.equal(relayPos(m.id, 'p1', 10, t + 1000), null, 'a position from somebody who is done');
});

test('the voice room: the players may be heard; a watcher, or anyone who only knows the id, may only listen', () => {
  const m = room(2);
  spectateMatch(m.code, 'eye', 'se', 'Eye');
  const vr = yavelaVoiceRoom(m.id);
  assert.deepEqual(yavelaVoiceRights(vr, 'p1'), { canPublish: true });
  assert.deepEqual(yavelaVoiceRights(vr, 'p2'), { canPublish: true });
  assert.deepEqual(yavelaVoiceRights(vr, 'eye'), { canPublish: false }, 'a watcher can be heard');
  assert.deepEqual(yavelaVoiceRights(vr, 'somebody_who_knows_the_id'), { canPublish: false });
  assert.deepEqual(yavelaVoiceRights(yavelaVoiceRoom('no_such_room'), 'p1'), { canPublish: false });
  assert.equal(yavelaVoiceRights('alias_x', 'p1'), null, 'another game\'s room was ruled on');
  assert.equal(yavelaVoiceRights('sensei_x', 'p1'), null);
});
