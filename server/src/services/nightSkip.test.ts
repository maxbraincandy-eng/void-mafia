/** Night skip: every player with a night role may pass; the night ends without waiting, and a skip is not an action. */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { createRoom, addPlayer } from './roomService.js';
import { submitNightAction, skipNight, allNightActionsSubmitted, resolveNight } from './gameService.js';
import { getTeam } from './roleService.js';
import type { Room, Player, RoleKey } from '../types/index.js';

let n = 0;
function table(roles: RoleKey[]): { room: Room; p: Player[] } {
  const room = createRoom(`sk${++n}`, 'P0', null);
  const p: Player[] = [room.players.get(room.hostId)!];
  for (let i = 1; i < roles.length; i++) p.push(addPlayer(room, `sk${n}-${i}`, `P${i}`, null));
  p.forEach((pl, i) => { pl.role = roles[i]!; pl.team = getTeam(roles[i]!); pl.isAlive = true; pl.isSpectator = false; });
  room.phase = 'night'; room.nightActions = new Map();
  return { room, p };
}

test('a mafia member can skip; the night waits for the others, then ends', () => {
  const { room, p } = table(['mafia', 'don', 'doctor', 'citizen', 'citizen']);
  skipNight(room, p[0]!);
  assert.equal(p[0]!.hasActedThisPhase, true);
  assert.equal(allNightActionsSubmitted(room), false);
  skipNight(room, p[2]!);
  assert.equal(allNightActionsSubmitted(room), false);
  submitNightAction(room, p[1]!, p[3]!.id);
  assert.equal(allNightActionsSubmitted(room), false, 'a choice that is not locked is not done');
  skipNight(room, p[1]!);
  assert.equal(allNightActionsSubmitted(room), true);
  resolveNight(room);
  assert.equal(p[3]!.isAlive, false); // the don's lone vote still kills
});

test('everyone skipping ends the night with no death', () => {
  const { room, p } = table(['mafia', 'sheriff', 'citizen', 'citizen']);
  skipNight(room, p[0]!); skipNight(room, p[1]!);
  assert.equal(allNightActionsSubmitted(room), true);
  resolveNight(room);
  assert.ok(p.every(x => x.isAlive));
});

test('a citizen has no night role to skip; a locked choice cannot change; skips do not carry to the next night', () => {
  const { room, p } = table(['mafia', 'citizen', 'citizen', 'sheriff']);
  assert.throws(() => skipNight(room, p[1]!));
  submitNightAction(room, p[0]!, p[1]!.id);
  skipNight(room, p[0]!);                                       // locks the choice
  assert.throws(() => skipNight(room, p[0]!));
  assert.throws(() => submitNightAction(room, p[0]!, p[2]!.id));
  submitNightAction(room, p[3]!, p[0]!.id);                     // the sheriff: one tap, final
  assert.throws(() => submitNightAction(room, p[3]!, p[2]!.id));
  assert.throws(() => skipNight(room, p[3]!));
  assert.equal(allNightActionsSubmitted(room), true);
  room.nightActions = new Map(); room.phase = 'night'; // next night
  assert.equal(allNightActionsSubmitted(room), false);
});
