/**
 * ყაველას თავგადასავალი — the rooms, the clock and the claims.
 *
 * What can go wrong here is quiet. A phone that is believed about a medal it never had; a round that
 * is never closed because the last player dropped or went quiet (there is no clock to close it
 * now: a run lasts as long as the player does); a winner's cup handed to somebody who beat nobody.
 * So most of these tests are about what the server refuses, and about what is left when somebody
 * walks out.
 *
 *   npx tsx --test src/services/yavelaService.test.ts
 */

import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, leaveMatch, listMatches, startMatch, report, finalize, rematch, allFinished, closesAt, live, sweepStale,
  resumeForUser, disconnectSocket, publicView, clampClaim, soloStart, soloFinish, tableOf, getMatch, _reset,
  COUNTDOWN_MS, GRACE_MS, MAX_PLAYERS, MIN_REPORT_GAP_MS, MIN_HAND_MS, STALE_MS, MAX_ROUND_MS,
} from './yavelaService.js';
import { Rain, makeSchedule, arrived, pointsOf, LIVES, type Item } from './yavelaSchedule.js';

/** The same fixture as the client's test: this file is a copy, and has to stay one. */
const GOLDEN = { seed: 20241206, length: 122, hash: 888726295 };
const KINDS = ['cup', 'gold', 'silver', 'bronze', 'danger', 'surrender'];
const fingerprint = (items: Item[]) => {
  let h = 0;
  for (const it of items) h = (h * 31 + it.t * 17 + it.x * 7 + it.vy * 3 + KINDS.indexOf(it.kind) * 11 + it.arrive) % 1000000007;
  return h;
};

beforeEach(() => _reset());

const T0 = 1_000_000;
/** A room of `n` people, the first of them the host. */
function room(n: number, tag = 'r') {
  const m = createMatch(`${tag}_1`, `${tag}_s1`, 'Host', { saved: true }, T0);
  for (let i = 2; i <= n; i++) joinMatch(m.code, `${tag}_${i}`, `${tag}_s${i}`, `P${i}`, { saved: true });
  return m;
}
const SEED = 5150;
const sched = makeSchedule(SEED);

test('golden: the server\'s rain is the client\'s, number for number', () => {
  const s = makeSchedule(GOLDEN.seed);
  assert.equal(s.length, GOLDEN.length);
  assert.equal(fingerprint(s), GOLDEN.hash);
  // made as it goes, it is the same rain
  const rain = new Rain(GOLDEN.seed);
  for (let ms = 0; ms <= 60_000; ms += 3_000) rain.ensure(ms);
  assert.equal(fingerprint(rain.items.filter(i => i.t < 60_000)), GOLDEN.hash);
});

test('a room: made, found by its code, joined, and left', () => {
  const m = room(3);
  assert.equal(m.players.length, 3);
  assert.equal(m.status, 'lobby');
  assert.equal(getMatch(m.id), m);
  assert.deepEqual(listMatches().map(x => ({ code: x.code, hostName: x.hostName, playerCount: x.playerCount })), [{ code: m.code, hostName: 'Host', playerCount: 3 }]);
  assert.equal(joinMatch('NOPE00', 'x', 'sx', 'X'), null);
  leaveMatch(m.id, 'r_3');
  assert.equal(m.players.length, 2);
  assert.equal(tableOf('r_3'), null);
});

test('a room holds eight, and nobody joins one that has begun', () => {
  const m = room(MAX_PLAYERS);
  assert.equal(joinMatch(m.code, 'late', 'sl', 'Late'), null, 'a ninth sat down');
  leaveMatch(m.id, 'r_8');
  assert.ok(joinMatch(m.code, 'late', 'sl', 'Late'));
  startMatch(m.id, 'r_1', T0, SEED);
  assert.equal(joinMatch(m.code, 'later', 'sl2', 'Later'), null, 'somebody joined in the middle of a round');
  assert.equal(listMatches().length, 0, 'a room in play is still offered');
  // Someone who was already in is only back on a new socket.
  assert.equal(joinMatch(m.code, 'r_2', 'new_socket', 'P2')?.players.find(p => p.userId === 'r_2')?.socketId, 'new_socket');
});

test('the host passes on when the host walks out, and the room goes when the last does', () => {
  const m = room(3);
  leaveMatch(m.id, 'r_1');
  assert.equal(m.hostId, 'r_2');
  assert.equal(listMatches()[0]?.hostName, 'P2');
  leaveMatch(m.id, 'r_2');
  leaveMatch(m.id, 'r_3');
  assert.equal(getMatch(m.id), null);
});

