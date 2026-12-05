/**
 * Codenames — who is at the table, what a watcher sees of it, and what happens when somebody leaves, is
 * removed, is handed the table or is woken up.
 *
 * The secret of this game is the key card: which word is whose colour, and where the assassin is. Only
 * the spymasters see it until the game is over. A watcher is not a spymaster — not even a player — so it
 * is shown exactly what an operative is shown. That is asserted here on the serialized state, in every
 * phase, because a leak would be a colour in a JSON field nobody looks at.
 *
 *   npx tsx --test src/services/codenamesTable.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveSpectator, leaveMatch, switchTeam, setSpymaster, startMatch,
  giveClue, guessCard, passTurn, rematch, kickFromTable, transferHost, nudge, tableOf, resumeForUser,
  disconnectSocket, getSafeState, getMatch, listMatches, listWatchable, codenamesVoiceRights, codenamesVoiceRoom,
  NUDGE_COOLDOWN_MS, MAX_SPECTATORS, type CnMatch,
} from './codenamesService.js';

/**
 * Four players in a lobby, two a side (the table balances itself: a, c on team 0; b, d on team 1), with
 * a and b as the spymasters.
 */
function four(tag: string): CnMatch {
  const m = createMatch(`${tag}_a`, `${tag}_sa`, 'A', {});
  joinMatch(m.id, `${tag}_b`, `${tag}_sb`, 'B');
  joinMatch(m.id, `${tag}_c`, `${tag}_sc`, 'C');
  joinMatch(m.id, `${tag}_d`, `${tag}_sd`, 'D');
  setSpymaster(m.id, `${tag}_a`);
  setSpymaster(m.id, `${tag}_b`);
  return m;
}

/** Six: a, c, e on team 0; b, d, f on team 1; spymasters a and b. */
function six(tag: string): CnMatch {
  const m = four(tag);
  joinMatch(m.id, `${tag}_e`, `${tag}_se`, 'E');
  joinMatch(m.id, `${tag}_f`, `${tag}_sf`, 'F');
  return m;
}

const watch = (m: CnMatch, id: string, who?: { staff?: boolean }) => {
  const r = spectateMatch(m.id, id, `${id}_sock`, id.toUpperCase(), who);
  assert.ok(r, 'the watcher was not let in');
  return r!;
};

/** Every colour the viewer is shown, as JSON — the whole state, not one field. */
const hiddenColours = (m: CnMatch, viewer: string) => {
  const s = getSafeState(m, viewer);
  return { s, json: JSON.stringify(s), unrevealedShown: s.board.filter(c => !c.revealed && c.color !== null).length };
};

/** The spymaster of the team whose turn it is, and one of its operatives. */
const turnSeats = (m: CnMatch) => {
  const sm = m.players.find(p => p.team === m.turnTeam && p.isSpymaster)!;
  const op = m.players.find(p => p.team === m.turnTeam && !p.isSpymaster)!;
  return { sm: sm.userId, op: op.userId };
};

// ── Watching ───────────────────────────────────────────────────────────────────

test('a watcher sees the table but is not at it, and the players see who is watching', () => {
  const m = four('w1');
  const r = watch(m, 'w1_eye');
  assert.equal(r.isNew, true);
  assert.equal(m.players.length, 4, 'a watcher was counted as a player');
  const eye = getSafeState(m, 'w1_eye');
  assert.equal(eye.amSpectator, true);
  assert.equal(eye.myTeam, null);
  assert.equal(eye.amSpymaster, false);
  assert.equal(eye.canModerate, false);
  const host = getSafeState(m, 'w1_a');
  assert.equal(host.amSpectator, false);
  assert.deepEqual(host.spectators, [{ userId: 'w1_eye', nickname: 'W1_EYE', avatar: '', avatarUrl: null, frame: null }]);
  assert.deepEqual(eye.spectators, host.spectators);
  assert.ok(!JSON.stringify(eye).includes('socketId'));
  assert.ok(!JSON.stringify(host).includes('staff'), 'whether somebody is staff was shown');
});

