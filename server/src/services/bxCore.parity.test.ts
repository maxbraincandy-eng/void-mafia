/**
 * ბალისტიქსი — the phone and the server must play exactly the same match.
 *
 * services/bxCore.ts is a copy of client/src/components/ballistix/bxCore.ts. The server plays the match (every ball, every
 * hit, every goal); the phone moves its own bumper from the same file between two pictures, and plays the offline modes
 * on its own. If the two ever differ, the phone's bumper is pulled back at every picture. So: the copy is checked byte
 * for byte, and then — in case somebody "fixes" only one of them with the same text — a match with made-up thumbs is
 * played on both engines and has to come out the same.
 *
 *   npx tsx --test src/services/bxCore.parity.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as server from './bxCore.js';

const CLIENT_FILE = fileURLToPath(new URL('../../../client/src/components/ballistix/bxCore.ts', import.meta.url));
const SERVER_FILE = fileURLToPath(new URL('./bxCore.ts', import.meta.url));

test('the server\'s engine is the phone\'s engine, byte for byte', () => {
  assert.equal(readFileSync(SERVER_FILE, 'utf8'), readFileSync(CLIENT_FILE, 'utf8'),
    'services/bxCore.ts differs from client/src/components/ballistix/bxCore.ts — copy the client one over the server one (cp), never edit only one');
});

test('and it plays a match the same: four riders with made-up thumbs and computer players end in the same place', async () => {
  const client = await import(CLIENT_FILE) as typeof server;
  assert.equal(client.ENGINE, server.ENGINE);
  const seats: server.Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }, { char: 'mazana', team: 0 }, { char: 'toko', team: 1 }];
  for (const [seed, arena] of [[1, 'classic'], [99, 'bumpers'], [2024, 'pillar'], [31337, 'classic']] as const) {
    const a = client.newWorld(seats, seed, { arena, target: 50 }), b = server.newWorld(seats, seed, { arena, target: 50 });
    const ma = seats.map((_, k) => client.newMind(seed + k)), mb = seats.map((_, k) => server.newMind(seed + k));
    for (let i = 0; i < 1500; i++) {
      const thumbs = (k: number): server.Input => ({ x: Math.cos(i / (9 + k)), y: 0, dash: i % (60 + k * 9) === 0 ? 1 : 0, fire: i % 40 === 20 ? 1 : 0 });
      const ia = seats.map((_, k) => (k < 2 ? thumbs(k) : client.botInput(a, k, ma[k]!)));
      const ib = seats.map((_, k) => (k < 2 ? thumbs(k) : server.botInput(b, k, mb[k]!)));
      assert.deepEqual(ia, ib, `the thumbs of step ${i}, seed ${seed}`);
      client.step(a, ia); server.step(b, ib);
      assert.deepEqual(client.drain(a), server.drain(b), `what happened at step ${i}, seed ${seed}`);
      if (i % 100 === 0) assert.deepEqual(client.pack(a), server.pack(b), `step ${i}, seed ${seed}`);
    }
    assert.deepEqual(client.pack(a), server.pack(b), `seed ${seed}: the engines disagree at the end`);
    assert.ok(a.t > 40, 'a long enough match was played');
  }
});
