/** Tie rule "double_vote": 30 s defence for each tied player, then the room votes whether to punish both. */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { createRoom, addPlayer } from './roomService.js';
import { advancePhase, submitDoubleEliminationVote, allDoubleElimVotesSubmitted, setPhase } from './gameService.js';
import { getTeam } from './roleService.js';
import type { Room, Player, RoleKey } from '../types/index.js';

let n = 0;
function tiedRoom(): { room: Room; p: Player[] } {
  const room = createRoom(`td${++n}`, 'P0', null);
  const p: Player[] = [room.players.get(room.hostId)!];
  for (let i = 1; i < 7; i++) p.push(addPlayer(room, `td${n}-${i}`, `P${i}`, null));
  const roles: RoleKey[] = ['mafia', 'citizen', 'citizen', 'citizen', 'citizen', 'sheriff', 'doctor'];
  p.forEach((pl, i) => { pl.role = roles[i]!; pl.team = getTeam(roles[i]!); pl.isAlive = true; pl.isSpectator = false; });
  room.settings.tieVoteRule = 'double_vote';
  room.day = 1;
  room.nominations = new Map([[p[0]!.id, p[1]!.id], [p[2]!.id, p[3]!.id]]);
  setPhase(room, 'voting');
  // 2 votes for p1, 2 votes for p3 — a tie
  room.votes = new Map([[p[0]!.id, p[1]!.id], [p[4]!.id, p[1]!.id], [p[5]!.id, p[3]!.id], [p[6]!.id, p[3]!.id]]);
  return { room, p };
}

test('tie → 30 s defence each → runoff; majority yes sends both off with their final words', () => {
  const { room, p } = tiedRoom();
  assert.equal(advancePhase(room), 'trial_defense');
  assert.equal(room.timer, 30);
  assert.equal(advancePhase(room), 'trial_defense'); // second defender
  assert.equal(room.timer, 30);
  assert.equal(advancePhase(room), 'double_elim_vote');
  // candidates cannot vote; others can
  assert.throws(() => submitDoubleEliminationVote(room, p[1]!, true));
  for (const v of [p[0]!, p[2]!, p[4]!]) submitDoubleEliminationVote(room, v, true);
  submitDoubleEliminationVote(room, p[5]!, false);
  assert.equal(allDoubleElimVotesSubmitted(room), false);
  submitDoubleEliminationVote(room, p[6]!, false);
  assert.equal(allDoubleElimVotesSubmitted(room), true);
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(room.deathSpeakerId, p[1]!.id);
  assert.equal(room.timer, 60);
  assert.equal(advancePhase(room), 'final_words');
  assert.equal(room.deathSpeakerId, p[3]!.id);
  assert.equal(advancePhase(room), 'night');
  assert.equal(p[1]!.isAlive, false);
  assert.equal(p[3]!.isAlive, false);
});

test('majority no: both stay and the night comes', () => {
  const { room, p } = tiedRoom();
  advancePhase(room); advancePhase(room); advancePhase(room);
  for (const v of [p[0]!, p[2]!, p[4]!, p[5]!, p[6]!]) submitDoubleEliminationVote(room, v, v === p[0]! || v === p[2]! ? true : false);
  assert.equal(advancePhase(room), 'night');
  assert.ok(p[1]!.isAlive && p[3]!.isAlive);
});
