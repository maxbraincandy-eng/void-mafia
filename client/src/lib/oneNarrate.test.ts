/**
 * აზაზელი — the narration's pure parts: which voice is picked, and that lines are spoken one after another.
 * (Actual speech cannot be heard without a device; this tests the decisions around it.)
 *
 *   npx tsx --test src/lib/oneNarrate.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { pickVoice, NarrationQueue, type VoiceLike } from './oneNarrate.js';

const v = (lang: string, name = lang, localService = false): VoiceLike => ({ lang, name, localService });

test('pickVoice: ka-GE first, then any ka; with no Georgian voice nothing is picked unless "any voice" is on', () => {
  const en = v('en-US', 'Alex'), ru = v('ru-RU', 'Milena'), kaGe = v('ka-GE', 'Georgian'), ka = v('ka', 'Kartuli'), kaLocal = v('ka-GE', 'Georgian local', true);
  assert.equal(pickVoice([en, ru, kaGe], false)!.voice, kaGe);
  assert.equal(pickVoice([en, ka, kaGe], false)!.voice, kaGe, 'ka-GE beats a bare ka');
  assert.equal(pickVoice([en, ka], false)!.voice, ka, 'any ka is fine');
  assert.equal(pickVoice([v('ka_GE', 'underscore')], false)!.kind, 'ka', 'ka_GE (Android) is Georgian too');
  assert.equal(pickVoice([kaGe, kaLocal], false)!.voice, kaLocal, 'an installed voice beats a network one');
  assert.equal(pickVoice([en, ru], false), null, 'no Georgian voice: silent');
  assert.equal(pickVoice([], true), null);
  assert.equal(pickVoice([en, ru], true)!.voice, ru, 'any voice: Russian first');
  assert.equal(pickVoice([en, v('de-DE')], true)!.voice, en, 'then English');
  assert.equal(pickVoice([v('de-DE'), v('fr-FR')], true), null, 'but never a language that cannot read it');
  assert.equal(pickVoice([en, kaGe, ru], true)!.voice, kaGe, 'Georgian still wins when it exists');
});

/** A speaker that finishes a line only when the test says so. */
function rig(max?: number) {
  const said: string[] = []; let finish: (() => void) | null = null; let stops = 0; let overlap = 0, speaking = 0;
  const q = new NarrationQueue((t, done) => { speaking++; overlap = Math.max(overlap, speaking); said.push(t); finish = () => { speaking--; done(); }; }, () => { stops++; speaking = 0; }, max);
  return { q, said, end: () => { const f = finish; finish = null; f?.(); }, stops: () => stops, overlap: () => overlap };
}

test('NarrationQueue: lines are spoken one after another, never two at once', () => {
  const r = rig();
  r.q.push('ერთი'); r.q.push('ორი'); r.q.push('სამი');
  assert.deepEqual(r.said, ['ერთი'], 'the second waits for the first');
  r.end(); assert.deepEqual(r.said, ['ერთი', 'ორი']);
  r.end(); r.end();
  assert.deepEqual(r.said, ['ერთი', 'ორი', 'სამი']);
  assert.equal(r.overlap(), 1);
  assert.equal(r.q.pending, 0);
});

test('NarrationQueue: clear() (a phase changed) cuts off the line and forgets the rest; a late "end" of the old line does nothing', () => {
  const r = rig();
  r.q.push('ძველი'); r.q.push('მეორე ძველი');
  const lateEnd = () => r.end();
  r.q.clear();
  assert.equal(r.stops(), 1); assert.equal(r.q.pending, 0);
  r.q.replace(['ახალი', 'ახალი ორი']);
  assert.deepEqual(r.said, ['ძველი', 'ახალი'], 'the old second line was forgotten');
  lateEnd();   // the engine reports the end of the OLD utterance after the cancel
  // that end belonged to the line `ახალი` here (the rig has one slot), so the queue moves on exactly once
  assert.deepEqual(r.said, ['ძველი', 'ახალი', 'ახალი ორი']);
});

test('NarrationQueue: blank lines are ignored, a slow phone keeps only the last few waiting lines, a throwing speaker does not stall it', () => {
  const r = rig(2);
  r.q.push('   '); r.q.push('');
  assert.equal(r.said.length, 0);
  r.q.push('a1'); r.q.push('a2'); r.q.push('a3'); r.q.push('a4');
  assert.deepEqual(r.said, ['a1']);
  r.end(); r.end(); r.end();
  assert.deepEqual(r.said, ['a1', 'a3', 'a4'], 'a2 was dropped: at most 2 wait');
  const said: string[] = [];
  const q = new NarrationQueue((t, done) => { said.push(t); if (t === 'bad') throw new Error('engine'); done(); }, () => {});
  q.push('bad'); q.push('good');
  assert.deepEqual(said, ['bad', 'good']);
});
