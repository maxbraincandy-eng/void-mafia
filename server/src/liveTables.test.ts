/**
 * «აქტიური მაგიდები» (liveTables.ts): no database needed for the registry checks — A NEW GAME MUST BE REGISTERED.
 *   npx tsx --test src/liveTables.test.ts
 */
import { test, after } from 'node:test';
import { strict as assert } from 'node:assert';
import { readFileSync, readdirSync } from 'fs';
import { fileURLToPath } from 'url';

const src = fileURLToPath(new URL('.', import.meta.url));
const read = (f: string) => readFileSync(src + f, 'utf8');
after(() => { setTimeout(() => process.exit(0), 100).unref(); });

/** Every `register…Handlers` socket.ts calls, and the socket-room prefixes of its tables ([] = it has no tables). */
const HANDLERS: Record<string, string[]> = {
  Event: [], Live: [], News: [], Crowd: [], Logic: [], Merge: [], IQ: [], Dumb: [], Word: [], TrickOrTreat: [], MaxPuzzle: [], ModQuick: [],
  Checkers: ['ck'], Joker: ['jk'], Ludo: ['ld'], WWW: ['www'], Uno: ['uno'], Blackout: ['blackout'], Deathrun: ['deathrun'],
  Alias: ['alias', 'vor'], Yavela: ['yavela'], Toko: ['toko'], Ice: ['ice'], Bx: ['bx'], Gal: ['gal'], Tel: ['tel'], Auc: ['auc'],
  Trust: ['trust'], Identity: ['identity'], Decode: ['decode'], Ring: ['ring'], Mine: ['mine'], One: ['one'], Gsp: ['gsp'], Court: ['court'], Ag: ['ag'], Mfn: ['mfn'], Bnk: ['bnk'], Lk: ['lk'], Guess: ['guess'],
  SenseiCoop: ['sensei'], Draw: ['draw'], Codenames: ['cn'], Spyfall: ['spyfall'], Lies: ['lies'], Poker: ['poker'],
  SxvaMafia: ['xm'], WatchParty: ['wp'], WhoSaid: ['whosaid'],
};

test('every game on the server is registered for the owner\'s live tables', async () => {
  const { TABLE_ADAPTERS, HANGOUT_ROOMS } = await import('./liveTables.js');
  const { GAME_ROOM_PREFIXES } = await import('./gamesLive.js');
  for (const p of [...GAME_ROOM_PREFIXES, 'poker', 'mafia']) assert.ok(TABLE_ADAPTERS[p], `${p} is not in TABLE_ADAPTERS (liveTables.ts)`);

  const called = [...read('socket.ts').matchAll(/\bregister(\w+?)Handlers\(io\b/g)].map(x => x[1]!);
  assert.ok(called.length > 30, 'the scan still finds the games');
  for (const name of called) {
    assert.ok(HANDLERS[name], `register${name}Handlers is new: give its tables an adapter in liveTables.ts and name it here`);
    for (const p of HANDLERS[name]) assert.ok(TABLE_ADAPTERS[p], `${name}: no adapter for ${p}`);
  }

  // Every socket room a server file builds (`(id) => `xx:${id}``) is a table, a hang-out, or one of these.
  const NOT_TABLES = new Set(['live', 'clanchat', 'debate', 'spec', 'dm', 'clan', 'community', 'mars']);
  const files = [...readdirSync(src), ...readdirSync(src + 'poker').map(f => `poker/${f}`)].filter(f => f.endsWith('.ts') && !f.includes('.test.'));
  for (const f of files) {
    for (const x of read(f).matchAll(/(?:const \w*ROOM\w* = [^=]*=>\s*|socket\.join\()`([a-z]+):\$\{/g)) {
      const p = x[1]!;
      assert.ok(TABLE_ADAPTERS[p] || HANGOUT_ROOMS[p] || NOT_TABLES.has(p), `${f}: room "${p}:" is not registered in liveTables.ts`);
    }
  }
});

test('lobby, playing and over are told apart', async () => {
  const { stateOf } = await import('./liveTables.js');
  for (const s of ['lobby', 'waiting', 'open']) assert.equal(stateOf({ status: s }), 'lobby');
  for (const s of ['finished', 'results']) assert.equal(stateOf({ status: s }), 'over');
  for (const s of ['play', 'round', 'active', 'writing', 'playing']) assert.equal(stateOf({ status: s }), 'playing');
  assert.equal(stateOf({ phase: 'night' }), 'playing');
  assert.equal(stateOf({ phase: 'lobby' }), 'lobby');
});
