import { test } from 'node:test';
import { strict as assert } from 'assert';
import { hasSeenGuide, markGuideSeen } from './guideSeen';

const mem = () => { const d = new Map<string, string>(); return { getItem: (k: string) => d.get(k) ?? null, setItem: (k: string, v: string) => { d.set(k, v); }, removeItem: (k: string) => { d.delete(k); } }; };

test('a guide is unseen until it is marked, per game', () => {
  (globalThis as any).localStorage = mem();
  assert.equal(hasSeenGuide('lk'), false);
  markGuideSeen('lk');
  assert.equal(hasSeenGuide('lk'), true);
  assert.equal(hasSeenGuide('auc'), false);
});

test('a broken or missing storage never throws', () => {
  (globalThis as any).localStorage = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(hasSeenGuide('lk'), false);
  assert.doesNotThrow(() => markGuideSeen('lk'));
  (globalThis as any).localStorage = { getItem: () => '[1,2]', setItem: () => {} };
  assert.equal(hasSeenGuide('lk'), false);
  delete (globalThis as any).localStorage;
  assert.equal(hasSeenGuide('lk'), false);
});
