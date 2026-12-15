import test from 'node:test';
import assert from 'node:assert/strict';
import { voiceHeadcount } from './voiceCount.js';

test('8 players + a hidden listen-only watcher (me) shows 8, not 9', () => {
  const remotes = Array.from({ length: 8 }, () => ({}));
  assert.equal(voiceHeadcount(remotes, false), 8);
});
test('a player counts himself', () => assert.equal(voiceHeadcount([{}, {}, {}], true), 4));
test('hidden remotes are not counted', () => assert.equal(voiceHeadcount([{}, { hidden: true }, {}], true), 3));
test('empty room, listener', () => assert.equal(voiceHeadcount([], false), 0));
