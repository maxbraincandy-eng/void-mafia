import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { prepStep, PREP_IDLE, MAX_PREP_TRIES, mayRebuild, prepRole, prepKey, flowVerdict, FLOW_WINDOW_MS, FLOW_MIN_PACKETS, mayReport, REPORT_GAP_MS, mayJudge, type Prep } from './bnkTurnVoice';

test('readiness: idle → checking → ready; same key does not restart; forced restarts; a new key starts over', () => {
  let s: Prep = prepStep(PREP_IDLE, { t: 'start', key: 'a' });
  assert.equal(s.phase, 'checking');
  assert.equal(prepStep(s, { t: 'start', key: 'a' }), s, 'running: ignored');
  s = prepStep(s, { t: 'ok' });
  assert.equal(s.phase, 'ready');
  assert.equal(prepStep(s, { t: 'start', key: 'a' }), s, 'ready: ignored');
  assert.equal(prepStep(s, { t: 'start', key: 'a', force: true }).phase, 'checking', 'foreground return looks again');
  assert.equal(prepStep(s, { t: 'start', key: 'b' }).phase, 'checking');
  assert.equal(prepStep(s, { t: 'start', key: 'b' }).key, 'b');
});

test('readiness: a broken line is rebuilt up to MAX tries, then failed; a forced start from failed begins afresh', () => {
  let s = prepStep(PREP_IDLE, { t: 'start', key: 'k' });
  for (let i = 0; i < MAX_PREP_TRIES; i++) {
    assert.ok(mayRebuild(s));
    s = prepStep(s, { t: 'rebuild' });
    assert.equal(s.phase, 'rebuilding');
    s = prepStep(s, { t: 'start', key: 'k', force: false });
    assert.equal(s.phase, 'rebuilding', 'ignored while rebuilding');
    s = prepStep({ ...s, phase: 'checking' }, { t: 'fail' });
    if (i < MAX_PREP_TRIES - 1) { assert.equal(s.phase, 'idle'); s = prepStep(s, { t: 'start', key: 'k' }); }
  }
  assert.equal(s.phase, 'failed');
  assert.equal(mayRebuild(s), false);
  assert.equal(prepStep(s, { t: 'start', key: 'k', force: true }).tries, 0);
});

test('readiness: a tap request waits for the gesture; the next start (the tap) checks again; events in the wrong phase change nothing', () => {
  let s = prepStep(PREP_IDLE, { t: 'start', key: 'k' });
  s = prepStep(s, { t: 'tap' });
  assert.equal(s.phase, 'needs_tap');
  assert.equal(prepStep(s, { t: 'start', key: 'k' }).phase, 'checking');
  assert.equal(prepStep(PREP_IDLE, { t: 'ok' }), PREP_IDLE);
  assert.equal(prepStep(s, { t: 'reset' }), PREP_IDLE);
});

test('roles: the speaker is "now", the one after him "next", everybody else and watchers nothing', () => {
  const o = { me: 'a', speakerId: 'a', nextId: 'b', playing: true, spectator: false };
  assert.equal(prepRole(o), 'now');
  assert.equal(prepRole({ ...o, me: 'b' }), 'next');
  assert.equal(prepRole({ ...o, me: 'c' }), null);
  assert.equal(prepRole({ ...o, spectator: true }), null);
  assert.equal(prepRole({ ...o, speakerId: null }), null);
  assert.notEqual(prepKey('next', 'speech', 1, 2), prepKey('now', 'speech', 1, 2));
});

test('flow: enough new packets = flowing; none by the end of the window = stalled; before that waiting; no track yet counts as no packets', () => {
  assert.equal(flowVerdict(100, 100 + FLOW_MIN_PACKETS, 0, 500), 'flowing');
  assert.equal(flowVerdict(100, 102, 0, 1000), 'waiting');
  assert.equal(flowVerdict(100, 102, 0, FLOW_WINDOW_MS), 'stalled');
  assert.equal(flowVerdict(0, null, 0, FLOW_WINDOW_MS + 1), 'stalled');
  assert.equal(flowVerdict(0, null, 0, 100), 'waiting');
});

test('report gate: twice per turn, 3 s apart; judging only from a healthy listener', () => {
  assert.equal(mayReport(0, 0, 100), true);
  assert.equal(mayReport(1000, 1, 1000 + REPORT_GAP_MS - 1), false);
  assert.equal(mayReport(1000, 1, 1000 + REPORT_GAP_MS), true);
  assert.equal(mayReport(1000, 2, 99999), false);
  assert.equal(mayJudge({ visible: true, connected: true, listening: true }), true);
  assert.equal(mayJudge({ visible: false, connected: true, listening: true }), false);
  assert.equal(mayJudge({ visible: true, connected: false, listening: true }), false);
});
