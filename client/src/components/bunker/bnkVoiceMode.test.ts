/** The turn gate's pure part: who is heard, who may open a microphone, what is muted on the receiving side. npx tsx --test src/components/bunker/bnkVoiceMode.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { voiceMode, mayPublish, listenRule } from './bnkVoiceMode';

const room = (status: string, phase: string, speaker: string | null) => ({ status, phase, speaker: speaker ? { id: speaker, kind: 'speech', index: 0, total: 4 } : null }) as any;

test('voice mode per phase', () => {
  assert.deepEqual(voiceMode(null), { kind: 'all' });
  assert.deepEqual(voiceMode(room('lobby', 'setup', null)), { kind: 'all' });
  assert.deepEqual(voiceMode(room('results', 'ending', null)), { kind: 'all' });
  assert.deepEqual(voiceMode(room('play', 'discussion', null)), { kind: 'all' });
  for (const ph of ['speech', 'defense', 'last']) assert.deepEqual(voiceMode(room('play', ph, 'a')), { kind: 'one', id: 'a' });
  for (const ph of ['setup', 'intro', 'reveal', 'vote', 'revote', 'outcome', 'ending']) assert.deepEqual(voiceMode(room('play', ph, null)), { kind: 'none' }, ph);
});

test('the microphone follows the turn: speaker -> open, the others -> closed, turn change moves it', () => {
  const t1 = voiceMode(room('play', 'speech', 'a')), t2 = voiceMode(room('play', 'speech', 'b'));
  assert.equal(mayPublish(t1, room('play', 'speech', 'a'), 'a', true, true), true);
  assert.equal(mayPublish(t1, room('play', 'speech', 'a'), 'b', true, true), false);
  assert.equal(mayPublish(t2, room('play', 'speech', 'b'), 'a', true, true), false);
  assert.equal(mayPublish(t2, room('play', 'speech', 'b'), 'b', true, true), true);
  // an expelled player speaks only his last word
  assert.equal(mayPublish(voiceMode(room('play', 'last', 'x')), room('play', 'last', 'x'), 'x', true, false), true);
  assert.equal(mayPublish(voiceMode(room('play', 'discussion', null)), room('play', 'discussion', null), 'x', true, false), false);
  assert.equal(mayPublish(voiceMode(room('play', 'discussion', null)), room('play', 'discussion', null), 'a', true, true), true);
  assert.equal(mayPublish(voiceMode(room('play', 'vote', null)), room('play', 'vote', null), 'a', true, true), false);
  assert.equal(mayPublish(voiceMode(room('lobby', 'setup', null)), room('lobby', 'setup', null), 'a', true, true), true);
  assert.equal(mayPublish({ kind: 'all' }, room('play', 'discussion', null), 'w', false, false), false, 'a watcher never speaks');
});

test('receiving side: one identity, nobody, or everybody', () => {
  assert.deepEqual(listenRule({ kind: 'one', id: 'a' }), { muted: false, only: 'a' });
  assert.deepEqual(listenRule({ kind: 'none' }), { muted: true, only: null });
  assert.deepEqual(listenRule({ kind: 'all' }), { muted: false, only: null });
});