test('THE KEY never reaches a watcher — in the lobby, in play, after guesses — only once the game is over', () => {
  const m = four('w2');
  watch(m, 'w2_eye');
  // lobby: no board at all
  assert.equal(hiddenColours(m, 'w2_eye').s.board.length, 0);

  assert.ok(startMatch(m.id, 'w2_a'));
  // play, before anything is turned: the spymaster sees all 25, the watcher and an operative none
  assert.equal(hiddenColours(m, 'w2_a').unrevealedShown, 25, 'the spymaster cannot see the key');
  const eye = hiddenColours(m, 'w2_eye');
  assert.equal(eye.unrevealedShown, 0, 'a watcher was shown the key');
  assert.ok(eye.s.board.every(c => c.color === null));
  assert.ok(!/"color":[0-3]/.test(eye.json), 'a colour is somewhere in the watcher\'s state');
  assert.deepEqual(eye.s.board, hiddenColours(m, 'w2_c').s.board, 'a watcher sees something an operative does not');

  // play, after a clue and a guess of a card of the team's own colour: that card, and only that card
  const { sm, op } = turnSeats(m);
  assert.ok(giveClue(m.id, sm, 'ქარი', 2));
  const own = m.board.findIndex(c => c.color === m.turnTeam);
  assert.ok(guessCard(m.id, op, own));
  const after = hiddenColours(m, 'w2_eye');
  assert.equal(after.unrevealedShown, 0, 'a watcher was shown a card that is still face down');
  assert.equal(after.s.board.filter(c => c.color !== null).length, 1);
  assert.equal(after.s.board[own]!.color, m.board[own]!.color);
  assert.deepEqual(after.s.board, hiddenColours(m, 'w2_d').s.board);

  // the assassin: the game is over, now everyone — the watcher too — may see the whole board
  const { op: op2, sm: sm2 } = turnSeats(m);
  if (!m.clue) assert.ok(giveClue(m.id, sm2, 'წყალი', 1));
  const killer = m.board.findIndex(c => c.color === 3);
  assert.ok(guessCard(m.id, op2, killer));
  assert.equal(m.status, 'finished');
  assert.equal(hiddenColours(m, 'w2_eye').s.board.filter(c => c.color === null).length, 0, 'the board was not shown at the end');
});

test('a watcher cannot do anything a player does', () => {
  const m = four('w3');
  watch(m, 'w3_eye');
  assert.equal(switchTeam(m.id, 'w3_eye'), null);
  assert.equal(setSpymaster(m.id, 'w3_eye'), null);
  assert.equal(startMatch(m.id, 'w3_eye'), null);
  assert.ok(startMatch(m.id, 'w3_a'));
  assert.equal(giveClue(m.id, 'w3_eye', 'x', 1), null);
  const { sm } = turnSeats(m);
  assert.ok(giveClue(m.id, sm, 'x', 1));
  assert.equal(guessCard(m.id, 'w3_eye', 0), null, 'a watcher turned a card');
  assert.equal(passTurn(m.id, 'w3_eye'), null);
  assert.ok(m.board.every(c => !c.revealed));
  m.status = 'finished';
  assert.equal(rematch(m.id, 'w3_eye'), null);
});

test('a watcher is not counted to start, to fill the table, or on the open list', () => {
  const m = createMatch('w4_a', 'w4_sa', 'A', { maxPlayers: 4 });
  joinMatch(m.id, 'w4_b', 'w4_sb', 'B');
  joinMatch(m.id, 'w4_c', 'w4_sc', 'C');
  for (let i = 0; i < 5; i++) watch(m, `w4_eye${i}`);
  assert.equal(listMatches().find(x => x.id === m.id)?.playerCount, 3);
  assert.ok(joinMatch(m.id, 'w4_d', 'w4_sd', 'D'), 'the watchers took the last seat');
  assert.equal(joinMatch(m.id, 'w4_e', 'w4_se', 'E'), null);
  setSpymaster(m.id, 'w4_a');
  // team 1 has b and d but no spymaster: the watchers do not make up for it
  assert.equal(startMatch(m.id, 'w4_a'), null);
  setSpymaster(m.id, 'w4_b');
  assert.ok(startMatch(m.id, 'w4_a'));
  const w = listWatchable().find(x => x.id === m.id);
  assert.equal(w?.status, 'play');
  assert.equal(w?.spectatorCount, 5);
  assert.equal(listMatches().some(x => x.id === m.id), false, 'a running table is offered to join');
});

test('a player asking to watch their own table is still a player; a finished table cannot be watched; the audience has a limit', () => {
  const m = four('w5');
  assert.equal(spectateMatch(m.id, 'w5_c', 'w5_sc2', 'C')?.isNew, false);
  assert.equal(m.spectators.length, 0);
  assert.equal(getSafeState(m, 'w5_c').amSpectator, false);
  for (let i = 0; i < MAX_SPECTATORS; i++) watch(m, `w5_eye${i}`);
  assert.equal(spectateMatch(m.id, 'w5_toomany', 'x', 'X'), null);
  m.status = 'finished';
  assert.equal(spectateMatch(m.id, 'w5_late', 'y', 'Y'), null);
});

