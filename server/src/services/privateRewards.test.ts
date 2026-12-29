/**
 * A private (closed) room pays nothing, in any game — and one that was closed at any moment of a game does not count.
 *
 * Three things are held here: the shared check itself (tablePrivacy.ts), that every match game really stops at it
 * when played to its end, and — by reading the sources — that no new game and no new award path gets past without it.
 */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { readdirSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import path from 'path';
import { countsForRewards, gameStarts, isClosed, setPrivacy } from './tablePrivacy.js';
import { setPrivateRoomsAllowed } from './tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

const here = path.dirname(fileURLToPath(import.meta.url));
const serverSrc = path.join(here, '..');
const read = (rel: string) => readFileSync(path.join(serverSrc, rel), 'utf8');

// ── The check ───────────────────────────────────────────────────────────────

test('closed is closed, however a game keeps it', () => {
  for (const m of [
    { isPrivate: true }, { settings: { isPrivate: true } }, { settings: { password: 'x' } }, { settings: { privateTable: true } },
    { config: { isPrivate: true } }, { config: { password: 'x' } },
  ]) assert.equal(countsForRewards(m), false, JSON.stringify(m));
  for (const m of [{}, { isPrivate: false, settings: { isPrivate: false, password: '' } }, { config: { isPrivate: false, password: null } }]) {
    assert.equal(isClosed(m), false);
    assert.equal(countsForRewards(m), true);
  }
});

test('closed at any moment of the game: opening it again does not bring the game back; the next game starts clean', () => {
  const m: any = { id: 't', hostId: 'h' };
  gameStarts(m);
  setPrivacy(m, 'h', { isPrivate: true });
  setPrivacy(m, 'h', { isPrivate: false });
  assert.equal(countsForRewards(m), false);
  gameStarts(m);
  assert.equal(countsForRewards(m), true);
  // Born private (no switch was ever pressed), opened while the game is on.
  const b: any = { id: 't2', hostId: 'h', isPrivate: true };
  gameStarts(b);
  setPrivacy(b, 'h', { isPrivate: false });
  assert.equal(countsForRewards(b), false);
});

// ── The games that report through gameProgressService (XP, King points, play log, daily quest) ──

test('ended-by-the-server games: a private one is not reported at all', async () => {
  const P = await import('./gameProgressService.js');
  const adapter = {
    game: 'uno', minMs: 0,
    playing: (m: any) => m.status === 'active', completed: () => true,
    seats: () => [{ userId: 'a', won: true, present: true }, { userId: 'b', won: false, present: true }],
  };
  let n = 0;
  const run = (steps: Array<(m: any) => void>): number => {
    P.__resetTracking();
    const m: any = { id: `m${n++}`, hostId: 'h', status: 'waiting' };
    let events = 0, now = 0;
    for (const s of steps) { s(m); events += P.observe(adapter, m, (now += 1000)).length; }
    return events;
  };
  const start = (m: any) => { m.status = 'active'; };
  const end = (m: any) => { m.status = 'finished'; };
  const lobby = (m: any) => { m.status = 'waiting'; };
  const shut = (m: any) => { setPrivacy(m, 'h', { isPrivate: true }); };
  const open = (m: any) => { setPrivacy(m, 'h', { isPrivate: false }); };
  assert.equal(run([start, end]), 2);
  assert.equal(run([shut, start, end]), 0);
  assert.equal(run([shut, start, open, end]), 0, 'opened just before the end');
  assert.equal(run([start, shut, open, end]), 0, 'closed for a moment in the middle');
  assert.equal(run([shut, open, start, end]), 2, 'closed only in the lobby, before the game');
  assert.equal(run([shut, start, lobby, open, start, end]), 2, 'a game the host ended does not mark the next one');
  assert.equal(run([(m: any) => { m.isPrivate = true; }, start, end, open, start, end]), 2, 'the rematch in the open counts');
});

// ── The match games with a recorder, each played to its end ─────────────────

const POOL = Array.from({ length: 80 }, (_, i) => ({ name: `name${i}`, strength: 1 + (i % 9) }));
const LINE = { c: 2, w: 1, p: [10, 10, 200, 200, 300, 100] };
/** game → [people, bots]. A table that needs hands to move it gets the game's own bots. */
const RECORDER_GAMES: Record<string, [number, number]> = {
  lk: [2, 0], trust: [4, 0], identity: [4, 0], decode: [3, 0], one: [1, 5], gsp: [1, 5], mfn: [1, 5], bnk: [5, 0], auc: [4, 0], gal: [4, 0], tel: [4, 0], guess: [4, 0], bx: [2, 0], court: [4, 0], ag: [6, 0], ring: [4, 0], mine: [3, 0],
};
const DECODE = Array.from({ length: 10 }, (_, i) => ({ id: `p${i}`, category: 'cinema', question: 'q', answer: `answer ${i}`, variants: [], explanation: '', notes: ['', '', '', ''], pictures: ['a', 'b', 'c', 'd'] }));
type Privacy = 'public' | 'private' | 'opened' | 'closedAWhile';

async function play(game: string, how: Privacy): Promise<{ recorded: boolean; minted: boolean | null }> {
  const S: any = await import(`./${game}Service.js`);
  const [people, bots] = RECORDER_GAMES[game]!;
  let recorded = false, minted: boolean | null = null;
  S.setMatchRecorder(() => { recorded = true; });
  S._reset?.();
  let now = 1_000_000;
  const tag = `${game}_${how}`, host = `${tag}_0`;
  const m = ['gal', 'tel', 'bx'].includes(game) ? S.createMatch(host, 's0', 'n0', {}, undefined, now)
    : game === 'mfn' ? S.createMatch(host, 's0', 'n0', undefined, {}, now)
    : game === 'ag' ? S.createMatch(host, 's0', 'n0', undefined, true, now)
    : S.createMatch(host, 's0', 'n0', undefined, now);
  for (let i = 1; i < people; i++) S.joinMatch(m.id, `${tag}_${i}`, `s${i}`, `n${i}`, undefined, true);
  if (game === 'identity' || game === 'decode' || game === 'ring' || game === 'mine') for (let i = 1; i < people; i++) S.setReady(m.id, `${tag}_${i}`, true);
  for (let i = 0; i < bots; i++) S.addBot(m.id, host);
  const privacy = (on: boolean) => {
    setPrivacy(m, m.hostId, { isPrivate: on });
    if (game === 'mfn') m.settings.isPrivate = on;   // mfn.ts keeps its lobby's flag in step
  };
  if (how === 'private' || how === 'opened') privacy(true);
  const r = game === 'auc' || game === 'guess' || game === 'identity' ? S.startMatch(m.id, host, POOL, now) : game === 'decode' ? S.startMatch(m.id, host, DECODE, new Map(), now)
    : S.startMatch(m.id, host, now);
  assert.equal(r.ok, true, `${game}: ${r.error}`);
  if (how === 'opened') privacy(false);
  if (how === 'closedAWhile') { privacy(true); privacy(false); }
  for (let i = 0; i < 20_000 && !recorded && m.status !== 'results'; i++) {
    // a result is kept only when somebody found their name
    if (game === 'identity' && m.asker) S.guess(m.id, m.asker, m.turn, m.quests.get(m.asker).identity, now);
    // the presenter (the host) hands the point to whoever said it
    if (game === 'decode' && m.phase === 'guess') S.givePoint(m.id, host, m.index, `${tag}_1`, now);
    now += 1000;
    if (game === 'gal') for (let p = 0; p < people; p++) S.submitDrawing(m.id, `${tag}_${p}`, [LINE], now);
    // Nobody is really ploughing here: the seasons are taken as worked, or there would be no seal at the end.
    if (game === 'ag' && m.game) m.game.seasonsPlayed = m.game.seasons;
    // hands must do the passing, or a table left to the clock earns nothing
    if (game === 'ring' && m.phase === 'hold') { const r = S.give(m.id, m.holder, m.turn, S.targets(m, m.holder)[0], now); assert.equal(r.ok, true, r.error); }
    // hands must open the boxes
    if (game === 'mine' && m.manual < 6 && m.phase === 'turn') { const r = S.openBox(m.id, m.current, m.turn, m.board.findIndex((c: any) => !c.by && c.kind === 'empty'), now); assert.equal(r.ok, true, r.error); }
    S.advance(m, now);
    // The one game that makes money: the lord seals a peasant.
    if (game === 'ag' && m.phase === 'seal' && minted === null) {
      for (const e of m.game.estates) {
        for (const peasant of e.peasants) {
          const s = S.seal(m.id, e.lord, peasant, now);
          if (s.ok) { minted = !!s.mint; break; }
        }
        if (minted !== null) break;
      }
    }
  }
  assert.equal(m.status, 'results', `${game}: the game did not reach its end`);
  return { recorded, minted };
}

for (const game of Object.keys(RECORDER_GAMES)) {
  test(`${game}: only a game played in the open is recorded`, async () => {
    const open = await play(game, 'public');
    assert.equal(open.recorded, true, 'public');
    for (const how of ['private', 'opened', 'closedAWhile'] as const) {
      const r = await play(game, how);
      assert.equal(r.recorded, false, how);
      if (game === 'ag') assert.notEqual(r.minted, true, `${how}: the seal made a coin`);
    }
    if (game === 'ag') assert.equal(open.minted, true, 'in the open the seal is a coin');
  });
}

test('თოკო and ყაველა: a private round hands over nothing to write down, and its result says so', async () => {
  const T: any = await import('./tokoService.js');
  const Y: any = await import('./yavelaService.js');
  for (const closed of [false, true]) {
    const t = T.createMatch(`tk_${closed}_0`, 's0', 'n0', {}, undefined, true, 1000);
    T.joinMatch(t.id, `tk_${closed}_1`, 's1', 'n1', undefined, true);
    if (closed) setPrivacy(t, t.hostId, { isPrivate: true });
    assert.ok(T.startMatch(t.id, t.hostId, 2000));
    if (closed) setPrivacy(t, t.hostId, { isPrivate: false });
    for (const p of t.players) p.run = { throws: 20, hits: 10, bestCombo: 2, score: 500, caught: { golden: 1 }, junk: {} };
    const td = T.finalize(t.id);
    assert.equal(td.awards.length, closed ? 0 : 2);
    assert.equal(td.match.results.every((r: any) => r.closed), closed);

    const y = Y.createMatch(`yv_${closed}_0`, 's0', 'n0', { saved: true }, 1000);
    assert.ok(Y.joinMatch(y.code, `yv_${closed}_1`, 's1', 'n1', { saved: true }));
    if (closed) setPrivacy(y, y.hostId, { isPrivate: true });
    assert.ok(Y.startMatch(y.id, y.hostId, 2000));
    if (closed) setPrivacy(y, y.hostId, { isPrivate: false });
    for (const p of y.players) p.ms = 60_000;
    const yd = Y.finalize(y.id);
    assert.equal(yd.awards.length, closed ? 0 : 2);
    assert.equal(yd.match.results.every((r: any) => r.closed), closed);
  }
});

// ── Nothing new gets past ───────────────────────────────────────────────────

/** Every game that has private rooms, and the file where its rewards are stopped. A new one must be listed here. */
const GATED_IN: Record<string, string | null> = {
  ...Object.fromEntries(Object.keys(RECORDER_GAMES).map(g => [g, `services/${g}Service.ts`])),
  ...Object.fromEntries(['alias', 'blackout', 'cn', 'draw', 'ice', 'lies', 'spy', 'uno', 'ws', 'www', 'xm'].map(g => [g, 'services/gameProgressService.ts'])),
  toko: 'services/tokoService.ts', yavela: 'services/yavelaService.ts',
  joker: 'joker.ts', poker: 'poker/services/tableService.ts', mafia: 'socket.ts',
  sensei: 'senseiCoop.ts', deathrun: 'deathrun.ts',
  // Nothing is paid here at all (it is watching videos): the sweep below holds it to that.
  wp: null,
};

test('every game with private rooms is listed, and its file asks the shared check', () => {
  const client = readFileSync(path.join(serverSrc, '..', '..', 'client', 'src', 'lib', 'tablePrivacy.ts'), 'utf8');
  const prefixes = [...(/PRIVATE_PREFIXES[^[]*\[([^\]]*)\]/.exec(client)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map(x => x[1]!);
  assert.ok(prefixes.length >= 25, 'the client list was not found');
  const missing = prefixes.filter(p => !(p in GATED_IN));
  assert.deepEqual(missing, [], `private rooms without a reward gate: ${missing.join(', ')} — see countsForRewards`);
  for (const [game, file] of Object.entries(GATED_IN)) if (file) assert.ok(read(file).includes('countsForRewards('), `${game}: ${file} does not ask`);
});

/** A call of anything that pays, ranks or keeps a record. */
const PAYS = /\b(awardRun|applyXp|finishTable|awardKing|awardKingMatch|kingRecord|recordCompletion|award|grantInTx|addXP|grantCoins|mintSealCoin|mint|recordMatch|recordRound|recordAgStats|recordPlayed|recordGame|addGameResult|updateRatingsAfterGame|recordLeagueGame|recordWarGame|addPetXp|grantCosmeticItem|checkAchievements|checkAndAwardChallenges|consumeXpBoost|updateStats)\s*\(/;

/** Files that call one without asking, and why that is right. */
const NO_ROOM: Record<string, string> = {
  'checkers.ts': 'no private rooms', 'ludo.ts': 'no private rooms',
  'toko.ts': 'its rounds come from tokoService.finalize, which hands over none for a private room; solo runs have no room',
  'index.ts': 'periodic prizes, paid from boards a private game never reaches',
  'liveSocket.ts': 'a live broadcast, not a game room',
  'services/kingStats.ts': 'the funnel itself: its callers ask',
  'services/legacyService.ts': 'the XP funnel itself', 'services/xpCore.ts': 'the writer of XP and level coins itself',
  'services/gameXp.ts': 'one player, no room (room games ask before they call it)', 'soloXp.ts': 'one player, no room',
  'word.ts': 'one player, no room', 'dumbTest.ts': 'one player, no room', 'iq.ts': 'one player, no room', 'logic.ts': 'one player, no room',
  'yavela.ts': 'as toko', 'merge.ts': 'one player, no room',
  'poker/poker.ts': 'the table service reports only stretches played at open tables (countsForRewards there)', 'services/playerService.ts': 'the writers themselves', 'services/coinService.ts': 'the wallet itself',
  'services/logicService.ts': 'one player, no room', 'services/logicExamService.ts': 'one player, no room',
  'services/referralService.ts': 'inviting a friend', 'services/trickOrTreatService.ts': 'one player, no room',
  'ag.ts': 'the seal makes a coin only when agService.seal hands one over, and it asks',
  'poker/services/persistence.ts': 'a private table marks its hands closed (tableService asks) and they are skipped',
  'services/achievementService.ts': 'mafia only, called from socket.ts behind the check',
  'services/challengeService.ts': 'mafia only, called from socket.ts behind the check',
};

function sources(dir = ''): string[] {
  return readdirSync(path.join(serverSrc, dir), { withFileTypes: true }).flatMap(e => {
    const rel = dir ? `${dir}/${e.name}` : e.name;
    return e.isDirectory() ? sources(rel) : rel.endsWith('.ts') && !rel.endsWith('.test.ts') ? [rel] : [];
  });
}
/** The code without comments, definitions, and the recorders' own wiring (their one caller is gated, below). */
const code = (src: string) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/setMatchRecorder\(r => \{[\s\S]*?\}\);/g, '')
  .split('\n').filter(l => !/^\s*\/\/|function\s+\w+\s*\(/.test(l)).join('\n');

test('no file pays without asking the shared check', () => {
  const bad = sources().filter(f => PAYS.test(code(read(f))) && !read(f).includes('countsForRewards(') && !(f in NO_ROOM));
  assert.deepEqual(bad, [], `these pay rewards and never ask countsForRewards: ${bad.join(', ')}`);
  for (const f of ['checkers.ts', 'ludo.ts']) assert.ok(!/isPrivate|privateTable|PrivacyFields/.test(read(f)), `${f} got private rooms: gate its rewards`);
});

test('every match recorder is called behind the check, and every start begins clean', () => {
  const services = sources('services').filter(f => read(f).includes('export function setMatchRecorder'));
  assert.ok(services.length >= 13);
  for (const f of services) {
    const lines = read(f).split('\n');
    lines.forEach((l, i) => {
      if (!/\brecorder\(/.test(l) || /function/.test(l)) return;
      assert.ok(lines.slice(Math.max(0, i - 6), i + 1).some(x => x.includes('countsForRewards(')), `${f}:${i + 1} records without asking`);
    });
    assert.ok(read(f).includes('gameStarts('), `${f}: its start does not call gameStarts`);
  }
});
