/**
 * New Year in classic Mafia: Santa Claus, through the real night resolution, vote count and deck builders.
 *
 *   npx tsx --test src/services/mafiaNewYear.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'assert';

import { createRoom, addPlayer } from './roomService.js';
import { resolveNight, submitNightAction, submitVote, resolveVotes, allNightActionsSubmitted, checkWin } from './gameService.js';
import { buildAutoRoleDeck, buildRoleDeck, getTeam } from './roleService.js';
import { isMafiaNewYear, santaState, resetSanta } from './newYear.js';
import type { Room, Player, RoleKey } from '../types/index.js';

const tbilisi = (y: number, m: number, d: number, h = 12) => Date.UTC(y, m - 1, d, h - 4);
const DEC_IN = tbilisi(2026, 12, 15);
const OCT = tbilisi(2026, 10, 15);

let n = 0;
function table(roles: RoleKey[]): { room: Room; p: Player[] } {
  const room = createRoom(`ny${++n}`, 'P0', null);
  const p: Player[] = [room.players.get(room.hostId)!];
  for (let i = 1; i < roles.length; i++) p.push(addPlayer(room, `ny${n}-${i}`, `P${i}`, null));
  p.forEach((pl, i) => { pl.role = roles[i]!; pl.team = getTeam(roles[i]!); pl.isAlive = true; pl.isSpectator = false; });
  room.phase = 'night';
  room.nightActions = new Map();
  return { room, p };
}
/** The next night in the same room. */
function nextNight(room: Room, p: Player[]): void {
  room.nightActions = new Map();
  room.phase = 'night';
  for (const pl of p) pl.hasActedThisPhase = false;
  room.day += 1;
}

test('the season: 11 December to 14 January, Tbilisi time', () => {
  assert.equal(isMafiaNewYear(tbilisi(2026, 12, 10, 23)), false);
  assert.equal(isMafiaNewYear(tbilisi(2026, 12, 11, 0) + 1000), true);
  assert.equal(isMafiaNewYear(tbilisi(2026, 12, 31, 23)), true);
  assert.equal(isMafiaNewYear(tbilisi(2027, 1, 1, 0) + 1000), true);
  assert.equal(isMafiaNewYear(tbilisi(2027, 1, 14, 23)), true);
  assert.equal(isMafiaNewYear(tbilisi(2027, 1, 15, 0) + 1000), false);
  assert.equal(isMafiaNewYear(OCT), false);
});

test('Santa is on the town\'s side and wakes at night', () => {
  assert.equal(getTeam('santa'), 'town');
});

test('the auto deck has a Santa in the season from six players up, never below, never out of the season', () => {
  for (const count of [6, 7, 8, 9, 10, 12, 15]) {
    const deck = buildAutoRoleDeck(count, DEC_IN, () => 0.3);
    assert.equal(deck.filter(r => r === 'santa').length, 1, `${count} players`);
    assert.equal(deck.length, count);
  }
  assert.equal(buildAutoRoleDeck(5, DEC_IN).includes('santa'), false);
  assert.equal(buildAutoRoleDeck(4, DEC_IN).includes('santa'), false);
  assert.equal(buildAutoRoleDeck(9, OCT).includes('santa'), false);
  assert.equal(buildAutoRoleDeck(9, tbilisi(2027, 2, 1)).includes('santa'), false);
});

test('a Santa asked for in the room\'s settings is dealt only in the season, and only one', () => {
  const room = createRoom('nyset', 'P0', null);
  room.settings.roles = { mafia: 1, sheriff: 1, santa: 3 } as typeof room.settings.roles;
  assert.equal(buildRoleDeck(room.settings, 8, DEC_IN).filter(r => r === 'santa').length, 1);
  assert.equal(buildRoleDeck(room.settings, 8, tbilisi(2027, 3, 1)).filter(r => r === 'santa').length, 0);
});

test('a gift protects: the mafia\'s kill on the gifted player does nothing, and the dawn is told who got it', () => {
  const { room, p } = table(['santa', 'citizen', 'mafia', 'citizen', 'citizen']);
  submitNightAction(room, p[0]!, p[1]!.id);          // gift to the citizen
  submitNightAction(room, p[2]!, p[1]!.id);          // the mafia go for the same one
  resolveNight(room);
  assert.equal(p[1]!.isAlive, true);
  assert.equal(room.killedLastNight.length, 0);
  assert.equal(room.savedLastNight, true);
  assert.deepEqual(santaState(room).gifted, [p[1]!.id]);
  assert.ok(santaState(room).double.has(p[1]!.id));
});

