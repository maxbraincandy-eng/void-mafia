/**
 * ერთი ღამე — the rules: role sets, the night, the vote, the verdict.
 *
 *   npx tsx --test src/services/oneCore.test.ts
 */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  type Role, type Board, type Step, ROLES, NIGHT_ORDER, nightSteps, STEP_OPTIONS, presetFor, validateRoles, countCards, deal, rememberDeal, openStep, doAction, cleanAction, autoAction, actorsOf, actionStep,
  roleAt, midRoles, seatRoles, resolveVote, judge, cleanSettings, DEFAULT_SETTINGS, MAX_COPIES, TEAM_OF, snapshot,
} from './oneCore.js';

/** A table with known cards: seat -> role, and the three in the middle. */
function mk(seats: Record<string, Role>, mid: [Role, Role, Role]): { board: Board; start: Record<string, Role> } {
  const ids = Object.keys(seats);
  const deck: Role[] = [...ids.map(s => seats[s]!), ...mid];
  const board: Board = { deck, cards: Object.fromEntries(ids.map((s, i) => [s, i])), mid: [ids.length, ids.length + 1, ids.length + 2] };
  rememberDeal(board);
  return { board, start: { ...seats } };
}
const rnd = () => 0.3;

test('presets: every player count 3..10 is dealt players+3 cards, with 2 mafiosi, detective, pickpocket and intriguer', () => {
  for (let n = 3; n <= 10; n++) {
    const c = presetFor(n);
    assert.equal(countCards(c), n + 3, `n=${n}`);
    assert.equal(validateRoles(c, n), null, `n=${n}`);
    assert.equal(c.mafia, 2); assert.equal(c.detective, 1); assert.equal(c.pickpocket, 1); assert.equal(c.intriguer, 1);
    for (const r of ROLES) assert.ok((c[r] ?? 0) <= MAX_COPIES[r]);
  }
});

test('role set validation: card count, at least one mafioso, brothers only as a pair, no role over its copies', () => {
  const ok = presetFor(5);
  assert.equal(validateRoles(ok, 5), null);
  assert.deepEqual(validateRoles(ok, 6), { code: 'cards', have: 8, need: 9 });
  assert.deepEqual(validateRoles({ ...ok, mafia: 0, citizen: 3 }, 5), { code: 'mafia' });
  assert.deepEqual(validateRoles({ ...ok, brother: 1, citizen: 0 }, 5), { code: 'brothers' });
  assert.equal(validateRoles({ ...ok, brother: 2, drunk: 0, informant: 0 }, 5), null);
  assert.equal(validateRoles({ ...ok, hunter: 2, citizen: 0 }, 5)?.code, 'max');
  assert.equal(validateRoles({ mafia: 1, citizen: 3, detective: 1, pickpocket: 1, intriguer: 1 }, 4), null);
});

test('settings: only the allowed durations (anything else keeps the old value); roles are cleaned', () => {
  const s = cleanSettings({ day: 180, step: 8, ai: true, narrate: true, rolesMode: 'manual', roles: { mafia: 9, hunter: 1, bogus: 4 } }, DEFAULT_SETTINGS);
  assert.deepEqual([s.day, s.step, s.ai, s.narrate, s.rolesMode], [180, 8, true, true, 'manual']);
  assert.deepEqual(s.roles, { mafia: 2, hunter: 1 });
  assert.equal(cleanSettings({ day: 7, step: 99 }, DEFAULT_SETTINGS).day, 300);
  assert.equal(cleanSettings({ step: 3 }, DEFAULT_SETTINGS).step, 6);
});

test('the deal: one card each, three in the middle, nothing lost', () => {
  const seats = ['a', 'b', 'c', 'd', 'e'];
  const b = deal(seats, presetFor(5), rnd);
  assert.equal(b.deck.length, 8);
  assert.equal(new Set([...Object.values(b.cards), ...b.mid]).size, 8);
  assert.equal(b.mid.length, 3);
});

test('the night order is fixed', () => {
  assert.deepEqual([...NIGHT_ORDER], ['mafia', 'informant', 'brother', 'detective', 'pickpocket', 'intriguer', 'drunk', 'insomniac']);
});

