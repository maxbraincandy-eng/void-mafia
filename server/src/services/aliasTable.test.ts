/**
 * ალიასი — who is at the table, and what happens when somebody leaves, is removed or is handed it.
 *
 * Leaving used to end the match for everyone, whoever left. These pin down the other behaviour: a
 * player walking out is just gone, the table passes to someone else if it was theirs, and the
 * game only stops when it truly cannot go on.
 *
 *   npx tsx --test src/services/aliasTable.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveMatch, startMatch, startTurn, endTurn, markWord,
  kickFromTable, transferHost, nudge, tableOf, getSafeState, getMatch, listMatches, NUDGE_COOLDOWN_MS,
} from './aliasService.js';

/** Four players, two a side: host + three on team 0/1 alternately (the table balances itself). */
function four(tag: string) {
  const m = createMatch(`${tag}_a`, `${tag}_sa`, 'A', {});
  joinMatch(m.id, `${tag}_b`, `${tag}_sb`, 'B');
  joinMatch(m.id, `${tag}_c`, `${tag}_sc`, 'C');
  joinMatch(m.id, `${tag}_d`, `${tag}_sd`, 'D');
  return m;
}

test('a player who leaves in the middle of a game does not end it', () => {
  const m = four('t1');
  assert.ok(startMatch(m.id, 't1_a'));
  assert.ok(startTurn(m.id, 't1_a'));

  const after = leaveMatch(m.id, 't1_d');
  assert.ok(after, 'the table vanished');
  assert.equal(after!.status, 'play', 'the game was ended for everyone');
  assert.equal(after!.dissolved, false);
  assert.deepEqual(after!.players.map(p => p.userId).sort(), ['t1_a', 't1_b', 't1_c']);
  assert.ok(markWord(m.id, 't1_a', true), 'the game could not carry on');
  assert.equal(tableOf('t1_d'), null, 'they are still counted as being at the table');
});

test('when the describer leaves, their clock stops and the other team is up', () => {
  const m = four('t2');
  startMatch(m.id, 't2_a');
  startTurn(m.id, 't2_a');
  const team = m.turn!.team;

  leaveMatch(m.id, 't2_a');
  assert.ok(m.turn!.endsAt <= Date.now(), 'the clock of someone who left is still running');
  endTurn(m.id);
  assert.equal(m.turn, null);
  assert.notEqual(m.activeTeam, team);
  assert.equal(m.status, 'play');
});

test('the game only ends when a team has nobody left to play it', () => {
  const m = createMatch('t3_a', 't3_sa', 'A', {});
  joinMatch(m.id, 't3_b', 't3_sb', 'B');
  startMatch(m.id, 't3_a');
  const after = leaveMatch(m.id, 't3_b');
  assert.equal(after?.status, 'finished');
  assert.equal(after?.dissolved, true);
  assert.equal(after?.hostId, 't3_a');
});

test('when the host leaves the table is handed on — in the lobby and in play', () => {
  const lobby = createMatch('t4_a', 't4_sa', 'Aaa', {});
  joinMatch(lobby.id, 't4_b', 't4_sb', 'Bbb');
  joinMatch(lobby.id, 't4_c', 't4_sc', 'Ccc');
  assert.equal(listMatches().find(x => x.id === lobby.id)?.hostName, 'Aaa');
  const after = leaveMatch(lobby.id, 't4_a');
  assert.equal(after?.hostId, 't4_b', 'the table was not passed to the next player');
  assert.equal(after?.status, 'waiting', 'a lobby was closed because its host left');
  assert.equal(listMatches().find(x => x.id === lobby.id)?.hostName, 'Bbb', 'the open list still shows the old host');

  const m = four('t4p');
  startMatch(m.id, 't4p_a');
  const playing = leaveMatch(m.id, 't4p_a');
  assert.equal(playing?.status, 'play');
  assert.ok(playing?.hostId && playing.hostId !== 't4p_a');
});

test('only the host can hand the table over, and only to a player who is there', () => {
  const m = four('t5');
  assert.equal(transferHost(m.id, 't5_b', 't5_c'), null, 'someone who is not the host handed it over');
  assert.equal(transferHost(m.id, 't5_a', 't5_a'), null);
  assert.equal(transferHost(m.id, 't5_a', 'somebody_else'), null);
  spectateMatch(m.id, 't5_eye', 't5_se', 'Eye');
  assert.equal(transferHost(m.id, 't5_a', 't5_eye'), null, 'the table was given to a watcher');

  assert.equal(transferHost(m.id, 't5_a', 't5_c')?.hostId, 't5_c');
  assert.equal(getSafeState(m, 't5_c').canModerate, true);
  assert.equal(getSafeState(m, 't5_a').canModerate, false, 'the old host kept the powers');
  assert.equal(listMatches().find(x => x.id === m.id)?.hostName, 'C');
});