test('a gift does not stop a werewolf\'s maul, and a gift to somebody else leaves the mafia\'s kill alone', () => {
  const wolf = table(['santa', 'citizen', 'werewolf', 'citizen', 'citizen']);
  wolf.room.day = 2;                                  // a full moon
  submitNightAction(wolf.room, wolf.p[0]!, wolf.p[1]!.id);
  submitNightAction(wolf.room, wolf.p[2]!, wolf.p[1]!.id);
  resolveNight(wolf.room);
  assert.equal(wolf.p[1]!.isAlive, false, 'nothing saves the beast\'s prey');

  const other = table(['santa', 'citizen', 'mafia', 'citizen', 'citizen']);
  submitNightAction(other.room, other.p[0]!, other.p[3]!.id);
  submitNightAction(other.room, other.p[2]!, other.p[1]!.id);
  resolveNight(other.room);
  assert.equal(other.p[1]!.isAlive, false);
});

test('not the same player two nights in a row; himself once a game', () => {
  const { room, p } = table(['santa', 'citizen', 'mafia', 'citizen', 'citizen']);
  submitNightAction(room, p[0]!, p[1]!.id);
  resolveNight(room);
  nextNight(room, p);
  assert.throws(() => submitNightAction(room, p[0]!, p[1]!.id), /ზედიზედ/);
  submitNightAction(room, p[0]!, p[0]!.id);          // himself, the first time
  resolveNight(room);
  assert.equal(santaState(room).selfUsed, true);
  nextNight(room, p);
  assert.throws(() => submitNightAction(room, p[0]!, p[0]!.id), /ერთხელ/);
  submitNightAction(room, p[0]!, p[1]!.id);          // and the citizen again, now that a night has passed
  resolveNight(room);
  assert.equal(santaState(room).last, p[1]!.id);
});

test('the gifted vote counts twice, and only for the day after; the mayor\'s double is not tripled', () => {
  const { room, p } = table(['santa', 'citizen', 'mafia', 'citizen', 'mayor', 'citizen']);
  submitNightAction(room, p[0]!, p[1]!.id);
  resolveNight(room);
  room.phase = 'voting';
  room.tribunalCandidates = [p[3]!.id, p[5]!.id];
  room.votes = new Map();
  submitVote(room, p[1]!, p[3]!.id);                 // the gifted: 2
  submitVote(room, p[4]!, p[5]!.id);                 // the mayor: 2
  submitVote(room, p[2]!, p[5]!.id);                 // one more for p5: 3 in all
  assert.equal(resolveVotes(room), p[5]!.id);
  // a gifted mayor is still two, not four: 2 against three plain votes loses
  const m = table(['santa', 'mayor', 'mafia', 'citizen', 'citizen', 'citizen']);
  submitNightAction(m.room, m.p[0]!, m.p[1]!.id);
  resolveNight(m.room);
  m.room.phase = 'voting'; m.room.tribunalCandidates = [m.p[3]!.id, m.p[4]!.id]; m.room.votes = new Map();
  submitVote(m.room, m.p[1]!, m.p[3]!.id);
  submitVote(m.room, m.p[2]!, m.p[4]!.id);
  submitVote(m.room, m.p[0]!, m.p[4]!.id);
  submitVote(m.room, m.p[5]!, m.p[4]!.id);
  assert.equal(resolveVotes(m.room), m.p[4]!.id);
});

test('after the next night the double vote is gone', () => {
  const { room, p } = table(['santa', 'citizen', 'mafia', 'citizen', 'citizen']);
  submitNightAction(room, p[0]!, p[1]!.id);
  resolveNight(room);
  assert.ok(santaState(room).double.has(p[1]!.id));
  nextNight(room, p);
  submitNightAction(room, p[0]!, p[3]!.id);
  resolveNight(room);
  assert.equal(santaState(room).double.has(p[1]!.id), false);
  assert.ok(santaState(room).double.has(p[3]!.id));
});

test('a roleblocked Santa leaves no gift; the night waits for him like for any waking role; a new game starts clean', () => {
  const { room, p } = table(['santa', 'citizen', 'escort', 'mafia', 'citizen']);
  submitNightAction(room, p[2]!, p[0]!.id);          // the escort blocks Santa
  submitNightAction(room, p[0]!, p[1]!.id);
  resolveNight(room);
  assert.deepEqual(santaState(room).gifted, []);
  assert.equal(allNightActionsSubmitted(room), false, 'the mafia has not acted yet');
  santaState(room).selfUsed = true;
  resetSanta(room);
  assert.equal(santaState(room).selfUsed, false);
});

test('Santa counts as the town when the win is checked', () => {
  const { room } = table(['santa', 'citizen', 'mafia']);
  assert.equal(checkWin(room), false);
});
