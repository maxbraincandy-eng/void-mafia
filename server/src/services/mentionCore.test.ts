import { test } from 'node:test';
import { strict as assert } from 'assert';
import { extractMentionIds, extractLegacyNames, mentionsToPlain, sanitizeMentionName } from './mentionCore.js';

test('tokens: ids extracted, deduped', () => {
  assert.deepEqual(extractMentionIds('hi @[ბატონი მაქსი](p1) and @[Void - News](p2) @[x y](p1)'), ['p1', 'p2']);
});
test('tokens: capped at 8', () => {
  const t = Array.from({ length: 12 }, (_, i) => `@[N${i}](id${i})`).join(' ');
  assert.equal(extractMentionIds(t).length, 8);
});
test('tokens: malformed ignored', () => {
  assert.deepEqual(extractMentionIds('@[a](b c) @[](x) @[ok]() @name'), []);
});
test('legacy: plain names, lowercased, tokens not re-read', () => {
  assert.deepEqual(extractLegacyNames('@Salius hi @[Bob Lee](p9) @salius @x'), ['salius']);
});
test('plain text conversion', () => {
  assert.equal(mentionsToPlain('yo @[🧪 ტესტი 01](p1)!'), 'yo @🧪 ტესტი 01!');
  assert.equal(mentionsToPlain('no mention @voidiq'), 'no mention @voidiq');
});
test('sanitize name', () => {
  assert.equal(sanitizeMentionName('A](b) [c]'), 'Ab c');
  assert.equal(sanitizeMentionName('x'.repeat(60)).length, 40);
});
