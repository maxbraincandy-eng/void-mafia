/**
 * Every game with an invite button can actually be invited to.
 *
 * THE FAILURE THIS EXISTS FOR
 * ───────────────────────────
 * An invitation crosses three places that share nothing but a string: the lobby's button says which game
 * ("sensei"), the server decides whether that is a game it will carry an invitation for, and the app-wide
 * overlay that receives it must know the game's name, its picture, and how to walk into it. Leave out any
 * one and nothing fails loudly: the button is pressed, and the server says "Invalid invite", or the
 * overlay opens with a bare id, or "Accept" does nothing at all.
 *
 * This reads the sources rather than importing them, because the server's list is a constant inside a very
 * large file and the overlay builds its joins out of stores. Scraping is crude, so the parse is checked
 * before it is trusted.
 *
 *   npx tsx --test src/components/social/gameInvite.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';
import { readFileSync, readdirSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';

const here = path.dirname(fileURLToPath(import.meta.url));
const clientSrc = path.resolve(here, '../..');
const serverSocket = readFileSync(path.resolve(here, '../../../../server/src/socket.ts'), 'utf8');
const overlay = readFileSync(path.join(here, 'GameInviteOverlay.tsx'), 'utf8');

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else if (p.endsWith('.tsx')) out.push(p);
  }
  return out;
}

/** The games a lobby has an invite button for. */
function buttonGames(): Map<string, string[]> {
  const found = new Map<string, string[]>();
  for (const file of walk(clientSrc)) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/<GameInviteButton\s+game="([a-z0-9_]+)"/g)) {
      const list = found.get(m[1]!) ?? [];
      list.push(path.relative(clientSrc, file));
      found.set(m[1]!, list);
    }
    // The shared waiting room carries the invite button itself, for the game named by its prefix.
    for (const m of src.matchAll(/<TableWaitingRoom\b/g)) {
      const end = src.indexOf('/>', m.index!);
      const el = src.slice(m.index!, end > 0 ? end : undefined);
      const g = /\bprefix="([a-z0-9_]+)"/.exec(el)?.[1];
      if (!g || /\bhideInvite\b/.test(el)) continue;
      const list = found.get(g) ?? [];
      list.push(path.relative(clientSrc, file));
      found.set(g, list);
    }
  }
  return found;
}

/**
 * The keys of an object literal that starts at `marker` and ends at the first line that is only `};`.
 * `perLine`: one entry to a line, each key the first thing on it (the server's, whose values are objects
 * with keys of their own); otherwise several pairs may share a line and every `key: 'value'` is one.
 */
function keysAfter(src: string, marker: string, perLine = false): string[] {
  const start = src.indexOf(marker);
  assert.ok(start >= 0, `${marker} has been renamed — this test is stale`);
  const end = src.indexOf('\n};', start);
  assert.ok(end > start, `could not find the end of ${marker}`);
  const block = src.slice(start, end);
  const re = perLine ? /^\s+([a-z][a-z0-9]*):\s*\{/gm : /(?:^|[\s{,])([a-z][a-z0-9]*):\s*'/g;
  return [...block.matchAll(re)].map(m => m[1]!);
}

const BUTTONS = buttonGames();
const SERVER = keysAfter(serverSocket, 'const INVITABLE_GAMES', true);
const LABELS = keysAfter(overlay, 'const GAME_LABEL');
const EMOJIS = keysAfter(overlay, 'const GAME_EMOJI');

test('the lists were actually parsed', () => {
  assert.ok(BUTTONS.size >= 12, `only ${BUTTONS.size} games with an invite button were found`);
  assert.ok(SERVER.length >= 12, `only ${SERVER.length} games in the server's list`);
  assert.ok(LABELS.length >= 12 && EMOJIS.length >= 12, 'the overlay\'s names or pictures were not found');
  assert.ok(BUTTONS.has('alias') && SERVER.includes('alias') && LABELS.includes('alias'), 'the parse is not finding what it should');
});

test('every game with an invite button is one the server will carry an invitation for', () => {
  const missing = [...BUTTONS.keys()].filter(g => !SERVER.includes(g));
  assert.deepEqual(missing, [], `the button is there but the server says "Invalid invite": ${missing.map(g => `${g} (${BUTTONS.get(g)!.join(', ')})`).join('; ')}`);
});

test('every game the server carries an invitation for is named and pictured by the overlay that receives it', () => {
  assert.deepEqual(SERVER.filter(g => !LABELS.includes(g)), [], 'the overlay would show a bare id');
  assert.deepEqual(SERVER.filter(g => !EMOJIS.includes(g)), [], 'the overlay would show a controller instead of the game\'s picture');
});

test('"Accept" does something for every game: each is joined, one way or another', () => {
  const accept = overlay.slice(overlay.indexOf('const accept = () =>'));
  assert.ok(accept.length > 100, 'could not find accept');
  const unhandled = SERVER.filter(g => !accept.includes(`game === '${g}'`));
  assert.deepEqual(unhandled, [], `accepting an invitation to ${unhandled.join(', ')} would do nothing`);
});

test('the two games with rooms and voices can be invited to, from their lobbies', () => {
  for (const g of ['sensei', 'yavela']) {
    assert.ok(BUTTONS.has(g), `${g} has no invite button`);
    assert.ok(SERVER.includes(g), `${g} is not in the server's list`);
  }
  assert.ok(BUTTONS.get('sensei')!.some(f => /SenseiCoop/.test(f)), 'the Sensei button is not in its lobby');
  assert.ok(BUTTONS.get('yavela')!.some(f => /YavelaRoom/.test(f)), 'the Yavela button is not in its lobby');
});
