/**
 * Every game in the catalogue is in a section.
 *
 * THE FAILURE THIS EXISTS FOR
 * ───────────────────────────
 * Membership of the hub is the `SECTIONS` list, not a field on the game — the
 * file says so — and a game absent from every section's `ids` is silently
 * never rendered. `sectionGames` maps section ids to definitions; it never asks
 * the other way round.
 *
 * So a new game can be completely finished — the definition added, the modal
 * wired, the server shipped, the tests green — and be invisible. Both სიტყვა
 * and ვინ თქვა? shipped that way. Nothing warned, because nothing was wrong:
 * the catalogue had them and the hub was never asked to show them.
 *
 * This reads the source rather than importing the component, because the
 * catalogue is built inside the component body out of closures over its own
 * state. Scraping is crude, so the parse is checked before it is trusted: if
 * either list comes back implausibly short the test fails rather than passing
 * on having found nothing.
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'GamesTab.tsx'), 'utf8');

/** The ids listed inside the SECTIONS array. */
function sectionIds(): string[] {
  const start = src.indexOf('const SECTIONS: SectionDef[] = [');
  assert.ok(start >= 0, 'SECTIONS has been renamed — this test is stale');
  const end = src.indexOf('\n];', start);
  assert.ok(end > start, 'could not find the end of SECTIONS');
  const block = src.slice(start, end);
  return [...block.matchAll(/'([a-z0-9_]+)'/g)]
    .map(m => m[1]!)
    // The section's own id and its title/emoji fields live in the same block.
    .filter(id => !['people', 'fun', 'mind', 'spaces'].includes(id));
}

