/** Host option: no common debate — the day opens with the speech circle, clockwise, next seat opens the next day. */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { createRoom, addPlayer } from './roomService.js';
import { setPhase } from './gameService.js';
import type { Room } from '../types/index.js';

let n = 0;
function table(skip: boolean, count = 5): Room {
  const room = createRoom(`sd${++n}`, 'P0', null);
  for (let i = 1; i < count; i++) addPlayer(room, `sd${n}-${i}`, `P${i}`, null);
  for (const p of room.players.values()) { p.isAlive = true; p.isSpectator = false; }
  room.settings.skipDebate = skip;
  room.day = 1;
  return room;
}

test('off: the day is a debate first', () => {
  const room = table(false);
  setPhase(room, 'day');
  assert.equal(room.phase, 'day');
});

test('on: the day goes straight to the circle; day 1 random opener, clockwise by seat', () => {
  const room = table(true);
  setPhase(room, 'day');
  assert.equal(room.phase, 'speech');
  const seats = room.speechOrder.map(id => room.players.get(id)!.seat);
  assert.equal(seats.length, 5);
  for (let i = 1; i < seats.length; i++) assert.ok(seats[i]! > seats[i - 1]! || seats[i]! < seats[0]!); // wraps once at most
  assert.deepEqual([...seats].sort((a, b) => a - b), [1, 2, 3, 4, 5]);
});

test('on: each next day opens with the seat after yesterday\'s opener', () => {
  const room = table(true);
  setPhase(room, 'day');
  let prev = room.players.get(room.speechOrder[0]!)!.seat;
  for (let d = 2; d <= 7; d++) {
    room.day = d;
    setPhase(room, 'day');
    const open = room.players.get(room.speechOrder[0]!)!.seat;
    assert.equal(open, prev === 5 ? 1 : prev + 1);
    prev = open;
  }
});

test('Don mode keeps its own day flow', () => {
  const room = table(true);
  room.settings.donMode = true;
  setPhase(room, 'day');
  assert.equal(room.phase, 'day');
});
