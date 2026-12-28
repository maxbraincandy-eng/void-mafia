/**
 * მაფიის აუქციონი — 🗳 "ხალხი გადაწყვეტს": no sums, the players vote for the team that won.
 *
 *   npx tsx --test src/services/aucPeople.test.ts
 */
import { test, beforeEach } from 'node:test';
import { strict as assert } from 'node:assert';
import {
  createMatch, joinMatch, spectateMatch, startMatch, advance, stateFor, _reset, _setRng, _setStartSettings, setSettings, abortMatch,
  castVote, endVote, INTRO_MS, RUNOFF_MS, type AucMatch,
} from './aucService.js';
import { PLAIN_SETTINGS, DEFAULT_SETTINGS, settingsLabel, setPeopleVoteAllowed, type PoolEntry } from './aucCore.js';

setPeopleVoteAllowed(true);   // withdrawn from the game; the vote's code is still tested here
beforeEach(() => { _reset(); _setStartSettings(PLAIN_SETTINGS); let s = 3; _setRng(() => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x80000000; }); });

const T0 = 1_800_000_000_000;
const POOL: PoolEntry[] = Array.from({ length: 12 }, (_, i) => ({ name: `Lot ${i + 1}`, strength: i % 10 + 1 }));

/** A table of `n` that nobody bids in, played on to the vote. */
function toVote(n = 4, people = true): { m: AucMatch; now: number } {
  const m = createMatch('p0', 's0', 'Anna', undefined, T0);
  for (let i = 1; i < n; i++) joinMatch(m.id, `p${i}`, `s${i}`, `P${i}`);
  setSettings(m.id, 'p0', { people });
  assert.ok(startMatch(m.id, 'p0', POOL, T0).ok);
  let now = T0 + INTRO_MS;
  for (let i = 0; i < 400 && m.phase !== 'vote' && m.phase !== 'reveal'; i++) { advance(m, now); now += 1000; }
  return { m, now };
}
const vote = (m: AucMatch, ballots: Record<string, string>, now: number) => { for (const [u, t] of Object.entries(ballots)) assert.ok(castVote(m.id, u, t, now).ok, u); };

test('off by default; the label names the mode; without it the usual reveal follows', () => {
  assert.equal(createMatch('p0', 's0', 'A', undefined, T0).settings.people, false);
  assert.equal(DEFAULT_SETTINGS.people, false);
  assert.match(settingsLabel({ ...PLAIN_SETTINGS, people: true }), /ხალხი გადაწყვეტს/);
  assert.equal(toVote(3, false).m.phase, 'reveal');
});

test('with the mode on, the teams go to a vote and the public state never carries a strength or a sum', () => {
  const { m, now } = toVote();
  assert.equal(m.phase, 'vote');
  const s = stateFor(m, 'p1', now);
  assert.deepEqual([s.vote!.round, s.vote!.candidates.length, s.vote!.voted, s.vote!.total, s.vote!.mine], [1, 4, 0, 4, null]);
  assert.ok(!/strength|power/i.test(JSON.stringify(s).replace(/"power":null/g, '')), 'no strength in the state');
  vote(m, { p0: 'p1' }, now);
  const t = JSON.stringify(stateFor(m, 'p2', now));
  assert.equal(stateFor(m, 'p2', now).vote!.voted, 1);
  assert.equal(stateFor(m, 'p2', now).vote!.mine, null, 'nobody else\'s ballot is shown');
  assert.equal(stateFor(m, 'p0', now).vote!.mine, 'p1');
  assert.ok(!t.includes('counts'));
});

test('most votes wins; a vote can be changed; counts are shown at the end only', () => {
  const { m, now } = toVote();
  vote(m, { p0: 'p1', p1: 'p1', p2: 'p0' }, now);
  vote(m, { p2: 'p1' }, now);                                   // changed his mind
  assert.equal(m.phase, 'vote');
  vote(m, { p3: 'p0' }, now);                                   // the last one: closes at once
  assert.equal(m.status, 'results');
  const f = stateFor(m, 'p2', now).final!;
  assert.deepEqual(f.winners, ['p1']);
  assert.equal(f.draw, false);
  assert.deepEqual([f.rounds![0]!.counts.p1, f.rounds![0]!.counts.p0], [3, 1]);
  assert.ok(f.teams.every(t => t.power === null && t.bonus === null));
});

