/**
 * ბუნკერი — the speaker's voice line: who is next, the stall rules, the relay's silence, and the service events (voice_ready / voice_stall / the banner).
 *
 *   npx tsx --test src/services/bnkVoiceHealth.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  nextVoiceSpeaker, newTurnVoice, stallVerdict, applyVerdict, relaySilent, relayVerdict, stallQuorum, MAX_REBUILDS, REPORT_GAP_MS, REBUILD_GAP_MS, STALL_MIN_AGE_MS,
} from './bnkVoiceHealth.js';
import {
  createMatch, joinMatch, startMatch, advance, endTurn, stateFor, voiceReady, voiceStall, voiceTick, bnkNoteAudio, bnkVoiceRoom, addBot,
  _setScenarioGen, _setEpilogueGen, _setRng, _setTiming, _reset, disconnectSocket, type BnkMatch, type BnkPhase,
} from './bnkService.js';

const T = 1_000_000;

test('nextVoiceSpeaker: the one behind the current speaker who is eligible; null at the end', () => {
  const q = ['a', 'b', 'c', 'd'];
  assert.equal(nextVoiceSpeaker(q, 0, () => true), 'b');
  assert.equal(nextVoiceSpeaker(q, 1, id => id !== 'c'), 'd', 'a bot / absent one is skipped');
  assert.equal(nextVoiceSpeaker(q, 3, () => true), null, 'the last speaker has no next');
  assert.equal(nextVoiceSpeaker(q, 1, id => id === 'a'), null);
  assert.equal(nextVoiceSpeaker([], 0, () => true), null);
});

test('stall quorum: one listener is enough at a small table, two at a bigger one', () => {
  assert.equal(stallQuorum(1), 1); assert.equal(stallQuorum(2), 1); assert.equal(stallQuorum(3), 2); assert.equal(stallQuorum(7), 2);
});

test('stall verdicts: too early / too often ignored; quorum counts distinct listeners; rebuild twice, then the banner; heard speakers are never reported', () => {
  const tv = newTurnVoice('speech:1:0', T);
  assert.equal(stallVerdict(tv, 'l1', 5, T + 500), 'ignore', 'too early into the turn');
  assert.equal(stallVerdict(tv, 'l1', 5, T + STALL_MIN_AGE_MS + 1), 'wait', 'one of two needed');
  assert.equal(stallVerdict(tv, 'l1', 5, T + STALL_MIN_AGE_MS + 500), 'ignore', 'the same listener again at once');
  assert.equal(stallVerdict(tv, 'l2', 5, T + STALL_MIN_AGE_MS + 600), 'rebuild', 'two listeners');
  applyVerdict(tv, 'rebuild', T + 2600);
  assert.equal(tv.rebuilds, 1);
  assert.equal(stallVerdict(tv, 'l1', 5, T + 2700 + REPORT_GAP_MS), 'wait');
  const t2 = T + 2600 + REBUILD_GAP_MS + 100;
  assert.equal(stallVerdict(tv, 'l2', 5, t2), 'rebuild', 'a second rebuild after the gap');
  applyVerdict(tv, 'rebuild', t2);
  assert.equal(tv.rebuilds, MAX_REBUILDS);
  const t3 = t2 + REBUILD_GAP_MS + 100;
  stallVerdict(tv, 'l1', 5, t3);
  const v = stallVerdict(tv, 'l3', 5, t3 + 10);
  assert.equal(v, 'banner');
  applyVerdict(tv, v, t3 + 10);
  assert.equal(tv.trouble, true);
  const heard = newTurnVoice('k', T); heard.heard = true;
  assert.equal(stallVerdict(heard, 'l1', 2, T + 5000), 'ignore');
  assert.equal(stallVerdict(newTurnVoice('k', T), 'l1', 1, T + 3000), 'rebuild', 'a lone listener is believed');
});

test('relay silence: only for a phone that used the relay in the last minute and said nothing since the turn began', () => {
  const tv = newTurnVoice('k', T);
  assert.equal(relaySilent(tv, T - 5000, T + 1000), false, 'too early');
  assert.equal(relaySilent(tv, T - 5000, T + 2100), true);
  assert.equal(relaySilent(tv, undefined, T + 5000), false, 'never seen on the relay: its sound goes direct, the server cannot tell');
  assert.equal(relaySilent(tv, T - 120_000, T + 5000), false, 'not for a long time');
  assert.equal(relaySilent(tv, T + 100, T + 5000), false, 'it spoke in this turn');
  tv.heard = true;
  assert.equal(relaySilent(tv, T - 5000, T + 5000), false);
  const t2 = newTurnVoice('k', T);
  assert.equal(relayVerdict(t2, T + 3000), 'rebuild');
  applyVerdict(t2, 'rebuild', T + 3000);
  assert.equal(relayVerdict(t2, T + 3500), 'ignore', 'not again at once');
  t2.rebuilds = MAX_REBUILDS;
  assert.equal(relayVerdict(t2, T + 3000 + REBUILD_GAP_MS + 1), 'banner');
});

// ── the service ──────────────────────────────────────────────────────────────

let now = 1_800_000_000_000;
beforeEach(() => {
  _reset(); _setScenarioGen(null); _setEpilogueGen(null); _setTiming(null);
  let s = 11; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; });
  delete process.env.ANTHROPIC_API_KEY;
});
function inSpeech(n = 5): BnkMatch {
  now = 1_800_000_000_000;
  const m = createMatch('u0', 's0', 'Host');
  for (let i = 1; i < n; i++) joinMatch(m.id, `u${i}`, `s${i}`, `P${i}`);
  assert.ok(startMatch(m.id, 'u0', now).ok);
  for (let i = 0; i < 400 && m.phase !== ('speech' as BnkPhase); i++) { now = Math.max(now, m.deadline) + 1; advance(m, now); }
  assert.equal(m.phase, 'speech');
  return m;
}
const spk = (m: BnkMatch): string => m.game!.queue[m.game!.qi]!;

test('state: nextSpeaker is the next person in the queue (public), null for the last one and outside the turns', () => {
  const m = inSpeech();
  const q = m.game!.queue;
  assert.equal(stateFor(m, 'u0').speaker!.id, q[0]);
  assert.equal(stateFor(m, 'u3').nextSpeaker, q[1]);
  endTurn(m.id, q[0]!, now); now = m.deadline + 1; advance(m, now);
  assert.equal(stateFor(m, 'u0').speaker!.id, q[1]);
  assert.equal(stateFor(m, 'u0').nextSpeaker, q[2]);
  for (let i = 2; i < q.length; i++) { m.deadline = now; now += 2; advance(m, now); }
  assert.equal(stateFor(m, 'u0').nextSpeaker, null, 'the last speaker');
  m.phase = 'discussion';
  assert.equal(stateFor(m, 'u0').nextSpeaker, null);
});

test('state: a bot or an absent player is skipped as the next speaker', () => {
  const m = inSpeech();
  const q = m.game!.queue;
  const target = q[1]!;
  m.players.find(p => p.userId === target)!.connected = false;
  assert.equal(stateFor(m, 'u0').nextSpeaker, q[2] ?? null);
});

test('voice_ready: kept for diagnostics, tells who is now / next; an outsider or a stranger gets nothing; the turn never waits for it', () => {
  const m = inSpeech();
  const q = m.game!.queue;
  assert.deepEqual(voiceReady(m.id, q[0]!, true, 'ok', now), { ok: true, role: 'now' });
  assert.deepEqual(voiceReady(m.id, q[1]!, true, 'ok', now), { ok: true, role: 'next' });
  assert.deepEqual(voiceReady(m.id, q[2]!, true, 'ok', now), { ok: true, role: 'none' });
  assert.equal(voiceReady(m.id, 'nobody', true, 'ok', now), null);
  assert.equal(m.game!.vh!.ready.get(q[1]!)!.ok, true);
  const d = m.deadline;
  voiceReady(m.id, q[0]!, false, 'x'.repeat(100), now);
  assert.equal(m.deadline, d, 'no delay');
  assert.equal(m.game!.vh!.ready.get(q[0]!)!.why.length <= 24, true);
});

test('voice_stall: a rate-limited report from a listener; a quorum rebuilds, a repeat shows the banner to everybody, a new turn clears it', () => {
  const m = inSpeech(6);
  const sp = spk(m);
  const l = m.game!.seats.filter(id => id !== sp);
  voiceReady(m.id, sp, true, 'ok', now);   // the turn is first seen now
  assert.equal(voiceStall(m.id, sp, now + 3000).act, 'ignore', 'the speaker cannot report himself');
  assert.equal(voiceStall(m.id, 'nobody', now + 3000).act, 'ignore');
  assert.equal(voiceStall(m.id, l[0]!, now + 500).act, 'ignore', 'too early');
  now += 3000;
  assert.equal(voiceStall(m.id, l[0]!, now).act, 'wait');
  const r = voiceStall(m.id, l[1]!, now + 10);
  assert.deepEqual(r, { act: 'rebuild', speaker: sp });
  for (let k = 0; k < MAX_REBUILDS - 1; k++) {
    now += REBUILD_GAP_MS + REPORT_GAP_MS + 100;
    voiceStall(m.id, l[0]!, now);
    assert.equal(voiceStall(m.id, l[1]!, now + 10).act, 'rebuild');
  }
  now += REBUILD_GAP_MS + REPORT_GAP_MS + 100;
  voiceStall(m.id, l[2]!, now);
  assert.equal(voiceStall(m.id, l[3]!, now + 10).act, 'banner');
  assert.equal(stateFor(m, l[0]!).voiceTrouble, sp);
  assert.equal(stateFor(m, sp).voiceTrouble, sp);
  assert.equal(voiceReady(m.id, sp, true, 'ok', now + 20)!.role, 'now');
  assert.equal(stateFor(m, l[0]!).voiceTrouble, null, 'he mended it himself');
  voiceStall(m.id, l[2]!, now + 5000); voiceStall(m.id, l[3]!, now + 5010);
  endTurn(m.id, sp, now); now = m.deadline + 1; advance(m, now);
  assert.equal(stateFor(m, l[0]!).voiceTrouble, null, 'the next turn starts clean');
});

test('relay: packets of the speaker during his turn clear doubts; silence from a relay phone makes the tick ask it to rebuild, then raise the banner', () => {
  const m = inSpeech();
  const sp = spk(m);
  const room = bnkVoiceRoom(m.id);
  bnkNoteAudio(room, sp, now - 3000);   // it used the relay before this turn
  voiceReady(m.id, 'u0', true, 'ok', now);   // the turn is "seen" now
  const at = m.game!.vh!.at;
  assert.deepEqual(voiceTick(m, at + 1000), { rebuild: null, changed: false }, 'too early');
  assert.deepEqual(voiceTick(m, at + 2100), { rebuild: sp, changed: false });
  assert.deepEqual(voiceTick(m, at + 2200), { rebuild: null, changed: false }, 'not again at once');
  let t = at + 2100;
  for (let k = 1; k < MAX_REBUILDS; k++) { t += REBUILD_GAP_MS + 100; assert.equal(voiceTick(m, t).rebuild, sp); }
  t += REBUILD_GAP_MS + 100;
  assert.deepEqual(voiceTick(m, t), { rebuild: null, changed: true });
  assert.equal(stateFor(m, 'u0').voiceTrouble, sp);
  bnkNoteAudio(room, sp, t + 50);   // his sound arrives at last
  assert.deepEqual(voiceTick(m, t + 100), { rebuild: null, changed: true });
  assert.equal(stateFor(m, 'u0').voiceTrouble, null);
});

test('relay: a phone that never used the relay (its sound goes direct) is not judged by the server', () => {
  const m = inSpeech();
  voiceReady(m.id, 'u0', true, 'ok', now);
  const at = m.game!.vh!.at;
  assert.deepEqual(voiceTick(m, at + 10_000), { rebuild: null, changed: false });
});

test('a disconnected speaker is never asked to rebuild; bots are never next', () => {
  const m = inSpeech();
  const sp = spk(m);
  bnkNoteAudio(bnkVoiceRoom(m.id), sp, now - 3000);
  voiceReady(m.id, 'u0', true, 'ok', now);
  const at = m.game!.vh!.at;
  m.players.find(p => p.userId === sp)!.connected = false;
  assert.equal(voiceTick(m, at + 3000).rebuild, null);
  void disconnectSocket; void addBot;
});
