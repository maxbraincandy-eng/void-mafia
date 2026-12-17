import test from 'node:test';
import assert from 'node:assert/strict';
import { hasAudioSession, wantedSessionType, isVoiceSessionActive, setVoiceSessionActive } from './audioSession';

test('feature detection', () => {
  assert.equal(hasAudioSession(undefined), false);
  assert.equal(hasAudioSession({}), false);
  assert.equal(hasAudioSession({ audioSession: { type: 'auto' } }), true);
});
test('wanted type', () => {
  assert.equal(wantedSessionType(true), 'play-and-record');
  assert.equal(wantedSessionType(false), null);
});
test('no-op without a DOM', () => {
  setVoiceSessionActive(true);
  assert.equal(isVoiceSessionActive(), false);
});