test('only the host starts, only from the lobby; the rain is chosen then, and starts after the countdown', () => {
  const m = room(2);
  assert.equal(publicView(m).seed, null, 'the rain was known in the lobby');
  assert.equal(startMatch(m.id, 'r_2', T0, SEED), null);
  const s = startMatch(m.id, 'r_1', T0, SEED);
  assert.ok(s);
  assert.equal(s!.status, 'round');
  assert.equal(s!.startAt, T0 + COUNTDOWN_MS);
  assert.equal(s!.startedWith, 2);
  assert.ok(s!.schedule instanceof Rain);
  s!.schedule!.ensure(60_000);
  assert.deepEqual(s!.schedule!.items.filter(i => i.t < 60_000), sched);
  assert.equal(publicView(s!, T0).seed, SEED);
  assert.equal('durationMs' in publicView(s!, T0), false, 'a round has no length to tell anybody');
  assert.equal(publicView(s!, T0).serverNow, T0);
  assert.equal(startMatch(m.id, 'r_1', T0, SEED), null, 'started twice');
});

test('a claim is cut down to what could have reached him, and what the clock allows', () => {
  const rain = new Rain(SEED);
  const ceiling = arrived(sched, 20_000);
  const greedy = { counts: { bronze: 9999, silver: 9999, gold: 9999, cup: 9999 }, hits: 9999, ms: 20_000 };
  const c = clampClaim(rain, greedy, 60_000);
  assert.deepEqual(c.counts, ceiling.counts);
  assert.equal(c.hits, Math.min(LIVES, ceiling.hazards));
  assert.equal(clampClaim(rain, greedy, 5000).ms, 5000, 'he cannot have played longer than the clock says');
  assert.deepEqual(clampClaim(rain, { counts: { bronze: 5 }, hits: 1, ms: 0 }, 60_000).counts, { bronze: 0, silver: 0, gold: 0, cup: 0 }, 'a claim of nothing having happened yet');
  for (const junk of [null, undefined, 7, 'x', { counts: 'x', hits: 'y', ms: NaN }, { counts: { bronze: -4, silver: Infinity, gold: {}, cup: [] }, hits: -1, ms: -5 }]) {
    const j = clampClaim(rain, junk, 60_000);
    assert.deepEqual(j.counts, { bronze: 0, silver: 0, gold: 0, cup: 0 });
    assert.equal(j.hits, 0);
    assert.equal(j.ms, 0);
  }
});

test('a phone is believed up to the ceiling, never past it, and never takes a claim back', () => {
  const m = room(2);
  startMatch(m.id, 'r_1', T0, SEED);
  const at = T0 + COUNTDOWN_MS + 20_000;
  const ceil = arrived(sched, 20_000);
  assert.equal(report(m.id, 'r_2', { counts: { bronze: 999, silver: 0, gold: 0, cup: 999 }, hits: 0, ms: 20_000 }, at), true);
  const p = m.players[1]!;
  assert.deepEqual(p.counts, { bronze: ceil.counts.bronze, silver: 0, gold: 0, cup: ceil.counts.cup });
  assert.equal(pointsOf(p.counts), ceil.counts.bronze + ceil.counts.cup * 10);
  // A later claim of less does not undo it.
  report(m.id, 'r_2', { counts: { bronze: 1, silver: 0, gold: 0, cup: 0 }, hits: 0, ms: 21_000 }, at + 1000);
  assert.equal(p.counts.bronze, ceil.counts.bronze);
  assert.equal(p.ms, 21_000);
});

test('claims before the round, from strangers, too fast, or after a phone has said it is done are ignored', () => {
  const m = room(2);
  startMatch(m.id, 'r_1', T0, SEED);
  const go = T0 + COUNTDOWN_MS;
  const claim = (ms: number) => ({ counts: { bronze: 1, silver: 0, gold: 0, cup: 0 }, hits: 0, ms });
  assert.equal(report(m.id, 'r_2', claim(8000), T0 + 1000), false, 'a claim before the countdown was over');
  assert.equal(report(m.id, 'stranger', claim(8000), go + 8000), false);
  assert.equal(report(m.id, 'r_2', claim(8000), go + 8000), true);
  assert.equal(report(m.id, 'r_2', claim(8100), go + 8000 + MIN_REPORT_GAP_MS - 1), false, 'a flood of claims');
  assert.equal(report(m.id, 'r_2', claim(8100), go + 8000 + MIN_REPORT_GAP_MS), true);
  assert.equal(report(m.id, 'r_2', claim(9000), go + 9000, true), true, 'the last word is always heard');
  assert.equal(m.players[1]!.finished, true);
  assert.equal(report(m.id, 'r_2', claim(30_000), go + 30_000), false, 'a phone that said it was done went on claiming');
});

