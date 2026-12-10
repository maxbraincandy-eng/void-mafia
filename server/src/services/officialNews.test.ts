import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanKind, NEWS_KINDS, KIND_PUSH } from './officialNews.js';

test('a kind is one of the five words, nothing else', () => {
  for (const k of NEWS_KINDS) assert.equal(cleanKind(k), k);
  for (const bad of ['', 'owner', '<b>x</b>', null, undefined, 5, {}, 'NEWS', 'news '])
    assert.equal(cleanKind(bad as unknown), null);
});

test('every kind has a line for the notification', () => {
  for (const k of NEWS_KINDS) assert.ok(KIND_PUSH[k].length > 2);
});