/** Every game id the catalogue defines, from both the array and the pushes. */
function catalogueIds(): string[] {
  const start = src.indexOf('const defs: GameDef[] = [');
  assert.ok(start >= 0, 'the catalogue has been restructured — this test is stale');
  const end = src.indexOf('const byId', start);
  assert.ok(end > start, 'could not find the end of the catalogue');
  const block = src.slice(start, end);
  return [...block.matchAll(/\{\s*id:\s*'([a-z0-9_]+)'/g)].map(m => m[1]!);
}

/** The game ids of one category, in screen order. */
function idsOf(section: string): string[] {
  const block = new RegExp(`id: '${section}',[\\s\\S]*?ids: \\[([\\s\\S]*?)\\]`).exec(src)?.[1];
  assert.ok(block, `no category ${section}`);
  return [...block!.replace(/\/\/.*$/gm, '').matchAll(/'([a-z0-9_]+)'/g)].map(m => m[1]!);
}

const SECTION = sectionIds();
const PEOPLE = idsOf('people');
const FUN = idsOf('fun');
const CATALOGUE = catalogueIds();

test('the lists were actually parsed', () => {
  // A scrape that finds nothing would otherwise make every assertion below
  // vacuously true, which is the one way this test could lie.
  assert.ok(SECTION.length >= 25, `only ${SECTION.length} ids found in SECTIONS`);
  assert.ok(CATALOGUE.length >= 25, `only ${CATALOGUE.length} games found in the catalogue`);
});

test('every game in the catalogue appears in a section', () => {
  const missing = CATALOGUE.filter(id => !SECTION.includes(id));
  assert.deepEqual(missing, [],
    `these games are defined but can never be seen: ${missing.join(', ')}`);
});

test('no section lists a game twice', () => {
  const seen = new Set<string>();
  const dupes = SECTION.filter(id => (seen.has(id) ? true : (seen.add(id), false)));
  assert.deepEqual(dupes, [], `listed more than once: ${dupes.join(', ')}`);
});

test('the games added most recently are reachable', () => {
  // Named rather than left to the sweep above, because these are the ones that
  // shipped invisible and the regression would otherwise be a silent one.
  for (const id of ['word', 'whosaid', 'skittles', 'yavela', 'sensei', 'toko', 'ice', 'bx', 'gal', 'tel', 'auc', 'trust', 'guess', 'lk', 'one', 'bnk', 'gsp', 'mfn', 'court', 'ag', 'ring', 'mine']) {
    assert.ok(CATALOGUE.includes(id), `${id} is not in the catalogue`);
    assert.ok(SECTION.includes(id), `${id} is in the catalogue but in no section`);
  }
});

test('„ხალხისთვის აპლიკაციიდან“ is the first category, with the eight games moved out of გართობა', () => {
  assert.ok(/const SECTIONS: SectionDef\[\] = \[\s*\{[^{}]*?id: 'people', title: 'ხალხისთვის აპლიკაციიდან', emoji: '🎩'/.test(src.replace(/\/\/.*$/gm, '')), 'it is first');
  // მაფიის აუქციონი, გამოიცანი მოთამაშე, სკიტლსები, ყაველა, სენსეი, თოკო, ყინულის ბიძგი, ბალისტიქსი.
  assert.deepEqual(PEOPLE, ['identity', 'auc', 'guess', 'skittles', 'yavela', 'sensei', 'toko', 'ice', 'bx']);
  for (const id of PEOPLE) {
    assert.ok(CATALOGUE.includes(id), `${id} is in the catalogue`);
    assert.ok(!FUN.includes(id), `${id} left გართობა`);
    const newGames = /const NEW_GAMES = new Set\(\[([^\]]*)\]/.exec(src)?.[1] ?? '';
    assert.ok(newGames.includes(`'${id}'`), `${id} keeps its NEW badge`);
  }
});

test('არისტოკრატები და გლეხები is the first tile of გართობა, სასამართლო beside it; მაფიის ღამე, ვოროვსკოი ალიასი, ბუნკერი and აზაზელი follow', () => {
  assert.deepEqual(FUN.slice(0, 9), ['mine', 'ring', 'decode', 'ag', 'court', 'mfn', 'vor', 'bnk', 'one']);
  assert.ok(/logo: 'ag'/.test(src) && /case 'ag':/.test(src), 'it has its own art');
  assert.ok(CATALOGUE.includes('court'));
  assert.ok(/d\.id === 'mfn' \|\| d\.id === 'identity' \|\| d\.id === 'decode' \|\| d\.id === 'ring' \|\| d\.id === 'mine' \?/.test(src) && !/d\.id === 'court'/.test(src), 'court is an ordinary half-width tile');
  assert.ok(CATALOGUE.includes('mfn'));
  assert.ok(CATALOGUE.includes('bnk'));
  const newGames = /const NEW_GAMES = new Set\(\[([^\]]*)\]/.exec(src)?.[1] ?? '';
  assert.ok(/^\s*'ag',\s*'court',\s*'mfn',\s*'vor',\s*'bnk'/.test(newGames), 'it leads the NEW rail');
  assert.ok(/'one'/.test(newGames));
  assert.ok(/const fresh = \[\.\.\.NEW_GAMES\]/.test(src), 'the rail keeps that order across categories');
});

test('ჭორიანი სოფელი sits right after ლუდო, in a row of its own with ალიასი, before checkers|UNO; it is NEW and not first', () => {
  const i = FUN.indexOf('gsp');
  assert.ok(i > 0, 'not first');
  assert.equal(FUN[i - 1], 'lk');
  assert.equal(FUN[i + 1], 'alias');
  assert.equal(SECTION.filter(x => x === 'alias').length, 1, 'alias moved, not duplicated');
  assert.ok(i < FUN.indexOf('checkers'));
  assert.ok(Math.abs(FUN.indexOf('checkers') - FUN.indexOf('uno')) === 1, 'checkers and UNO stay side by side');
  assert.ok(CATALOGUE.includes('gsp'));
  const newGames = /const NEW_GAMES = new Set\(\[([^\]]*)\]/.exec(src)?.[1] ?? '';
  assert.ok(/'gsp'/.test(newGames), 'it carries the NEW badge');
});

test('ვოროვსკოი ალიასი comes right after the first row and მაფიის ღამე, NEW, and leaves no lone tile in the middle of a grid', () => {
  assert.equal(FUN.indexOf('vor'), 6);
  assert.equal(SECTION.filter(x => x === 'vor').length, 1);
  assert.ok(CATALOGUE.includes('vor'));
  const newGames = /const NEW_GAMES = new Set\(\[([^\]]*)\]/.exec(src)?.[1] ?? '';
  assert.ok(/'vor'/.test(newGames), 'it carries the NEW badge');
  // Two to a row: out of season (no October tile) each category is an even number, so no tile stands alone.
  const fun = FUN.filter(id => id !== 'trickortreat' && id !== 'mfn' && id !== 'decode' && id !== 'ring' && id !== 'mine'); // მაფიის ღამე, გაშიფრე, ბეჭედი and ნაღმი take a whole row
  assert.equal(fun.length % 2, 0, `the games section has ${fun.length} tiles: one would stand alone`);
  assert.equal(PEOPLE.filter(id => id !== 'identity').length % 2, 0, `the people section has ${PEOPLE.length} tiles: one would stand alone`);
});

test('the private-room notes and the ten-second notice use the owner’s words', () => {
  const privacy = readFileSync(path.join(here, '..', '..', 'lib', 'tablePrivacy.ts'), 'utf8');
  assert.ok(privacy.includes("PRIVATE_HUB_NOTE = 'დახურულ ოთახებში XP და ქულები არ იწერება.'"));
  assert.ok(privacy.includes("PRIVATE_RESULT = 'დახურულ ოთახებში XP და ქულები არ აისახება.'"));
  assert.ok(src.includes("'თამაშები, რომლებიც შექმნილია მაფიის აპლიკაციაში მყოფ მოთამაშეებზე, გადავიდა ცალკე კატეგორიაში'"));
  assert.ok(/MOVED_NOTICE_MS = 10_000/.test(src));
  assert.ok(/pointerEvents: 'none'/.test(src), 'it does not take taps meant for the page');
});

test('the hub knows how to count and open a ვოროვსკოი table', () => {
  assert.ok(/vor: \['vor'\]/.test(src), 'no live-count prefix for it');
  assert.ok(/pack: 'vor'/.test(src), 'the tile does not create a vor table');
  assert.ok(/logo: 'vor'/.test(src) && /case 'vor':/.test(src), 'it has no icon');
});

test('მაფიის ღამე is hidden behind the single MFN_VISIBLE flag (code and server stay intact)', () => {
  assert.ok(/if \(MFN_VISIBLE\) defs\.push\(\{ id: 'mfn'/.test(src), 'the tile is not gated by the flag');
  const flag = readFileSync(path.join(here, '..', '..', 'lib', 'featureFlags.ts'), 'utf8');
  assert.ok(/export const MFN_VISIBLE = (true|false);/.test(flag));
});