test('a claim cannot say more time has passed than the clock allows', () => {
  const m = room(2);
  startMatch(m.id, 'r_1', T0, SEED);
  const go = T0 + COUNTDOWN_MS;
  report(m.id, 'r_2', { counts: { bronze: 999, silver: 999, gold: 999, cup: 999 }, hits: 0, ms: 59_000 }, go + 3000);
  const p = m.players[1]!;
  assert.ok(p.ms <= 3000 + 2000, `claimed ${p.ms} ms three seconds in`);
  assert.deepEqual(p.counts, arrived(sched, p.ms).counts);
});

test('three hits or a final word end a phone\'s round — and nothing else does, there is no clock; the room closes when all are done', () => {
  const m = room(3);
  startMatch(m.id, 'r_1', T0, SEED);
  const go = T0 + COUNTDOWN_MS;
  const hazards = arrived(sched, 40_000).hazards;
  assert.ok(hazards >= LIVES);
  report(m.id, 'r_2', { counts: {}, hits: 3, ms: 40_000 }, go + 40_000);
  assert.equal(m.players[1]!.finished, true, 'out of lives');
  assert.equal(allFinished(m), false);
  // Two minutes in, a minute longer than a round used to be, and still playing: still heard, still not done.
  report(m.id, 'r_1', { counts: { bronze: 9999 }, hits: 1, ms: 120_000 }, go + 120_000);
  assert.equal(m.players[0]!.finished, false, 'a round used to end at a minute');
  assert.equal(m.players[0]!.ms, 120_000);
  assert.deepEqual(m.players[0]!.counts, { bronze: arrived(new Rain(SEED), 120_000).counts.bronze, silver: 0, gold: 0, cup: 0 }, 'claimed bronze, got what had reached him by then');
  report(m.id, 'r_1', { counts: {}, hits: 1, ms: 130_000 }, go + 130_000, true);
  assert.equal(m.players[0]!.finished, true, 'a final word');
  disconnectSocket('r_s3');
  assert.equal(allFinished(m), true, 'a player who dropped holds the round up');
  assert.equal(closesAt(m), go + MAX_ROUND_MS + GRACE_MS, 'the fence that stands behind it all');
});

test('a phone that goes quiet is counted out after a while — but not one that is still being heard from', () => {
  const m = room(3);
  startMatch(m.id, 'r_1', T0, SEED);
  const go = T0 + COUNTDOWN_MS;
  report(m.id, 'r_1', { counts: {}, hits: 0, ms: 30_000 }, go + 30_000);
  report(m.id, 'r_2', { counts: {}, hits: 0, ms: 5_000 }, go + 5_000);
  assert.equal(sweepStale(m.id, go + 10_000), false, 'nobody had been quiet for long');
  // 25 s on: r_1 spoke a moment ago, r_2 not for 20 s, r_3 never since the start
  const now = go + 30_000 + 1000;
  assert.equal(sweepStale(m.id, now), true);
  assert.deepEqual(m.players.map(p => p.finished), [false, true, true]);
  assert.equal(m.players[1]!.ms, 5_000, 'what they claimed is what they keep');
  assert.equal(allFinished(m), false, 'one is still playing');
  assert.equal(sweepStale(m.id, now), false, 'counted out twice');
  assert.equal(sweepStale(m.id, go + 30_000 + STALE_MS + 1), true);
  assert.equal(allFinished(m), true);
  assert.equal(sweepStale('no-such-room', now), false);
});

test('the board: in order of points, then fewer hits, then longer on their feet', () => {
  const m = room(4);
  startMatch(m.id, 'r_1', T0, SEED);
  const go = T0 + COUNTDOWN_MS;
  const ms = 30_000;
  const reach = arrived(sched, ms).counts;
  const some = { bronze: Math.min(5, reach.bronze), silver: 0, gold: 0, cup: 0 };
  report(m.id, 'r_1', { counts: some, hits: 2, ms }, go + ms, true);          // equal points, more hits
  report(m.id, 'r_2', { counts: some, hits: 1, ms }, go + ms, true);          // equal points, fewer hits: ahead
  report(m.id, 'r_3', { counts: { ...some, gold: 1 }, hits: 3, ms }, go + ms, true);   // more points: first
  report(m.id, 'r_4', { counts: some, hits: 1, ms: ms - 5000 }, go + ms, true);        // same, but out sooner: behind r_2
  assert.deepEqual(live(m).map(l => l.userId), ['r_1', 'r_2', 'r_3', 'r_4']);
  const done = finalize(m.id)!;
  assert.deepEqual(done.match.results!.map(r => r.userId), ['r_3', 'r_2', 'r_4', 'r_1']);
  assert.deepEqual(done.match.results!.map(r => r.rank), [1, 2, 3, 4]);
  assert.equal(done.match.status, 'results');
  assert.equal(finalize(m.id), null, 'closed twice');
});

