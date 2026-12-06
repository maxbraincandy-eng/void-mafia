/**
 * ყინულის ბიძგი — the phone and the server must play exactly the same ice.
 *
 * services/iceCore.ts is a copy of client/src/components/ice/iceCore.ts. The server plays the round (collisions, hits,
 * bombs, who is left); the phone predicts its own body from the same file between two pictures. If the two ever differ,
 * the phone's body is pulled back at every picture. So: the copy is checked byte for byte, and then — in case somebody
 * "fixes" only one of them with the same text — a round with made-up thumbs is played on both engines and has to come
 * out the same.
 *
 *   npx tsx --test src/services/iceCore.parity.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as server from './iceCore.js';

const CLIENT_FILE = fileURLToPath(new URL('../../../client/src/components/ice/iceCore.ts', import.meta.url));
const SERVER_FILE = fileURLToPath(new URL('./iceCore.ts', import.meta.url));

test('the server\'s engine is the phone\'s engine, byte for byte', () => {
  assert.equal(readFileSync(SERVER_FILE, 'utf8'), readFileSync(CLIENT_FILE, 'utf8'),
    'services/iceCore.ts differs from client/src/components/ice/iceCore.ts — copy the client one over the server one (cp), never edit only one');
});

test('and it plays a round the same: four riders with made-up thumbs and computer players end in the same place', async () => {
  // The client's copy is loaded by path, so this stays honest even if somebody changes only the server's file.
  const client = await import(CLIENT_FILE) as typeof server;
  assert.equal(client.ENGINE, server.ENGINE);
  const seats: server.Seat[] = [{ char: 'sensei', team: 0 }, { char: 'yavela', team: 1 }, { char: 'mazana', team: 0 }, { char: 'toko', team: 1 }];
  for (const seed of [1, 99, 2024, 31337]) {
    const a = client.newWorld(seats, seed), b = server.newWorld(seats, seed);
    const ma = seats.map((_, k) => client.newMind(seed + k)), mb = seats.map((_, k) => server.newMind(seed + k));
    for (let i = 0; i < 1500; i++) {
      // two of them play with their thumbs, two are computer players
      const thumbs = (k: number): server.Input => ({ x: Math.cos(i / (9 + k)), y: Math.sin(i / (6 + k)), dash: i % (50 + k * 9) === 0 ? 1 : 0, fire: i % 80 === 40 ? 1 : 0 });
      const ia = seats.map((_, k) => (k < 2 ? thumbs(k) : client.botInput(a, k, ma[k]!)));
      const ib = seats.map((_, k) => (k < 2 ? thumbs(k) : server.botInput(b, k, mb[k]!)));
      assert.deepEqual(ia, ib, `the thumbs of step ${i}, seed ${seed}`);
      client.step(a, ia); server.step(b, ib);
      assert.deepEqual(client.drain(a), server.drain(b), `what happened at step ${i}, seed ${seed}`);
      if (i % 100 === 0) assert.deepEqual(client.pack(a), server.pack(b), `step ${i}, seed ${seed}`);
    }
    assert.deepEqual(client.pack(a), server.pack(b), `seed ${seed}: the engines disagree at the end`);
    assert.ok(a.t > 40, 'a long enough round was played');
  }
});
