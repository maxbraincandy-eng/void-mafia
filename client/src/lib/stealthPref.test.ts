/**
 * What is put back of the owner's stealth after the server has forgotten it (a restart, i.e. every release).
 *
 *   npx tsx --test src/lib/stealthPref.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { stealthToRestore } from './stealthPref';

const off = { invisible: false, ghost: false };

test('nothing was set on this device: nothing is switched on', () => {
  assert.equal(stealthToRestore(null, off), null);
  assert.equal(stealthToRestore(off, off), null);
});

test('after a restart the switches that were on are put back', () => {
  assert.equal(stealthToRestore({ invisible: true, ghost: false }, off), 'invisible');
  assert.equal(stealthToRestore({ invisible: true, ghost: true }, off), 'ghost', 'ghost goes first: it switches invisible on as well');
  assert.equal(stealthToRestore({ invisible: false, ghost: true }, off), 'ghost');
});

test('what the server still has is left alone — and nothing is ever switched OFF from here', () => {
  assert.equal(stealthToRestore({ invisible: true, ghost: false }, { invisible: true, ghost: false }), null);
  assert.equal(stealthToRestore({ invisible: true, ghost: true }, { invisible: true, ghost: true }), null);
  assert.equal(stealthToRestore({ invisible: false, ghost: false }, { invisible: true, ghost: true }), null, 'a switch that is on was turned off');
  assert.equal(stealthToRestore({ invisible: true, ghost: true }, { invisible: true, ghost: false }), 'ghost', 'only what is missing is added');
});