test('mafia: two see each other; the informant sees both; brothers see each other; a lone brother sees nobody', () => {
  const { board, start } = mk({ a: 'mafia', b: 'mafia', c: 'informant', d: 'brother', e: 'brother', f: 'citizen' }, ['citizen', 'citizen', 'hunter']);
  const m = openStep(board, start, 'mafia');
  assert.deepEqual(m.info.a, [{ k: 'mafia', mates: ['b'] }]); assert.deepEqual(m.info.b, [{ k: 'mafia', mates: ['a'] }]);
  assert.equal(actionStep(start, 'mafia'), null);
  assert.deepEqual(openStep(board, start, 'informant').info.c, [{ k: 'informant', mafia: ['a', 'b'] }]);
  assert.equal(openStep(board, start, 'informant').info.a, undefined, 'the mafiosi are not told about the informant');
  assert.deepEqual(openStep(board, start, 'brother').info.d, [{ k: 'brother', mates: ['e'] }]);
  const one = mk({ a: 'mafia', b: 'brother', c: 'citizen' }, ['brother', 'mafia', 'drunk']);
  assert.deepEqual(openStep(one.board, one.start, 'brother').info.b, [{ k: 'brother', mates: [] }]);
});

test('a lone mafioso may look at ONE middle card (and nobody else has that)', () => {
  const { board, start } = mk({ a: 'mafia', b: 'citizen', c: 'detective' }, ['hunter', 'mafia', 'jester']);
  assert.equal(actionStep(start, 'mafia'), 'lone');
  const act = cleanAction('mafia', 'a', { mid: 1 }, board)!;
  const r = doAction(board, 'mafia', 'a', act);
  assert.deepEqual(r.info.a, [{ k: 'lone', idx: 1, role: 'mafia' }]);
  assert.equal(cleanAction('mafia', 'a', { mid: 3 }, board), null);
  assert.equal(cleanAction('mafia', 'a', {}, board), null);
});

test('the detective: one other player OR two different middle cards — nothing else', () => {
  const { board } = mk({ a: 'detective', b: 'mafia', c: 'citizen' }, ['hunter', 'jester', 'drunk']);
  const p = doAction(board, 'detective', 'a', cleanAction('detective', 'a', { player: 'b' }, board));
  assert.deepEqual(p.info.a, [{ k: 'det-player', id: 'b', role: 'mafia' }]);
  const mid = doAction(board, 'detective', 'a', cleanAction('detective', 'a', { mid: [0, 2] }, board));
  assert.deepEqual(mid.info.a, [{ k: 'det-mid', seen: [{ idx: 0, role: 'hunter' }, { idx: 2, role: 'drunk' }] }]);
  assert.equal(cleanAction('detective', 'a', { player: 'a' }, board), null, 'not himself');
  assert.equal(cleanAction('detective', 'a', { mid: [1, 1] }, board), null, 'two different cards');
  assert.equal(cleanAction('detective', 'a', { player: 'b', mid: [0, 1] }, board)?.kind, 'detective');
  assert.equal(cleanAction('detective', 'a', { player: 'zzz' }, board), null);
});

test('the pickpocket takes the card, sees it, and the other player holds his old one', () => {
  const { board } = mk({ a: 'pickpocket', b: 'mafia', c: 'citizen' }, ['hunter', 'jester', 'drunk']);
  const r = doAction(board, 'pickpocket', 'a', { kind: 'pickpocket', target: 'b' });
  assert.deepEqual(r.info.a, [{ k: 'pick', id: 'b', role: 'mafia' }]);
  assert.equal(roleAt(board, 'a'), 'mafia'); assert.equal(roleAt(board, 'b'), 'pickpocket');
  assert.deepEqual(r.chron, { k: 'pickpocket', by: 'a', target: 'b', took: 'mafia', gave: 'pickpocket', auto: undefined });
  assert.equal(cleanAction('pickpocket', 'a', { target: 'a' }, board), null);
});

