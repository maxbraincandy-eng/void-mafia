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

import { ALIAS_WORDS, ALIAS_CARDS, ALIAS_CATEGORIES, ALIAS_DIFFICULTIES } from './aliasWords.js';
import { createMatch, joinMatch, startMatch, startTurn, markWord, rematch } from './aliasService.js';

/**
 * Georgian runs wide — up to 0.8em a letter — and the card has 292px of room on a 360px phone.
 * AliasGame shrinks the type for long words (wordSize); sixteen letters is the longest piece that
 * still fits at a size worth reading (22px).
 */
const MAX_WORD_LETTERS = 16;
/** Below this a team plays from memory within a few games. */
const MIN_BANK = 3000;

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

test('a new match opens with words nobody has been dealt lately, in this room or another', () => {
  const a = createMatch('recent_a', 'sock_ra', 'A', {});
  joinMatch(a.id, 'recent_b', 'sock_rb', 'B');
  assert.ok(startMatch(a.id, 'recent_a'));
  assert.ok(startTurn(a.id, 'recent_a'));
  const dealt = [a.currentWord!];
  for (let i = 0; i < 25; i++) {
    assert.ok(markWord(a.id, 'recent_a', true), 'a word could not be marked');
    dealt.push(a.currentWord!);
  }

  const next = createMatch('recent_c', 'sock_rc', 'C', {});
  // The recent words are kept to 60% of the bank at most, so the first 40% of a new deck is all fresh.
  const opening = new Set(next.deck.slice(0, Math.floor(ALIAS_WORDS.length * 0.4)));
  for (const w of dealt) assert.ok(!opening.has(w), `"${w}" was dealt a moment ago and opens the next match`);
  assert.deepEqual([...next.deck].sort(), [...ALIAS_WORDS].sort(), 'the new deck lost or repeated a word');
});

test('when a deck runs out it is dealt again, and the table carries on', () => {
  const m = createMatch('rebuild_a', 'sock_xa', 'A', {});
  joinMatch(m.id, 'rebuild_b', 'sock_xb', 'B');
  assert.ok(startMatch(m.id, 'rebuild_a'));
  assert.ok(startTurn(m.id, 'rebuild_a'));
  m.deckPos = m.deck.length;                       // the last word of the deck has been dealt
  assert.ok(markWord(m.id, 'rebuild_a', false));
  assert.equal(m.deckPos, 1, 'the deck was not dealt again');
  assert.equal(m.deck.length, ALIAS_WORDS.length);
  assert.ok(m.currentWord, 'no word came up after the deck ran out');
});

test('every word has exactly one category and one difficulty, and every category has all three', () => {
  assert.equal(ALIAS_CARDS.length, ALIAS_WORDS.length);
  for (const category of ALIAS_CATEGORIES) {
    for (const difficulty of ALIAS_DIFFICULTIES) {
      assert.ok(ALIAS_CARDS.some(c => c.category === category && c.difficulty === difficulty), `${category} has no ${difficulty}`);
    }
  }
  for (const c of ALIAS_CARDS) assert.ok((ALIAS_CATEGORIES as readonly string[]).includes(c.category) && (ALIAS_DIFFICULTIES as readonly number[]).includes(c.difficulty), c.word);
});