test('a tie goes to one run-off between only the tied teams; a second tie is a draw', () => {
  const { m, now } = toVote();
  vote(m, { p0: 'p0', p1: 'p0', p2: 'p1', p3: 'p1' }, now);
  assert.equal(m.phase, 'vote');
  const s = stateFor(m, 'p0', now);
  assert.deepEqual([s.vote!.round, s.vote!.candidates.sort(), s.vote!.voted], [2, ['p0', 'p1'], 0]);
  assert.equal(castVote(m.id, 'p2', 'p2', now).ok, false, 'only the tied teams can be chosen');
  assert.ok(Math.abs(s.left - RUNOFF_MS) < 1);
  vote(m, { p0: 'p0', p1: 'p0', p2: 'p1', p3: 'p1' }, now);
  const f = stateFor(m, 'p0', now).final!;
  assert.equal(m.status, 'results');
  assert.deepEqual([...f.winners].sort(), ['p0', 'p1']);
  assert.equal(f.draw, true);
  assert.equal(f.rounds!.length, 2);
});

test('a run-off decides it', () => {
  const { m, now } = toVote();
  vote(m, { p0: 'p0', p1: 'p0', p2: 'p1', p3: 'p1' }, now);
  vote(m, { p0: 'p1', p1: 'p1', p2: 'p1', p3: 'p0' }, now);
  assert.deepEqual(stateFor(m, 'p0', now).final!.winners, ['p1']);
  assert.equal(stateFor(m, 'p0', now).final!.draw, false);
});

test('no votes at all is a draw between every team, when the time is up', () => {
  const { m, now } = toVote(3);
  advance(m, m.deadline - 1);
  assert.equal(m.phase, 'vote');
  advance(m, m.deadline + 1);
  assert.equal(m.status, 'results');
  const f = stateFor(m, 'p0', now).final!;
  assert.equal(f.winners.length, 3);
  assert.equal(f.draw, true);
});

test('the time up with some votes counts them (a tie of the voters leads to the run-off)', () => {
  const { m, now } = toVote();
  vote(m, { p0: 'p2' }, now);
  advance(m, m.deadline + 1);
  assert.equal(m.status, 'results');
  assert.deepEqual(stateFor(m, 'p0', now).final!.winners, ['p2']);
});

test('spectators and strangers cannot vote; the host can end the vote early; nobody else can', () => {
  const { m, now } = toVote();
  spectateMatch(m.id, 'w1', 'ws', 'Watcher');
  assert.equal(castVote(m.id, 'w1', 'p0', now).ok, false);
  assert.equal(castVote(m.id, 'zz', 'p0', now).ok, false);
  assert.equal(stateFor(m, 'w1', now).vote!.canVote, false);
  assert.equal(castVote(m.id, 'p1', 'nobody', now).ok, false);
  vote(m, { p1: 'p3', p2: 'p3' }, now);
  assert.equal(endVote(m.id, 'p1', now).ok, false);
  assert.equal(endVote(m.id, 'p0', now).ok, true);
  assert.deepEqual(stateFor(m, 'p0', now).final!.winners, ['p3']);
  assert.equal(castVote(m.id, 'p0', 'p3', now).ok, false, 'closed');
});

test('terminating resets the vote; the stats record is made from the winners', () => {
  const { m, now } = toVote();
  vote(m, { p0: 'p1' }, now);
  assert.ok(abortMatch(m.id, 'p0').ok);
  assert.deepEqual([m.status, m.vote, m.voteResult], ['lobby', null, null]);
  assert.equal(stateFor(m, 'p0', now).vote, null);
});