test('the intriguer swaps two OTHER players, even the pickpocket with his new card, without looking', () => {
  const { board, start } = mk({ a: 'pickpocket', b: 'mafia', c: 'intriguer', d: 'citizen' }, ['hunter', 'jester', 'drunk']);
  doAction(board, 'pickpocket', 'a', { kind: 'pickpocket', target: 'b' }); // a: mafia, b: pickpocket
  const r = doAction(board, 'intriguer', 'c', cleanAction('intriguer', 'c', { a: 'a', b: 'd' }, board));
  assert.deepEqual(r.info, {});
  assert.equal(roleAt(board, 'a'), 'citizen'); assert.equal(roleAt(board, 'd'), 'mafia');
  assert.equal(cleanAction('intriguer', 'c', { a: 'c', b: 'd' }, board), null, 'not himself');
  assert.equal(cleanAction('intriguer', 'c', { a: 'a', b: 'a' }, board), null);
  assert.deepEqual(actorsOf(start, 'intriguer'), ['c']);
});

test('the drunk swaps with a middle card and does not see it; an action works on the SEAT even if its card was swapped before', () => {
  const { board, start } = mk({ a: 'drunk', b: 'intriguer', c: 'citizen', d: 'mafia' }, ['hunter', 'jester', 'detective']);
  doAction(board, 'intriguer', 'b', { kind: 'intriguer', a: 'a', b: 'c' }); // a now holds citizen, c holds drunk
  assert.deepEqual(actorsOf(start, 'drunk'), ['a'], 'the drunk is the one who STARTED as the drunk');
  const r = doAction(board, 'drunk', 'a', cleanAction('drunk', 'a', { mid: 0 }, board));
  assert.deepEqual(r.info, {});
  assert.equal(roleAt(board, 'a'), 'hunter');
  assert.deepEqual(midRoles(board), ['citizen', 'jester', 'detective'], 'the card he held (a citizen, after the intriguer) went to the middle');
  assert.equal(roleAt(board, 'c'), 'drunk', 'the intriguer\'s swap is untouched');
});

test('the insomniac learns his final card, and whether the card was changed (the card, not the name)', () => {
  const same = mk({ a: 'insomniac', b: 'citizen', c: 'intriguer', d: 'citizen' }, ['hunter', 'jester', 'detective']);
  assert.deepEqual(openStep(same.board, same.start, 'insomniac').info.a, [{ k: 'insomnia', role: 'insomniac', changed: false }]);
  doAction(same.board, 'intriguer', 'c', { kind: 'intriguer', a: 'a', b: 'b' });
  assert.deepEqual(openStep(same.board, same.start, 'insomniac').info.a, [{ k: 'insomnia', role: 'citizen', changed: true }]);
  // two equal citizens swapped: the role is the same, but the card is another one
  const eq = mk({ a: 'insomniac', b: 'citizen', c: 'intriguer', d: 'citizen' }, ['citizen', 'jester', 'detective']);
  doAction(eq.board, 'intriguer', 'c', { kind: 'intriguer', a: 'a', b: 'b' });
  doAction(eq.board, 'intriguer', 'c', { kind: 'intriguer', a: 'a', b: 'b' }); // swapped back
  assert.equal((openStep(eq.board, eq.start, 'insomniac').info.a![0] as any).changed, false);
});

test('a full night, in order: pickpocket steals a mafioso, the intriguer swaps the thief, the drunk takes the middle, the insomniac sees', () => {
  const { board, start } = mk({ p: 'pickpocket', m: 'mafia', i: 'intriguer', d: 'drunk', s: 'insomniac', c: 'citizen' }, ['mafia', 'hunter', 'jester']);
  doAction(board, 'pickpocket', 'p', { kind: 'pickpocket', target: 'm' });         // p: mafia, m: pickpocket
  doAction(board, 'intriguer', 'i', { kind: 'intriguer', a: 'p', b: 's' });        // p: insomniac, s: mafia
  doAction(board, 'drunk', 'd', { kind: 'drunk', mid: 0 });                        // d: mafia (mid), mid0: drunk
  const ins = openStep(board, start, 'insomniac');
  assert.deepEqual(ins.info.s, [{ k: 'insomnia', role: 'mafia', changed: true }]);
  assert.deepEqual(seatRoles(board), { p: 'insomniac', m: 'pickpocket', i: 'intriguer', d: 'mafia', s: 'mafia', c: 'citizen' });
  assert.deepEqual(midRoles(board), ['drunk', 'hunter', 'jester']);
  assert.equal(snapshot(board).seats.d, 'mafia');
});

