/** The turn gate's pure part: who is heard, who may open a microphone, what is muted on the receiving side. npx tsx --test src/components/mfn/mfnVoiceMode.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { voiceMode, mayPublish, listenRule } from './mfnVoiceMode';

const room = (status: string, phase: string, speaker: string | null) => ({ status, phase, turn: speaker ? { speaker } : null }) as any;

test('voice mode per phase', () => {
  assert.deepEqual(voiceMode(null), { kind: 'all' });
  assert.deepEqual(voiceMode(room('lobby', 'deal', null)), { kind: 'all' });
  assert.deepEqual(voiceMode(room('results', 'results', null)), { kind: 'all' });
  assert.deepEqual(voiceMode(room('play', 'discuss', null)), { kind: 'all' });
  assert.deepEqual(voiceMode(room('play', 'turn', 'a')), { kind: 'one', id: 'a' });
  assert.deepEqual(voiceMode(room('play', 'last', 'b')), { kind: 'one', id: 'b' });
  for (const ph of ['deal', 'night', 'morning', 'vote', 'verdict']) assert.deepEqual(voiceMode(room('play', ph, null)), { kind: 'none' }, ph);
});

test('the microphone follows the turn; the dead, the silenced and watchers never speak; the discussion is for the living', () => {
  const t = voiceMode(room('play', 'turn', 'a'));
  assert.equal(mayPublish(t, room('play', 'turn', 'a'), 'a', true, true, false), true);
  assert.equal(mayPublish(t, room('play', 'turn', 'a'), 'b', true, true, false), false);
  assert.equal(mayPublish(t, room('play', 'turn', 'a'), 'a', true, true, true), false, 'silenced');
  const d = voiceMode(room('play', 'discuss', null));
  assert.equal(mayPublish(d, room('play', 'discuss', null), 'a', true, true, false), true);
  assert.equal(mayPublish(d, room('play', 'discuss', null), 'a', true, false, false), false, 'dead');
  assert.equal(mayPublish(d, room('play', 'discuss', null), 'a', true, true, true), false);
  assert.equal(mayPublish(d, room('play', 'discuss', null), 'a', false, true, false), false, 'a watcher');
  const last = voiceMode(room('play', 'last', 'x'));
  assert.equal(mayPublish(last, room('play', 'last', 'x'), 'x', true, false, false), true, 'the jailed speaks his last word');
  assert.equal(mayPublish(voiceMode(room('play', 'night', null)), room('play', 'night', null), 'a', true, true, false), false);
  assert.equal(mayPublish(voiceMode(room('results', 'results', null)), room('results', 'results', null), 'a', true, false, false), true);
});

test('what is heard: nothing in the closed phases, one voice in a turn, all in the discussion', () => {
  assert.deepEqual(listenRule({ kind: 'none' }), { muted: true, only: null });
  assert.deepEqual(listenRule({ kind: 'one', id: 'a' }), { muted: false, only: 'a' });
  assert.deepEqual(listenRule({ kind: 'all' }), { muted: false, only: null });
});

test('Don mode night 0: only the mafia team speaks (the spy listens), everybody else hears nothing; other nights as usual', () => {
  const r = { status: 'play', phase: 'night', night: 0, turn: null, settings: { roles: ['don'] } } as any;
  const m = voiceMode(r);
  assert.deepEqual(m, { kind: 'team' });
  assert.equal(mayPublish(m, r, 'a', true, true, false, 'mafia'), true);
  assert.equal(mayPublish(m, r, 'a', true, true, false, 'don'), true);
  assert.equal(mayPublish(m, r, 'a', true, true, false, 'spy'), false);
  assert.equal(mayPublish(m, r, 'a', true, true, false, 'citizen'), false);
  assert.deepEqual(listenRule(m, 'mafia'), { muted: false, only: null });
  assert.deepEqual(listenRule(m, 'spy'), { muted: false, only: null });
  assert.deepEqual(listenRule(m, 'citizen'), { muted: true, only: null });
  assert.deepEqual(voiceMode({ ...r, night: 1 }), { kind: 'none' });
  assert.deepEqual(voiceMode({ ...r, settings: { roles: [] } }), { kind: 'none' });
  assert.deepEqual(voiceMode({ status: 'play', phase: 'defend', turn: { speaker: 'x' } } as any), { kind: 'one', id: 'x' });
  assert.deepEqual(voiceMode({ status: 'play', phase: 'split', turn: null } as any), { kind: 'none' });
});
