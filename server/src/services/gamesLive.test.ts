import { test } from 'node:test';
import { strict as assert } from 'assert';
import { countLive } from '../gamesLive.js';

test('counts the people at each game from the socket rooms, a person once, hidden watchers not at all', () => {
  const rooms = new Map<string, Set<string>>([
    ['lk:a', new Set(['s1', 's2', 's3'])],
    ['lk:b', new Set(['s3', 's4'])],          // s3 sits at two tables: counted once
    ['trust:x', new Set(['s5', 'hidden1'])],
    ['trust:y', new Set(['hidden2'])],        // only an unseen watcher: not a table
    ['room-uuid', new Set(['s6'])],           // not a game room
    ['spec:abc', new Set(['s7'])],
  ]);
  const out = countLive(rooms, sid => sid.startsWith('hidden'));
  assert.deepEqual(out.people, { lk: 4, trust: 1 });
  assert.deepEqual(out.tables, { lk: 2, trust: 1 });
});