test('timeouts: random for the detective, pickpocket, drunk and the lone mafioso; the intriguer does nothing', () => {
  const { board } = mk({ a: 'detective', b: 'citizen', c: 'citizen' }, ['hunter', 'jester', 'drunk']);
  for (const step of ['detective', 'pickpocket', 'mafia', 'drunk'] as Step[]) {
    const a = autoAction(step, 'a', board, rnd);
    assert.ok(a, step);
    assert.ok(cleanAction(step, 'a', a.kind === 'detective' ? a : a, board) !== undefined);
  }
  assert.equal(autoAction('intriguer', 'a', board, rnd), null);
  const skipped = doAction(board, 'intriguer', 'a', null, true);
  assert.deepEqual(skipped.chron, { k: 'intriguer', by: 'a', skipped: true });
  const auto = doAction(board, 'pickpocket', 'a', autoAction('pickpocket', 'a', board, rnd), true);
  assert.equal((auto.chron as any).auto, true);
});

// ── the vote ────────────────────────────────────────────────────────────────────

const R = (m: Record<string, Role>) => m;

test('vote: the most votes dies when it is at least 2', () => {
  const o = resolveVote({ a: 'c', b: 'c', c: 'a', d: 'b' }, R({ a: 'citizen', b: 'citizen', c: 'citizen', d: 'citizen' }));
  assert.deepEqual(o.dead, ['c']); assert.equal(o.counts.c, 2);
});
test('vote: a tie at the top kills ALL tied players', () => {
  const o = resolveVote({ a: 'c', b: 'c', c: 'a', d: 'a', e: 'e1' }, R({ a: 'citizen', b: 'citizen', c: 'citizen', d: 'citizen', e: 'citizen', e1: 'citizen' }));
  assert.deepEqual([...o.dead].sort(), ['a', 'c']);
});
test('vote: nobody has more than one vote -> nobody dies; no votes at all -> nobody dies', () => {
  assert.deepEqual(resolveVote({ a: 'b', b: 'c', c: 'a' }, R({ a: 'citizen', b: 'citizen', c: 'citizen' })).dead, []);
  assert.deepEqual(resolveVote({}, R({ a: 'citizen' })).dead, []);
});
test('hunter: the one he voted for dies with him — and it chains; a hunter who did not vote shoots nobody', () => {
  const o = resolveVote({ a: 'h', b: 'h', h: 'x', c: 'a' }, R({ a: 'citizen', b: 'citizen', c: 'citizen', h: 'hunter', x: 'citizen' }));
  assert.deepEqual(o.dead, ['h', 'x']); assert.deepEqual(o.shots, [{ hunter: 'h', target: 'x' }]);
  const chain = resolveVote({ a: 'h', b: 'h', h: 'g', g: 'z' }, R({ a: 'citizen', b: 'citizen', h: 'hunter', g: 'hunter', z: 'citizen' }));
  assert.deepEqual(chain.dead, ['h', 'g', 'z']);
  const none = resolveVote({ a: 'h', b: 'h' }, R({ a: 'citizen', b: 'citizen', h: 'hunter' }));
  assert.deepEqual(none.dead, ['h']); assert.deepEqual(none.shots, []);
  const already = resolveVote({ b: 'h', c: 'h', d: 'a', h: 'a' }, R({ a: 'citizen', b: 'citizen', c: 'citizen', d: 'citizen', h: 'hunter' }));
  assert.deepEqual([...already.dead].sort(), ['a', 'h']); assert.deepEqual(already.shots, [], 'he shot someone who was already dead');
});
test('hunter is by the FINAL card: a hunter who was swapped away is just a citizen', () => {
  const o = resolveVote({ a: 'h', b: 'h', h: 'x' }, R({ a: 'citizen', b: 'citizen', h: 'citizen', x: 'hunter' }));
  assert.deepEqual(o.dead, ['h']);
});