test('a watcher of the lobby can take a seat, and is then no longer in the audience', () => {
  const m = four('w6');
  watch(m, 'w6_eye');
  assert.ok(joinMatch(m.id, 'w6_eye', 'w6_eye_sock2', 'Eye'));
  assert.equal(m.spectators.length, 0);
  assert.equal(getSafeState(m, 'w6_eye').amSpectator, false);
});

test('a watcher can walk out, drop out, and come back; the game does not notice', () => {
  const m = four('w7');
  startMatch(m.id, 'w7_a');
  watch(m, 'w7_e1'); watch(m, 'w7_e2');
  assert.equal(resumeForUser('w7_e1', 'w7_e1_new')?.id, m.id);
  assert.equal(m.spectators.find(s => s.userId === 'w7_e1')!.socketId, 'w7_e1_new');
  assert.equal(disconnectSocket('w7_e1_new'), m.id);
  assert.equal(m.spectators.some(s => s.userId === 'w7_e1'), false, 'a dropped watcher is still watching');
  assert.equal(resumeForUser('w7_e1', 'w7_e1_again'), null, 'a dropped watcher was held a place');
  assert.ok(leaveSpectator(m.id, 'w7_e2'));
  assert.equal(tableOf('w7_e2'), null);
  assert.equal(m.status, 'play');
  assert.equal(m.players.length, 4);
});

// ── Leaving ────────────────────────────────────────────────────────────────────

test('an operative who leaves mid-game does not end it when the team still has one', () => {
  const m = six('l1');
  startMatch(m.id, 'l1_a');
  const after = leaveMatch(m.id, 'l1_e');
  assert.equal(after?.status, 'play', 'the game was ended for everyone');
  assert.equal(after?.dissolved, false);
  assert.equal(tableOf('l1_e'), null);
  assert.deepEqual(m.players.map(p => p.seat), [0, 1, 2, 3, 4]);
  const { sm, op } = turnSeats(m);
  assert.ok(giveClue(m.id, sm, 'x', 1), 'the game could not carry on');
  assert.ok(passTurn(m.id, op));
});

test('a spymaster who leaves mid-game is replaced by an operative of the same team — a connected one first', () => {
  const m = six('l2');
  startMatch(m.id, 'l2_a');
  disconnectSocket('l2_sc');                        // c (team 0) has dropped; e (team 0) is there
  assert.equal(m.players.find(p => p.userId === 'l2_c')?.connected, false);
  leaveMatch(m.id, 'l2_a');
  assert.equal(m.status, 'play');
  const team0 = m.players.filter(p => p.team === 0);
  assert.deepEqual(team0.filter(p => p.isSpymaster).map(p => p.userId), ['l2_e'], 'the key went to the wrong player');
  // the new spymaster sees the key, and can give the clue if it is their team's turn
  assert.equal(getSafeState(m, 'l2_e').amSpymaster, true);
  assert.equal(getSafeState(m, 'l2_e').board.filter(c => c.color !== null).length, 25);
  m.turnTeam = 0; m.clue = null;
  assert.ok(giveClue(m.id, 'l2_e', 'x', 1));
  // and the old host's table passed on to somebody connected
  assert.ok(m.hostId !== 'l2_a' && m.players.find(p => p.userId === m.hostId)?.connected);
});

test('a spymaster leaving in the middle of their own team\'s guessing does not stall the turn', () => {
  const m = six('l3');
  startMatch(m.id, 'l3_a');
  const { sm } = turnSeats(m);
  assert.ok(giveClue(m.id, sm, 'x', 2));
  leaveMatch(m.id, sm);
  assert.equal(m.status, 'play');
  const { sm: newSm, op } = turnSeats(m);
  assert.ok(newSm && op && newSm !== sm);
  assert.ok(passTurn(m.id, op), 'the operatives could not carry on with the clue they had');
  const next = turnSeats(m);
  assert.ok(giveClue(m.id, next.sm, 'y', 1));
});

test('a team left with fewer than two players cannot be played: the game ends as dissolved', () => {
  const m = four('l4');
  watch(m, 'l4_eye');
  startMatch(m.id, 'l4_a');
  const after = leaveMatch(m.id, 'l4_d');   // team 1 is now b alone
  assert.equal(after?.status, 'finished');
  assert.equal(after?.dissolved, true);
  assert.equal(after?.winner, null);
  assert.equal(after?.clue, null);
  assert.equal(getSafeState(m, 'l4_eye').dissolved, true, 'the watcher was not told');
  assert.equal(listWatchable().some(x => x.id === m.id), false);
  // the ones left can start again
  assert.ok(rematch(m.id, m.hostId));
  assert.equal(m.status, 'waiting');
  assert.equal(m.dissolved, false);
});

