/** The turn gate's pure part: who is heard, who may open a microphone, what is muted on the receiving side. npx tsx --test src/components/mfn/mfnVoiceMode.test.ts */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { voiceMode, mayPublish, listenRule, mfnPrepRole } from './mfnVoiceMode';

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
  assert.deepEqual(listenRule({ kind: 'one', id: 'a' }), { muted: false, only: ['a'] });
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
  assert.deepEqual(listenRule(m, 'mafia', ['d']), { muted: false, only: ['d'] }, 'exactly the team');
  assert.deepEqual(listenRule(m, 'don', ['a', 'b']), { muted: false, only: ['a', 'b'] });
  assert.deepEqual(listenRule(m, 'spy', ['a', 'd']), { muted: false, only: ['a', 'd'] });
  assert.deepEqual(listenRule(m, 'doctor', ['a']), { muted: true, only: null });
  assert.deepEqual(listenRule(m, 'citizen'), { muted: true, only: null });
  assert.deepEqual(voiceMode({ ...r, night: 1 }), { kind: 'none' });
  assert.deepEqual(voiceMode({ ...r, settings: { roles: [] } }), { kind: 'none' });
  assert.deepEqual(voiceMode({ status: 'play', phase: 'defend', turn: { speaker: 'x' } } as any), { kind: 'one', id: 'x' });
  assert.deepEqual(voiceMode({ status: 'play', phase: 'split', turn: null } as any), { kind: 'none' });
});

test('the baton: the speaker prepares for his turn, the next one early; in Don mode the mafia team prepares in the deal and at night 0; watchers and others never', () => {
  const r = (phase: string, speaker: string | null, next: string | null, me: { role?: string; alive?: boolean; playing?: boolean } = {}, roles: string[] = []) =>
    ({ status: 'play', phase, night: 0, turn: speaker ? { speaker } : null, nextSpeaker: next, settings: { roles }, me: { playing: me.playing ?? true, alive: me.alive ?? true, role: me.role ?? 'citizen' } }) as any;
  assert.equal(mfnPrepRole(r('turn', 'a', 'b'), 'a', false), 'now');
  assert.equal(mfnPrepRole(r('turn', 'a', 'b'), 'b', false), 'next');
  assert.equal(mfnPrepRole(r('turn', 'a', 'b'), 'c', false), null);
  assert.equal(mfnPrepRole(r('turn', 'a', 'b'), 'a', true), null, 'a watcher');
  assert.equal(mfnPrepRole(r('last', 'x', 'y'), 'y', false), 'next');
  assert.equal(mfnPrepRole(r('discuss', null, null), 'a', false), null);
  assert.equal(mfnPrepRole({ ...r('turn', 'a', 'b'), status: 'lobby' }, 'a', false), null);
  assert.equal(mfnPrepRole(null, 'a', false), null);
  const don = ['don'];
  assert.equal(mfnPrepRole(r('deal', null, null, { role: 'mafia' }, don), 'm', false), 'next', 'the team warms up during the deal');
  assert.equal(mfnPrepRole(r('night', null, null, { role: 'don' }, don), 'm', false), 'now', 'night 0 is the team\'s speaking turn');
  assert.equal(mfnPrepRole(r('night', null, null, { role: 'citizen' }, don), 'm', false), null);
  assert.equal(mfnPrepRole(r('night', null, null, { role: 'spy' }, don), 'm', false), null, 'the Spy only listens');
  assert.equal(mfnPrepRole(r('deal', null, null, { role: 'mafia' }, []), 'm', false), null, 'no Don, no voice at night 0');
  assert.equal(mfnPrepRole(r('night', null, null, { role: 'mafia', alive: false }, don), 'm', false), null);
});
