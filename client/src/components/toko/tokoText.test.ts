/**
 * თოკო და ქაშაყუნები — the words.
 *
 * What was asked for is here word for word, and a test says so: the things he says while he fishes, and
 * the one thing he says to every fish he lands. A change to any of them is a change to what was asked
 * for, and this is the line to change on purpose. The rest of the text is checked for being Georgian
 * all through: not one Latin letter in anything the player can read.
 *
 *   npx tsx --test src/components/toko/tokoText.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import * as T from './tokoText.js';
import { FISH_IDS, JUNK_IDS } from './tokoTypes.js';

function strings(v: unknown, path = '', out: Array<[string, string]> = []): Array<[string, string]> {
  if (typeof v === 'string') out.push([path, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => strings(x, `${path}[${i}]`, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k !== 'id') strings(x, path ? `${path}.${k}` : k, out); }
  return out;
}
const ALL = strings({ ...T });

test('every string the player can read is Georgian: not one Latin letter in any of them', () => {
  assert.ok(ALL.length > 60, `only ${ALL.length} strings were found — the walk is not reaching them`);
  const bad = ALL.filter(([, s]) => /[A-Za-z]/.test(s));
  assert.deepEqual(bad, [], `Latin letters in: ${bad.map(([p, s]) => `${p} = "${s}"`).join(' | ')}`);
});

test('what he says while he fishes is what was asked for, word for word', () => {
  assert.deepEqual(T.TALK, [
    'სად მიდიხართ ქაშაყუნებო?',
    'მოდით ჩემო ქაშაყუნებო უნდა დაგიჭიროთ..',
    'როგორ ხართ ქაშაპუნებო?',
    'გინდათ თემქის ხევის პარკში წაგიყვანოთ ქაშაპუნებო?',
    'ხევისპარკი ყველაზე მაგარი ადგილია როცა გინდა გამოდი',
  ]);
});

test('and what he says to the fish he catches, and asks it', () => {
  assert.equal(T.CATCH, 'შენ დეგენიავე ქათქათა მონავნარე ქაშაპუნა');
  assert.equal(T.FRIENDS, 'მეგობრები სად არიან ქაშაპუნა?');
});

test('the game is called what it was asked to be called', () => {
  assert.equal(T.TITLE, 'თოკო და ქაშაყუნები');
});

test('every fish and every kind of rubbish has a name, a line about it, and something to say when it comes up', () => {
  for (const id of FISH_IDS) { assert.ok(T.FISH[id]?.name && T.FISH[id]?.blurb, `${id} is nameless`); }
  for (const id of JUNK_IDS) { assert.ok(T.JUNK[id]?.name && T.JUNK[id]?.blurb && T.JUNK_LINES[id], `${id} is nameless`); }
  const names = [...FISH_IDS.map(i => T.FISH[i].name), ...JUNK_IDS.map(i => T.JUNK[i].name)];
  assert.equal(new Set(names).size, names.length, 'two things have the same name');
});

test('there is something to say for every way it can go wrong, and a way for the day to end', () => {
  assert.ok(T.ESCAPE.length >= 2 && T.EARLY.length >= 2 && T.OVER.length >= 1 && T.GOLD.length > 5);
});

test('achievements are well formed', () => {
  assert.equal(new Set(T.ACHIEVEMENTS.map(a => a.id)).size, T.ACHIEVEMENTS.length);
  assert.ok(T.ACHIEVEMENTS.length >= 8);
  assert.ok(T.ACHIEVEMENTS.every(a => a.name && a.desc));
  assert.ok(T.HELP.length >= 4);
});