test('a spymaster leaving a team of two ends the game (nobody left to guess)', () => {
  const m = four('l5');
  startMatch(m.id, 'l5_a');
  const after = leaveMatch(m.id, 'l5_b');
  assert.equal(after?.dissolved, true);
  assert.equal(after?.hostId, 'l5_a');
});

test('the host leaving hands the table on — in the lobby, in play and on the results', () => {
  const lobby = four('l6');
  assert.equal(listMatches().find(x => x.id === lobby.id)?.hostName, 'A');
  const after = leaveMatch(lobby.id, 'l6_a');
  assert.equal(after?.status, 'waiting', 'a lobby was closed because its host left');
  assert.equal(after?.hostId, 'l6_b');
  assert.equal(listMatches().find(x => x.id === lobby.id)?.hostName, 'B');

  const m = six('l6p');
  startMatch(m.id, 'l6p_a');
  disconnectSocket('l6p_sb');
  const playing = leaveMatch(m.id, 'l6p_a');
  assert.equal(playing?.status, 'play');
  assert.equal(playing?.hostId, 'l6p_c', 'the table went to somebody who is not there');

  const done = four('l6f');
  startMatch(done.id, 'l6f_a');
  done.status = 'finished';
  assert.equal(leaveMatch(done.id, 'l6f_a')?.hostId, 'l6f_b');
  assert.ok(rematch(done.id, 'l6f_b'));
});

test('when the last player goes the watchers are told, and the table goes when they do', () => {
  const m = createMatch('l7_a', 'l7_sa', 'A', {});
  watch(m, 'l7_eye');
  const left = leaveMatch(m.id, 'l7_a');
  assert.ok(left, 'the table vanished under its watcher');
  assert.equal(getSafeState(left!, 'l7_eye').dissolved, true);
  assert.equal(getSafeState(left!, 'l7_eye').status, 'finished');
  assert.equal(leaveSpectator(m.id, 'l7_eye'), null);
  assert.equal(getMatch(m.id), null);

  const empty = createMatch('l8_a', 'l8_sa', 'A', {});
  assert.equal(leaveMatch(empty.id, 'l8_a'), null);
  assert.equal(getMatch(empty.id), null);
});

test('a phone dropping mid-game keeps the seat; in the lobby it is gone', () => {
  const m = four('l9');
  startMatch(m.id, 'l9_a');
  disconnectSocket('l9_sc');
  assert.equal(m.players.length, 4);
  assert.equal(m.status, 'play');
  assert.equal(resumeForUser('l9_c', 'l9_sc2')?.id, m.id);
  assert.equal(m.players.find(p => p.userId === 'l9_c')?.connected, true);

  const lobby = four('l9l');
  disconnectSocket('l9l_sa');
  assert.equal(lobby.players.length, 3);
  assert.equal(lobby.hostId, 'l9l_b');
});

// ── Removing, handing over, waking up ──────────────────────────────────────────

test('the host may remove a player, staff may remove anyone, nobody else may; the removed do not get back in', () => {
  const m = six('k1');
  assert.equal(kickFromTable(m.id, 'k1_b', 'k1_c'), null, 'a plain player removed somebody');
  assert.equal(kickFromTable(m.id, 'k1_a', 'k1_a'), null);
  startMatch(m.id, 'k1_a');
  const out = kickFromTable(m.id, 'k1_a', 'k1_e');
  assert.equal(out?.target.userId, 'k1_e');
  assert.equal(m.status, 'play', 'removing an operative ended the game');
  m.status = 'finished'; rematch(m.id, 'k1_a');
  assert.equal(joinMatch(m.id, 'k1_e', 'k1_se2', 'E'), null, 'the removed sat straight back down');
  assert.equal(spectateMatch(m.id, 'k1_e', 'k1_se2', 'E'), null, 'the removed came back as a watcher');

  watch(m, 'k1_mod', { staff: true });
  assert.equal(getSafeState(m, 'k1_mod').canModerate, true);
  const host = kickFromTable(m.id, 'k1_mod', 'k1_a');
  assert.equal(host?.target.userId, 'k1_a');
  assert.ok(m.hostId !== 'k1_a');
  watch(m, 'k1_eye');
  assert.equal(kickFromTable(m.id, m.hostId, 'k1_eye')?.target.userId, 'k1_eye');
  assert.deepEqual(getSafeState(m, m.hostId).spectators.map(s => s.userId), ['k1_mod']);
});

