/**
 * ალიასი — the word bank and the deck.
 *
 * A describer reads each word off a phone, so a word the card cannot show is a card nobody can
 * play: a Latin letter that looks Georgian is a word no one can type into the chat, a stray space
 * is a word that is not the one on the list, and a word wider than the screen runs off its edge.
 * A duplicate is worse — it is dealt twice in one game and nobody can say why the game "knows" it.
 *
 *   npx tsx --test src/services/aliasWords.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import { ALIAS_WORDS } from './aliasWords.js';
import { createMatch, joinMatch, startMatch, startTurn, markWord, rematch } from './aliasService.js';

/**
 * Georgian runs wide — about 27px a letter at the card's 36px, which has 292px of room on a 360px
 * phone. AliasGame shrinks the type for long words (wordSize), and at its smallest 24px the longest
 * piece that still fits is sixteen letters.
 */
const MAX_WORD_LETTERS = 16;
/** Below this a team plays from memory within a few games. */
const MIN_BANK = 1500;

const WORD = /^[ა-ჰ]+(?:[ -][ა-ჰ]+)*$/;

test('the bank is big enough that a game is not played from memory', () => {
  assert.ok(ALIAS_WORDS.length >= MIN_BANK, `the bank has shrunk to ${ALIAS_WORDS.length} words`);
});

test('no word appears twice', () => {
  const seen = new Set<string>();
  const dupes = ALIAS_WORDS.filter(w => (seen.has(w) ? true : (seen.add(w), false)));
  assert.deepEqual(dupes, [], `dealt twice: ${dupes.join(', ')}`);
});

test('every word is written in Mkhedruli, with single spaces or hyphens between parts, and nothing else', () => {
  for (const w of ALIAS_WORDS) {
    assert.match(w, WORD, `"${w}" is not a clean Georgian word`);
  }
});

test('no word is too wide for the card', () => {
  for (const w of ALIAS_WORDS) {
    for (const part of w.split(/[ -]/)) {
      assert.ok(part.length <= MAX_WORD_LETTERS, `"${w}": "${part}" has ${part.length} letters`);
    }
  }
});

test('a match is dealt every word exactly once before any word comes round again', () => {
  const m = createMatch('words_host', 'sock_h', 'Host', {});
  assert.deepEqual([...m.deck].sort(), [...ALIAS_WORDS].sort());
  assert.equal(m.deckPos, 0);
});

test('a rematch carries on through the same deck — it never deals a word the table has already seen', () => {
  const m = createMatch('words_a', 'sock_a', 'A', {});
  joinMatch(m.id, 'words_b', 'sock_b', 'B');
  assert.ok(startMatch(m.id, 'words_a'), 'the match did not start');
  assert.ok(startTurn(m.id, 'words_a'), 'the turn did not start');

  const seen: string[] = [m.currentWord!];
  for (let i = 0; i < 3; i++) {
    assert.ok(markWord(m.id, 'words_a', true), 'a word could not be marked');
    seen.push(m.currentWord!);
  }
  const deck = [...m.deck];
  assert.equal(m.deckPos, 4);

  m.status = 'finished';
  assert.ok(rematch(m.id, 'words_a'), 'the rematch did not open');
  assert.equal(m.deckPos, 4, 'the rematch went back to the top of the deck');
  assert.deepEqual(m.deck, deck, 'the rematch reshuffled the deck');

  assert.ok(startMatch(m.id, 'words_a'));
  assert.ok(startTurn(m.id, 'words_a'));
  assert.equal(m.currentWord, deck[4]);
  assert.ok(!seen.includes(m.currentWord!), `"${m.currentWord}" was already dealt in the first game`);
});