test('the winner of a room gets a cup — but only for beating somebody, and only with something on the board', () => {
  const win = (n: number, points: number) => {
    _reset();
    const m = room(n);
    startMatch(m.id, 'r_1', T0, SEED);
    const ms = 30_000;
    const bronze = Math.min(points, arrived(sched, ms).counts.bronze);
    report(m.id, 'r_1', { counts: { bronze, silver: 0, gold: 0, cup: 0 }, hits: 0, ms }, T0 + COUNTDOWN_MS + ms, true);
    return finalize(m.id)!;
  };
  const two = win(2, 5);
  assert.equal(two.match.results![0]!.won, true);
  assert.equal(two.match.results![0]!.cupsGained, 1);
  assert.equal(two.awards.find(a => a.userId === 'r_1')?.cups, 1);
  assert.equal(two.awards.find(a => a.userId === 'r_1')?.won, true);
  assert.equal(win(1, 5).match.results![0]!.won, false, 'a cup for beating nobody');
  const nothing = win(2, 0);
  assert.equal(nothing.match.results!.some(r => r.won), false, 'a cup with nothing on the board');
});

test('the cups a player caught count as cups too, and only players with a profile have anything written down', () => {
  const m = createMatch('u1', 's1', 'Saved', { saved: true }, T0);
  joinMatch(m.code, 'g1', 'sg', 'Guest', { saved: false });
  startMatch(m.id, 'u1', T0, SEED);
  const ms = 50_000;
  const reach = arrived(sched, ms).counts;
  report(m.id, 'u1', { counts: { bronze: 2, silver: 1, gold: 1, cup: Math.min(2, reach.cup) }, hits: 1, ms }, T0 + COUNTDOWN_MS + ms, true);
  report(m.id, 'g1', { counts: { bronze: 1, silver: 0, gold: 0, cup: 0 }, hits: 0, ms }, T0 + COUNTDOWN_MS + ms, true);
  const { awards, match } = finalize(m.id)!;
  assert.deepEqual(awards.map(a => a.userId), ['u1'], 'a guest\'s medals were written down');
  const a = awards[0]!;
  assert.equal(a.bronze, 2); assert.equal(a.silver, 1); assert.equal(a.gold, 1);
  assert.equal(a.cups, Math.min(2, reach.cup) + (match.results![0]!.won ? 1 : 0));
  assert.equal(a.points, match.results!.find(r => r.userId === 'u1')!.points);
});

test('a rematch opens the room again for whoever is still there', () => {
  const m = room(3);
  startMatch(m.id, 'r_1', T0, SEED);
  finalize(m.id);
  disconnectSocket('r_s3');
  assert.equal(rematch(m.id, 'r_2'), null, 'only the host');
  const again = rematch(m.id, 'r_1')!;
  assert.equal(again.status, 'lobby');
  assert.deepEqual(again.players.map(p => p.userId), ['r_1', 'r_2'], 'somebody who left came back to the lobby');
  assert.equal(publicView(again).seed, null);
  assert.deepEqual(again.players[0]!.counts, { bronze: 0, silver: 0, gold: 0, cup: 0 });
  assert.equal(listMatches().length, 1);
  assert.ok(startMatch(m.id, 'r_1', T0 + 99_000, SEED + 1));
  assert.equal(getMatch(m.id)!.round, 2);
});

test('a dropped connection: gone from a lobby, kept in a round, and back on a new socket', () => {
  const m = room(3);
  disconnectSocket('r_s3');
  assert.equal(m.players.length, 2, 'a ghost was left in the lobby');
  startMatch(m.id, 'r_1', T0, SEED);
  assert.equal(disconnectSocket('r_s2'), m.id);
  assert.equal(m.players.find(p => p.userId === 'r_2')?.connected, false);
  const back = resumeForUser('r_2', 'fresh');
  assert.equal(back, m);
  assert.equal(m.players.find(p => p.userId === 'r_2')?.connected, true);
  assert.equal(m.players.find(p => p.userId === 'r_2')?.socketId, 'fresh');
  assert.equal(resumeForUser('nobody', 'x'), null);
});

