import { test } from 'node:test';
import assert from 'node:assert/strict';
import { photoRect, wrapText, clampCentre } from './storyImage.ts';
import { nameKey } from '../../utils/nameKey.ts';

test('fit shows the whole photo, fill covers the frame', () => {
  assert.deepEqual(photoRect(1000, 1000, 720, 1280, 'fit'), { x: 0, y: 280, w: 720, h: 720 });
  assert.deepEqual(photoRect(1000, 1000, 720, 1280, 'fill'), { x: -280, y: 0, w: 1280, h: 1280 });
});

test('text wraps by words, a long word by letters, and keeps its own line breaks', () => {
  const measure = (s: string) => s.length;
  assert.deepEqual(wrapText('ორი სიტყვა აქ', 8, measure), ['ორი', 'სიტყვა', 'აქ']);
  assert.deepEqual(wrapText('abcdefgh', 3, measure), ['abc', 'def', 'gh']);
  assert.deepEqual(wrapText('a\n\nb', 8, measure), ['a', '', 'b']);
});

test('a dragged text stays inside the frame', () => {
  assert.equal(clampCentre(-1, 0.2), 0.1);
  assert.equal(clampCentre(2, 0.2), 0.9);
  assert.equal(clampCentre(0.5, 3), 0.5);
});

test('names compare by how they read', () => {
  assert.equal(nameKey('  ბატონი  მაქსი '), nameKey('ბატონიმაქსი'));
  assert.equal(nameKey('ᲑᲐᲢᲝᲜᲘ\u00a0Მაქსი'), nameKey('ბატონი მაქსი'));
  assert.equal(nameKey('Max\u200b Brain'), 'maxbrain');
});