// ── who wins ────────────────────────────────────────────────────────────────────

test('town wins when a mafioso is among the dead, mafia and informant lose', () => {
  const v = judge({ a: 'mafia', b: 'informant', c: 'citizen', d: 'mafia' }, ['a']);
  assert.equal(v.town, true); assert.equal(v.mafia, false);
  assert.deepEqual(v.winners, ['c']);
});
test('mafia and informant win together when no mafioso died', () => {
  const v = judge({ a: 'mafia', b: 'informant', c: 'citizen', d: 'detective' }, ['c']);
  assert.deepEqual(v.winners.sort(), ['a', 'b']);
  assert.equal(judge({ a: 'mafia', b: 'informant', c: 'citizen', d: 'detective' }, []).mafia, true, 'nobody died: mafia wins');
});
test('no mafioso among the players: town wins only if nobody died', () => {
  assert.deepEqual(judge({ a: 'citizen', b: 'detective', c: 'citizen' }, []).winners.sort(), ['a', 'b', 'c']);
  assert.deepEqual(judge({ a: 'citizen', b: 'detective', c: 'citizen' }, ['a']).winners, []);
});
test('no mafioso among the players: the informant alone wins when someone else died, not when nobody did', () => {
  const roles = { a: 'informant', b: 'citizen', c: 'detective' } as Record<string, Role>;
  assert.deepEqual(judge(roles, ['b']).winners, ['a']);
  assert.deepEqual(judge(roles, []).winners.sort(), ['b', 'c'], 'nobody died: town');
  assert.deepEqual(judge(roles, ['a']).winners, [], 'only the informant died: no one wins');
});
test('the jester wins only if he died; then the mafia loses, and town wins only if a mafioso also died', () => {
  const roles = { j: 'jester', m: 'mafia', i: 'informant', c: 'citizen' } as Record<string, Role>;
  const a = judge(roles, ['j']);
  assert.deepEqual(a.winners, ['j']); assert.equal(a.town, false); assert.equal(a.mafia, false);
  const b = judge(roles, ['j', 'm']);
  assert.deepEqual(b.winners.sort(), ['c', 'j']);
  assert.deepEqual(judge(roles, ['c']).winners.sort(), ['i', 'm'], 'the jester lives: he does not win');
  assert.equal(judge({ j: 'jester', a: 'informant', b: 'citizen' }, ['j']).won.a, false, 'the informant alone loses with the dead jester');
});
test('several sides can win at once, and a role is a team by its final card', () => {
  const v = judge({ a: 'jester', b: 'hunter', c: 'mafia', d: 'pickpocket' }, ['a', 'c']);
  assert.deepEqual(v.winners.sort(), ['a', 'b', 'd']);
  assert.equal(TEAM_OF.pickpocket, 'town'); assert.equal(TEAM_OF.informant, 'mafia'); assert.equal(TEAM_OF.jester, 'jester');
});

test('the night steps of a role set are exactly the roles present in it, in the stated order', () => {
  assert.deepEqual(nightSteps({ mafia: 2, detective: 1, pickpocket: 1, intriguer: 1, citizen: 1 }), ['mafia', 'detective', 'pickpocket', 'intriguer']);
  assert.deepEqual(nightSteps({ citizen: 3, insomniac: 1, mafia: 1, brother: 2, hunter: 1, jester: 1 }), ['mafia', 'brother', 'insomniac']);
  for (let n = 3; n <= 10; n++) {
    const c = presetFor(n);
    const steps = nightSteps(c);
    assert.deepEqual(steps, NIGHT_ORDER.filter(r => (c[r] ?? 0) > 0), `preset ${n}`);
    assert.ok(steps.every(r => (c[r] ?? 0) > 0) && steps.length === new Set(steps).size);
    for (const r of ['hunter', 'jester', 'citizen'] as const) assert.ok(!(steps as string[]).includes(r), 'roles without a night action have no step');
  }
  assert.deepEqual(STEP_OPTIONS, [4, 6, 8, 10]);
});