test('removing a spymaster mid-game promotes a teammate, or dissolves a team of two', () => {
  const m = six('k2');
  startMatch(m.id, 'k2_a');
  kickFromTable(m.id, 'k2_a', 'k2_b');
  assert.equal(m.status, 'play');
  assert.equal(m.players.filter(p => p.team === 1 && p.isSpymaster).length, 1);
  kickFromTable(m.id, 'k2_a', 'k2_d');
  assert.equal(m.dissolved, true);
});

test('only the host hands the table over, and only to a player who is there', () => {
  const m = four('h1');
  watch(m, 'h1_eye');
  assert.equal(transferHost(m.id, 'h1_b', 'h1_c'), null);
  assert.equal(transferHost(m.id, 'h1_a', 'h1_a'), null);
  assert.equal(transferHost(m.id, 'h1_a', 'h1_eye'), null, 'the table was handed to a watcher');
  disconnectSocket('h1_sd'); // lobby: d is gone
  assert.equal(transferHost(m.id, 'h1_a', 'h1_d'), null);
  assert.equal(transferHost(m.id, 'h1_a', 'h1_c')?.hostId, 'h1_c');
  assert.equal(getSafeState(m, 'h1_c').canModerate, true);
  assert.equal(getSafeState(m, 'h1_a').canModerate, false);
  assert.equal(listMatches().find(x => x.id === m.id)?.hostName, 'C');
});

test('"wake up" is for players, never oneself, once every few seconds per pair', () => {
  const m = four('n1');
  watch(m, 'n1_eye');
  const t0 = 5_000_000;
  const first = nudge(m.id, 'n1_a', 'n1_b', t0);
  assert.ok(first && first !== 'cooldown');
  assert.equal((first as { from: string }).from, 'A');
  assert.equal(nudge(m.id, 'n1_a', 'n1_b', t0 + 1000), 'cooldown');
  assert.notEqual(nudge(m.id, 'n1_b', 'n1_a', t0 + 1000), 'cooldown');
  assert.notEqual(nudge(m.id, 'n1_a', 'n1_b', t0 + NUDGE_COOLDOWN_MS + 1), 'cooldown');
  assert.equal(nudge(m.id, 'n1_a', 'n1_a', t0), null);
  assert.equal(nudge(m.id, 'n1_eye', 'n1_a', t0), null, 'a watcher woke a player');
  assert.equal(nudge(m.id, 'n1_a', 'n1_eye', t0), null, 'a watcher was woken');
});

test('the table shows how each player looks', () => {
  const m = createMatch('lk_a', 'lk_sa', 'A', {}, { avatar: '🦊', avatarUrl: 'https://x.invalid/a.png', frame: 'frame_gold' });
  joinMatch(m.id, 'lk_b', 'lk_sb', 'B');
  const s = getSafeState(m, 'lk_b');
  assert.deepEqual(s.players[0], { userId: 'lk_a', nickname: 'A', seat: 0, connected: true, team: 0, isSpymaster: false, avatar: '🦊', avatarUrl: 'https://x.invalid/a.png', frame: 'frame_gold' });
  assert.equal(s.hostId, 'lk_a');
});

test('one table at a time: tableOf knows where a player or a watcher is', () => {
  const m = createMatch('o1_a', 'o1_sa', 'A', {});
  const other = createMatch('o1_b', 'o1_sb', 'B', {});
  watch(other, 'o1_eye');
  assert.equal(tableOf('o1_a')?.id, m.id);
  assert.equal(tableOf('o1_eye')?.id, other.id);
  leaveSpectator(other.id, 'o1_eye');
  assert.equal(tableOf('o1_eye'), null);
});

// ── Voice ──────────────────────────────────────────────────────────────────────

test('only the players are heard in the voice room', () => {
  const m = four('v1');
  watch(m, 'v1_eye');
  const room = codenamesVoiceRoom(m.id);
  assert.equal(room, `codenames_${m.id}`);
  assert.deepEqual(codenamesVoiceRights(room, 'v1_a'), { canPublish: true });
  assert.deepEqual(codenamesVoiceRights(room, 'v1_eye'), { canPublish: false }, 'a watcher can be heard');
  assert.deepEqual(codenamesVoiceRights(room, 'stranger'), { canPublish: false });
  assert.deepEqual(codenamesVoiceRights(codenamesVoiceRoom('nope'), 'v1_a'), { canPublish: false });
  assert.equal(codenamesVoiceRights('alias_' + m.id, 'v1_a'), null, 'another game\'s room was ruled on');
});
