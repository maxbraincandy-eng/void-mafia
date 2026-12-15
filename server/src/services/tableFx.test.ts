import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reactSay, DropNotices, REACTIONS } from './tableFx.js';
import { setWatchHidden } from '../lib/stealth.js';

const seat = (userId: string) => ({ userId, socketId: 's' + userId, nickname: userId, connected: true } as any);
const table = (): any => ({ id: 't', hostId: 'a', players: [seat('a')], spectators: [seat('w'), seat('h')], kicked: new Set(), nudgedAt: new Map() });

test('reaction whitelist, rate limit, outsiders', () => {
  const m = table();
  assert.equal(reactSay(m, 'a', '💩', 1000), 'bad');
  assert.equal(reactSay(m, 'zz', '🔥', 1000), null);
  assert.deepEqual(reactSay(m, 'a', REACTIONS[1], 1000), { u: 'a', e: '🔥', name: 'a', at: 1000 });
  assert.equal(reactSay(m, 'a', '🔥', 1500), 'slow');
  assert.ok(typeof reactSay(m, 'a', '🔥', 1801) === 'object');
  assert.ok(typeof reactSay(m, 'w', '🎉', 1000) === 'object');
});

test('hidden watcher cannot react', () => {
  const m = table();
  const before = reactSay(m, 'h', '🔥', 1);
  assert.ok(typeof before === 'object');
  setWatchHidden('h', true);
  assert.equal(reactSay(m, 'h', '🔥', 5000), 'hidden');
  setWatchHidden('h', false);
});

test('drop notice is said once and cleared on return', async () => {
  const d = new DropNotices(5000, 5);
  const said: Array<string | null> = [];
  let gone = true;
  assert.equal(d.drop('t:a', 'ბაჩო', () => gone, t => said.push(t)), true);
  assert.equal(d.drop('t:a', 'ბაჩო', () => gone, t => said.push(t)), false);
  assert.equal(said.length, 1);
  assert.match(said[0]!, /გაითიშა/);
  gone = false;
  await new Promise(r => setTimeout(r, 30));
  assert.deepEqual(said.slice(1), [null]);
  assert.equal(d.has('t:a'), false);
  assert.equal(d.drop('t:a', 'ბაჩო', () => true, t => said.push(t)), true);
});