test('a run on one\'s own: the seed comes from here, once, for the one who asked', () => {
  const run = soloStart('u1', T0, 777);
  assert.equal(run.seed, 777);
  assert.equal('durationMs' in run, false, 'a run has no length');
  const ahead = makeSchedule(777);
  const ms = 25_000;
  const reach = arrived(ahead, ms);
  const claim = { counts: { bronze: 999, silver: 999, gold: 999, cup: 999 }, hits: 99, ms };
  assert.equal(soloFinish('somebody_else', run.runId, claim, T0 + ms), null, 'somebody else finished it');
  const done = soloFinish('u1', run.runId, claim, T0 + ms)!;
  assert.deepEqual(done.claim.counts, reach.counts);
  assert.equal(done.claim.hits, Math.min(LIVES, reach.hazards));
  assert.equal(done.award?.points, pointsOf(reach.counts));
  assert.equal(done.award?.won, false);
  assert.equal(soloFinish('u1', run.runId, claim, T0 + ms), null, 'the same run was paid out twice');
});

test('a run cannot claim more than the time it was given', () => {
  const run = soloStart('u1', T0, 31337);
  const done = soloFinish('u1', run.runId, { counts: { bronze: 999, silver: 999, gold: 999, cup: 999 }, hits: 0, ms: 59_000 }, T0 + 4000)!;
  assert.ok(done.claim.ms <= 6000, `claimed ${done.claim.ms} ms four seconds in`);
  assert.equal(soloFinish('u1', 'ys_made_up', {}, T0), null);
});

test('a good run can go on as long as it likes: ten minutes in, the rain is still there to be claimed against', () => {
  const run = soloStart('u1', T0, 2468);
  const ten = 10 * 60_000;
  const reach = arrived(new Rain(2468), ten);
  assert.ok(reach.counts.bronze > 300, `only ${reach.counts.bronze} bronze in ten minutes`);
  const done = soloFinish('u1', run.runId, { counts: { bronze: 99999, silver: 99999, gold: 99999, cup: 99999 }, hits: 3, ms: ten }, T0 + ten)!;
  assert.equal(done.claim.ms, ten);
  assert.deepEqual(done.claim.counts, reach.counts);
  assert.equal(done.claim.hits, LIVES);
  assert.ok(done.award && done.award.points === pointsOf(reach.counts));
});

test('open runs are limited, and old ones expire — after hours, not minutes: a run may be a long one', () => {
  const ids = [1, 2, 3, 4].map(i => soloStart('u1', T0 + i, i).runId);
  assert.equal(soloFinish('u1', ids[0]!, {}, T0 + 10), null, 'the oldest of four open runs is still there');
  assert.ok(soloFinish('u1', ids[3]!, {}, T0 + 10));
  const old = soloStart('u2', T0, 9).runId;
  soloStart('u3', T0 + 30 * 60_000, 10);
  assert.ok(soloFinish('u2', old, { counts: {}, hits: 0, ms: 10_000 }, T0 + 30 * 60_000), 'a run of half an hour was dropped');
  const older = soloStart('u4', T0, 11).runId;
  soloStart('u5', T0 + 4 * 60 * 60_000, 12);
  assert.equal(soloFinish('u4', older, {}, T0 + 4 * 60 * 60_000), null, 'a run from four hours ago');
});

test('a hand has to be played: a round that is over in a blink counts for nothing, solo or in a room', () => {
  const run = soloStart('u1', T0, 4242);
  const quick = soloFinish('u1', run.runId, { counts: { bronze: 5 }, hits: 0, ms: 1000 }, T0 + 5000)!;
  assert.equal(quick.award, null, 'a one-second run was written down');
  assert.deepEqual(quick.claim.counts, { bronze: 0, silver: 0, gold: 0, cup: 0 });
  const real = soloStart('u1', T0, 4243);
  assert.ok(soloFinish('u1', real.runId, { counts: {}, hits: 0, ms: MIN_HAND_MS }, T0 + MIN_HAND_MS + 100)!.award, 'a round of exactly that long was turned down');

  const m = room(2);
  startMatch(m.id, 'r_1', T0, SEED);
  const go = T0 + COUNTDOWN_MS;
  report(m.id, 'r_1', { counts: {}, hits: 0, ms: MIN_HAND_MS }, go + MIN_HAND_MS, true);
  report(m.id, 'r_2', { counts: {}, hits: 0, ms: MIN_HAND_MS - 1 }, go + MIN_HAND_MS, true);
  const { awards, match } = finalize(m.id)!;
  assert.deepEqual(awards.map(a => a.userId), ['r_1'], 'somebody who left a blink in was counted');
  assert.deepEqual(match.results!.map(r => r.counted).sort(), [false, true]);
});