test('the host may remove a player, staff may remove anyone, and nobody else may', () => {
  const m = four('t6');
  assert.equal(kickFromTable(m.id, 't6_b', 't6_c'), null, 'a plain player removed someone');
  assert.equal(kickFromTable(m.id, 't6_a', 't6_a'), null, 'someone removed themselves');

  const out = kickFromTable(m.id, 't6_a', 't6_c');
  assert.equal(out?.target.userId, 't6_c');
  assert.equal(m.players.some(p => p.userId === 't6_c'), false);
  assert.equal(joinMatch(m.id, 't6_c', 't6_sc2', 'C'), null, 'someone removed sat straight back down');
  assert.equal(spectateMatch(m.id, 't6_c', 't6_sc2', 'C'), null, 'someone removed came back as a watcher');

  // Staff at the table — here, a moderator who is only watching — may remove the host themselves.
  spectateMatch(m.id, 't6_mod', 't6_smod', 'Mod', { staff: true });
  assert.equal(getSafeState(m, 't6_mod').canModerate, true);
  const host = kickFromTable(m.id, 't6_mod', 't6_a');
  assert.equal(host?.target.userId, 't6_a');
  assert.ok(m.hostId !== 't6_a', 'the table was left without a host');
  assert.equal(joinMatch(m.id, 't6_a', 't6_sa2', 'A'), null);
});

test('a watcher can be removed too, and the audience is told who is left', () => {
  const m = four('t7');
  spectateMatch(m.id, 't7_e1', 't7_s1', 'E1');
  spectateMatch(m.id, 't7_e2', 't7_s2', 'E2');
  const res = kickFromTable(m.id, 't7_a', 't7_e1');
  assert.equal(res?.target.userId, 't7_e1');
  assert.deepEqual(getSafeState(m, 't7_a').spectators.map(s => s.userId), ['t7_e2']);
});

test('"wake up" reaches a player, is rate-limited per pair, and is for players only', () => {
  const m = four('t8');
  spectateMatch(m.id, 't8_eye', 't8_se', 'Eye');
  const t0 = 1_000_000;
  const first = nudge(m.id, 't8_a', 't8_b', t0);
  assert.ok(first && first !== 'cooldown');
  assert.equal((first as { from: string }).from, 'A');
  assert.equal(nudge(m.id, 't8_a', 't8_b', t0 + 1000), 'cooldown', 'buzzed twice in a second');
  assert.ok(nudge(m.id, 't8_a', 't8_c', t0 + 1000) && nudge(m.id, 't8_a', 't8_c', t0 + 1000) === 'cooldown', 'a different player is a different cooldown');
  assert.ok(nudge(m.id, 't8_b', 't8_a', t0 + 1000) !== 'cooldown', 'the other way round is its own cooldown');
  assert.ok(nudge(m.id, 't8_a', 't8_b', t0 + NUDGE_COOLDOWN_MS + 1) !== 'cooldown');

  assert.equal(nudge(m.id, 't8_a', 't8_a', t0), null, 'woke themselves');
  assert.equal(nudge(m.id, 't8_eye', 't8_a', t0), null, 'a watcher woke a player');
  assert.equal(nudge(m.id, 't8_a', 't8_eye', t0), null, 'a watcher was woken');
  assert.equal(nudge(m.id, 't8_a', 'nobody', t0), null);
});

test('the table shows how each player looks, and who may remove people', () => {
  const m = createMatch('t9_a', 't9_sa', 'A', {}, { avatar: '🦊', avatarUrl: 'https://x.invalid/a.png', frame: 'frame_gold' });
  joinMatch(m.id, 't9_b', 't9_sb', 'B');
  const host = getSafeState(m, 't9_a');
  assert.deepEqual(
    { avatar: host.players[0]!.avatar, avatarUrl: host.players[0]!.avatarUrl, frame: host.players[0]!.frame },
    { avatar: '🦊', avatarUrl: 'https://x.invalid/a.png', frame: 'frame_gold' },
  );
  assert.deepEqual(host.players[1], { userId: 't9_b', nickname: 'B', seat: 1, connected: true, team: 1, avatar: '', avatarUrl: null, frame: null });
  assert.equal(host.canModerate, true);
  assert.equal(getSafeState(m, 't9_b').canModerate, false);
  // What anyone sees of the others never includes whether they are staff.
  assert.ok(!JSON.stringify(host).includes('staff'));
});

test('a person is at one table at a time, and tableOf says which', () => {
  const m = createMatch('t10_a', 't10_sa', 'A', {});
  assert.equal(tableOf('t10_a')?.id, m.id);
  leaveMatch(m.id, 't10_a');
  assert.equal(tableOf('t10_a'), null);
  assert.equal(getMatch(m.id), null, 'an empty table was kept');
});
