/**
 * ბადის დერბი — the phone and the server must play exactly the same lake.
 *
 * services/derbyCore.ts is a copy of client/src/components/toko/derbyCore.ts, and the points of a round are what THIS
 * file says a list of throws came to. If the two ever differ, a phone shows one score and the server writes down
 * another, and every result is a quarrel. So: the copy is checked byte for byte, and then — in case somebody
 * "fixes" only one of them with the same text — a round is played on both engines and has to come out the same.
 *
 *   npx tsx --test src/services/derbyCore.parity.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import * as server from './derbyCore.js';

const CLIENT_FILE = fileURLToPath(new URL('../../../client/src/components/toko/derbyCore.ts', import.meta.url));
const SERVER_FILE = fileURLToPath(new URL('./derbyCore.ts', import.meta.url));

test('the server\'s engine is the phone\'s engine, byte for byte', () => {
  assert.equal(readFileSync(SERVER_FILE, 'utf8'), readFileSync(CLIENT_FILE, 'utf8'),
    'services/derbyCore.ts differs from client/src/components/toko/derbyCore.ts — copy the client one over the server one (cp), never edit only one');
});

test('and it plays a round the same: a lake from a seed, and the throws of a made-up player, come to the same', async () => {
  // The client's copy is loaded by path, so this stays honest even if somebody changes only the server's file.
  const client = await import(CLIENT_FILE) as typeof server;
  assert.equal(client.ENGINE, server.ENGINE);
  for (const seed of [1, 99, 2024, 31337]) {
    assert.deepEqual(client.buildSchedule(seed), server.buildSchedule(seed), `lake ${seed}`);
    // a player who throws every 700 ms at wherever the fish of the moment are
    const casts: server.Cast[] = [];
    const a = new client.Run(seed);
    for (let t = 600; t < client.ROUND_MS - client.FLIGHT_MS; t += 700) {
      const s = a.schedule.swimmers.find(x => x.t0 <= t + client.FLIGHT_MS && !a.gone.has(x.id) && client.posOf(x, t + client.FLIGHT_MS));
      const p = s ? client.posOf(s, t + client.FLIGHT_MS)! : { x: 300, y: 400 };
      const th = a.throwNet(t, p.x, p.y);
      if (th) casts.push({ t: th.t, x: th.x, y: th.y });
    }
    assert.ok(casts.length > 50 && a.score > 0, `seed ${seed}: the test player threw ${casts.length} times for ${a.score}`);
    assert.deepEqual(server.simulate(seed, casts), { ...a.tally(), refused: 0 }, `seed ${seed}: the engines disagree`);
  }
});
