/**
 * ტყუილების ოსტატი — the table: who watches it, who may be removed from it, who holds it, and what happens to
 * a round when somebody walks out.
 *
 * What can go wrong is quiet. A watcher who is counted as a player holds every round up until the clock runs
 * out; one who is sent the truth (or somebody's bluff before the options are dealt) spoils the round for
 * whoever they are sitting next to; and a player who walks out mid-round either ended the game for everybody
 * (it used to) or — worse — leaves a phase waiting for a bluff that will never come.
 *
 *   npx tsx --test src/services/liesTable.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveSpectator, leaveMatch, startMatch, submitBluff, submitGuess,
  nextRound, rematch, forcePhaseEnd, resumeForUser, disconnectSocket, getSafeState, getMatch, listMatches,
  listWatchable, kickFromTable, transferHost, nudge, tableOf, liesVoiceRights, liesVoiceRoom, clearRejected,
  TRUTH_POINTS, type LiesMatch,
} from './liesService.js';
import { MAX_SPECTATORS, NUDGE_COOLDOWN_MS } from './tableKit.js';

/** A table of `n` players (host first), nobody watching yet. */
function table(tag: string, n = 3, who: { staffHost?: boolean } = {}): LiesMatch {
  const m = createMatch(`${tag}_p0`, `${tag}_s0`, 'P0', { rounds: 3 }, { avatar: '🦊', staff: who.staffHost });
  for (let i = 1; i < n; i++) assert.ok(joinMatch(m.id, `${tag}_p${i}`, `${tag}_s${i}`, `P${i}`, { avatar: '🐸', avatarUrl: `https://x/${i}.png`, frame: 'gold' }));
  return m;
}
const pid = (tag: string, i: number) => `${tag}_p${i}`;
function watch(m: LiesMatch, tag: string, n = 1, staff = false) {
  const r = spectateMatch(m.id, `${tag}_eye${n}`, `${tag}_seye${n}`, `Eye${n}`, { staff });
  assert.ok(r, 'the watcher was not let in');
  return `${tag}_eye${n}`;
}
const bluffOf = (tag: string, i: number) => `ტყუილი-${tag}-${i}`;
const truthOf = (m: LiesMatch) => m.question!.answer;
const optionWith = (m: LiesMatch, text: string) => m.options!.find(o => o.text === text)!.id;
const truthOption = (m: LiesMatch) => m.options!.find(o => o.isTruth)!.id;

/** What a viewer's phone is actually sent, as text. */
const wire = (m: LiesMatch, viewer: string): string => JSON.stringify(getSafeState(m, viewer));

test('a watcher sees the table but is not at it', () => {
  const m = table('lt1');
  const eye = watch(m, 'lt1');
  assert.equal(m.players.length, 3, 'the watcher was counted as a player');
  const s = getSafeState(m, eye);
  assert.equal(s.amSpectator, true);
  assert.equal(s.canModerate, false);
  assert.equal(s.myBluff, null);
  assert.equal(s.myGuess, null);
  const host = getSafeState(m, pid('lt1', 0));
  assert.equal(host.amSpectator, false);
  assert.equal(host.canModerate, true);
  assert.deepEqual(host.spectators, [{ userId: eye, nickname: 'Eye1', avatar: '', avatarUrl: null, frame: null }]);
  assert.deepEqual(s.spectators, host.spectators);
  // Everybody's look travels with them; nobody's socket does.
  assert.deepEqual(host.players.map(p => p.avatar), ['🦊', '🐸', '🐸']);
  assert.equal(host.players[1]!.frame, 'gold');
  assert.ok(!wire(m, eye).includes('socketId'), 'a socket id was sent');
  assert.ok(!wire(m, eye).includes('staff'), 'who is staff was sent');
  // A watcher who sits down to play is a player then, not both.
  assert.ok(joinMatch(m.id, eye, 'lt1_sx', 'Eye1'));
  assert.equal(m.spectators.length, 0);
  assert.equal(getSafeState(m, eye).amSpectator, false);
});

test('a watcher has no say in the game', () => {
  const m = table('lt2');
  const eye = watch(m, 'lt2');
  assert.equal(startMatch(m.id, eye), null, 'a watcher started the game');
  assert.ok(startMatch(m.id, pid('lt2', 0)));
  assert.equal(submitBluff(m.id, eye, 'whatever'), null, 'a watcher wrote a bluff');
  for (let i = 0; i < 3; i++) assert.equal(submitBluff(m.id, pid('lt2', i), bluffOf('lt2', i))?.result, 'ok');
  assert.equal(m.status, 'guessing', 'the watcher was waited for');
  assert.equal(submitGuess(m.id, eye, truthOption(m)), null, 'a watcher guessed');
  for (let i = 0; i < 3; i++) assert.ok(submitGuess(m.id, pid('lt2', i), truthOption(m)));
  assert.equal(m.status, 'reveal');
  assert.equal(nextRound(m.id, eye), null, 'a watcher moved the game on');
  // Nobody is woken by a watcher, and a watcher is not woken.
  assert.equal(nudge(m.id, eye, pid('lt2', 1)), null);
  assert.equal(nudge(m.id, pid('lt2', 1), eye), null);
  assert.equal(transferHost(m.id, pid('lt2', 0), eye), null, 'the table was handed to a watcher');
});

test('a watcher is never sent the truth, nor anybody\'s bluff before the options are dealt', () => {
  const tag = 'lt3';
  const m = table(tag, 3);
  const eye = watch(m, tag);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  const truth = truthOf(m);

  // Writing: two have written, one has not.
  submitBluff(m.id, pid(tag, 0), bluffOf(tag, 0));
  submitBluff(m.id, pid(tag, 1), bluffOf(tag, 1));
  // The third tries the truth, and is told to think again.
  const alt = m.question!.alt?.[0] ?? truth;
  assert.equal(submitBluff(m.id, pid(tag, 2), alt)?.result, 'rejected_truth');
  const writing = getSafeState(m, eye);
  assert.equal(writing.status, 'writing');
  assert.ok(writing.prompt && writing.category && writing.endsAt > 0, 'the watcher was not shown the prompt and the clock');
  assert.deepEqual(writing.players.map(p => p.done), [true, true, false], 'the watcher cannot see who is done');
  assert.equal(writing.bluffRejected, false, 'somebody else\'s rejection was shown to the watcher');
  const w = wire(m, eye);
  assert.ok(!w.includes(truth), 'the truth was sent to a watcher while bluffs are written');
  assert.ok(!w.includes(bluffOf(tag, 0)) && !w.includes(bluffOf(tag, 1)), 'a bluff was sent to a watcher before the options');
  // ...nor to another player.
  const p2 = wire(m, pid(tag, 2));
  assert.ok(!p2.includes(truth) && !p2.includes(bluffOf(tag, 0)), 'a player was sent the truth or another\'s bluff');
  assert.equal(getSafeState(m, pid(tag, 2)).bluffRejected, true);
  clearRejected(pid(tag, 2));
  submitBluff(m.id, pid(tag, 2), bluffOf(tag, 2));

  // Guessing: the options, shuffled, with nothing to say which is which or whose.
  assert.equal(m.status, 'guessing');
  const guessing = getSafeState(m, eye);
  assert.equal(guessing.options?.length, 4);
  assert.ok(guessing.options!.every(o => o.mine === false));
  assert.deepEqual(Object.keys(guessing.options![0]!).sort(), ['id', 'mine', 'text']);
  assert.equal(guessing.reveal, null);
  const g = wire(m, eye);
  for (const secret of ['isTruth', 'authorIds', 'authorNames', 'pickedBy', '"truth"']) assert.ok(!g.includes(secret), `${secret} was sent to a watcher while guessing`);
  submitGuess(m.id, pid(tag, 0), optionWith(m, bluffOf(tag, 1)));
  assert.deepEqual(getSafeState(m, eye).players.map(p => p.done), [true, false, false]);
  assert.equal(getSafeState(m, eye).myGuess, null);
  assert.ok(!wire(m, eye).includes(`"myGuess":"${optionWith(m, bluffOf(tag, 1))}"`), 'a player\'s pick was sent to a watcher');

  // Reveal: now it is everybody's.
  submitGuess(m.id, pid(tag, 1), truthOption(m));
  submitGuess(m.id, pid(tag, 2), truthOption(m));
  const reveal = getSafeState(m, eye);
  assert.equal(reveal.status, 'reveal');
  assert.equal(reveal.reveal?.truth, truth);
  assert.equal(reveal.prompt, null);

  // The end: the scoreboard, the winners.
  while (m.status === 'reveal') {
    assert.ok(nextRound(m.id, pid(tag, 0)));
    if (m.status !== 'writing') break;
    forcePhaseEnd(m.id); // nobody wrote: guessing on the truth alone
    forcePhaseEnd(m.id);
  }
  const fin = getSafeState(m, eye);
  assert.equal(fin.status, 'finished');
  assert.ok(fin.winnerIds.length > 0);
  assert.ok(!fin.winnerIds.includes(eye));
});

test('the audience has a limit, and a finished table cannot be watched', () => {
  const m = table('lt4');
  for (let i = 0; i < MAX_SPECTATORS; i++) watch(m, 'lt4', i);
  assert.equal(spectateMatch(m.id, 'lt4_late', 'lt4_slate', 'Late'), null);
  assert.equal(spectateMatch(m.id, 'lt4_eye0', 'lt4_snew', 'Eye0')?.isNew, false, 'somebody already in was turned away');
  // A player asking to watch their own table is still a player.
  assert.equal(spectateMatch(m.id, pid('lt4', 1), 'lt4_s1b', 'P1')?.isNew, false);
  assert.equal(getSafeState(m, pid('lt4', 1)).amSpectator, false);

  const done = table('lt5');
  done.status = 'finished';
  assert.equal(spectateMatch(done.id, 'lt5_eye', 'lt5_seye', 'Eye'), null);
});

test('a watcher can walk out, drop out, and come back; it changes nothing for the players', () => {
  const m = table('lt6');
  const a = watch(m, 'lt6', 1), b = watch(m, 'lt6', 2);
  assert.equal(tableOf(a)?.id, m.id);
  assert.equal(resumeForUser(a, 'lt6_seye1b')?.id, m.id);
  assert.equal(m.spectators.find(s => s.userId === a)!.socketId, 'lt6_seye1b');
  assert.equal(disconnectSocket('lt6_seye1b'), m.id);
  assert.equal(m.spectators.some(s => s.userId === a), false, 'a dropped watcher was kept');
  assert.equal(resumeForUser(a, 'lt6_seye1c'), null, 'a dropped watcher was held a place');
  assert.ok(leaveSpectator(m.id, b));
  assert.equal(m.spectators.length, 0);
  assert.equal(m.players.length, 3);
  assert.equal(m.status, 'waiting');
});

test('the lists: the open one has lobbies and running games, the watch one has games in play too', () => {
  const m = table('lt7');
  watch(m, 'lt7', 1);
  assert.ok(listMatches().some(x => x.id === m.id));
  assert.equal(listWatchable().find(x => x.id === m.id)?.spectatorCount, 1);
  assert.ok(startMatch(m.id, pid('lt7', 0)));
  assert.equal(listMatches().find(x => x.id === m.id)?.status, 'writing', 'a running table is offered too (waiting for the next game)');
  const live = listWatchable().find(x => x.id === m.id);
  assert.equal(live?.status, 'writing');
  assert.equal(live?.hostName, 'P0');
  assert.equal(live?.playerCount, 3, 'a watcher was counted as a player');
});

test('removing: the host may, staff at the table may, nobody else; the removed do not get back in', () => {
  const m = table('lt8', 4);
  const eye = watch(m, 'lt8', 1);
  const mod = watch(m, 'lt8', 2, true);
  assert.equal(kickFromTable(m.id, pid('lt8', 1), pid('lt8', 2)), null, 'a player removed another');
  assert.equal(kickFromTable(m.id, eye, pid('lt8', 2)), null, 'a watcher removed a player');
  assert.equal(kickFromTable(m.id, pid('lt8', 0), pid('lt8', 0)), null, 'the host removed themselves');
  assert.equal(getSafeState(m, mod).canModerate, true);

  const r = kickFromTable(m.id, pid('lt8', 0), pid('lt8', 3));
  assert.equal(r?.target.userId, pid('lt8', 3));
  assert.equal(m.players.length, 3);
  assert.equal(joinMatch(m.id, pid('lt8', 3), 'lt8_s3b', 'P3'), null, 'a removed player sat down again');
  assert.equal(spectateMatch(m.id, pid('lt8', 3), 'lt8_s3b', 'P3'), null, 'a removed player sat down to watch');

  // Staff may remove the host; the table passes on.
  assert.ok(kickFromTable(m.id, mod, pid('lt8', 0)));
  assert.notEqual(m.hostId, pid('lt8', 0));
  assert.ok(m.players.some(p => p.userId === m.hostId));
  // ...and a watcher.
  assert.ok(kickFromTable(m.id, m.hostId, eye));
  assert.equal(m.spectators.some(s => s.userId === eye), false);
  assert.equal(tableOf(eye), null);
});

test('handing the table over, and waking somebody up', () => {
  const m = table('lt9');
  assert.equal(transferHost(m.id, pid('lt9', 1), pid('lt9', 2)), null, 'a guest handed the table over');
  assert.ok(transferHost(m.id, pid('lt9', 0), pid('lt9', 1)));
  assert.equal(m.hostId, pid('lt9', 1));

  const t0 = 1_000_000;
  const r = nudge(m.id, pid('lt9', 0), pid('lt9', 2), t0);
  assert.ok(r && r !== 'cooldown');
  assert.equal(r.from, 'P0');
  assert.equal(nudge(m.id, pid('lt9', 0), pid('lt9', 2), t0 + 1000), 'cooldown');
  assert.ok(nudge(m.id, pid('lt9', 1), pid('lt9', 2), t0 + 1000), 'the cooldown is per pair');
  assert.ok(nudge(m.id, pid('lt9', 0), pid('lt9', 2), t0 + NUDGE_COOLDOWN_MS + 1));
  assert.equal(nudge(m.id, pid('lt9', 0), pid('lt9', 0), t0), null, 'somebody woke themselves');
});

// ── Walking out ─────────────────────────────────────────────────────────────────

test('in the lobby the host walking out hands the table on; the last one out closes it', () => {
  const m = table('lt10');
  assert.ok(leaveMatch(m.id, pid('lt10', 0)));
  assert.equal(m.status, 'waiting', 'the host leaving closed the lobby');
  assert.equal(m.hostId, pid('lt10', 1));
  assert.equal(m.departed.length, 0, 'a lobby keeps a scoreboard of who left');

  const solo = createMatch('lt11_p0', 'lt11_s0', 'P0', {});
  const eye = watch(solo, 'lt11');
  const left = leaveMatch(solo.id, 'lt11_p0');
  assert.ok(left, 'the table vanished under its watcher');
  assert.equal(getSafeState(left!, eye).dissolved, true, 'the watcher was not told');
  assert.equal(getSafeState(left!, eye).status, 'finished');
  assert.equal(leaveSpectator(solo.id, eye), null);
  assert.equal(getMatch(solo.id), null, 'an empty table was kept');

  const empty = createMatch('lt12_p0', 'lt12_s0', 'P0', {});
  assert.equal(leaveMatch(empty.id, 'lt12_p0'), null);
  assert.equal(getMatch(empty.id), null);
});

test('the host walks out while bluffs are written: the game goes on, and their bluff stays in it', () => {
  const tag = 'lt13';
  const m = table(tag, 4);
  const eye = watch(m, tag);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  submitBluff(m.id, pid(tag, 0), bluffOf(tag, 0));
  submitBluff(m.id, pid(tag, 1), bluffOf(tag, 1));
  m.players[0]!.score = 9999; // whatever they had, they cannot win with it now

  assert.ok(leaveMatch(m.id, pid(tag, 0)));
  assert.equal(m.status, 'writing', 'the game ended when the host left');
  assert.equal(m.hostId, pid(tag, 1));
  assert.equal(tableOf(pid(tag, 0)), null);
  const seen = getSafeState(m, eye);
  assert.deepEqual(seen.departed.map(d => [d.userId, d.score]), [[pid(tag, 0), 9999]]);
  assert.ok(!wire(m, eye).includes(bluffOf(tag, 0)), 'the leaver\'s bluff was shown before the options');

  submitBluff(m.id, pid(tag, 2), bluffOf(tag, 2));
  submitBluff(m.id, pid(tag, 3), bluffOf(tag, 3));
  assert.equal(m.status, 'guessing', 'the round waited for the one who left');
  assert.ok(m.options!.some(o => o.text === bluffOf(tag, 0)), 'the leaver\'s bluff was dropped from the round');

  // Somebody falls for it: fooled, but nobody is paid for it.
  submitGuess(m.id, pid(tag, 1), optionWith(m, bluffOf(tag, 0)));
  submitGuess(m.id, pid(tag, 2), truthOption(m));
  submitGuess(m.id, pid(tag, 3), truthOption(m));
  assert.equal(m.status, 'reveal');
  const entry = m.reveal!.entries.find(e => e.text === bluffOf(tag, 0))!;
  assert.deepEqual(entry.authorNames, ['P0'], 'the leaver\'s name is gone from their own bluff');
  assert.deepEqual(entry.pickedBy.map(p => p.userId), [pid(tag, 1)]);
  assert.equal(m.departed[0]!.score, 9999, 'a departed player was paid');
  assert.equal(m.players.find(p => p.userId === pid(tag, 1))!.score, 0);
  assert.equal(m.players.find(p => p.userId === pid(tag, 2))!.score, TRUTH_POINTS);

  // The new host takes it to the end; the one who left is on the board, and not a winner.
  while (m.status === 'reveal') {
    assert.ok(nextRound(m.id, pid(tag, 1)));
    if (m.status !== 'writing') break;
    forcePhaseEnd(m.id); forcePhaseEnd(m.id);
  }
  assert.equal(m.status, 'finished');
  assert.equal(m.dissolved, false);
  assert.ok(!m.winnerIds.includes(pid(tag, 0)), 'somebody who walked out won');
  assert.deepEqual(getSafeState(m, eye).departed.map(d => d.userId), [pid(tag, 0)]);
});

test('the last one the round was waiting for walks out: the round moves on at once', () => {
  const tag = 'lt14';
  const m = table(tag, 4);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  for (let i = 0; i < 3; i++) submitBluff(m.id, pid(tag, i), bluffOf(tag, i));
  assert.equal(m.status, 'writing');
  assert.ok(leaveMatch(m.id, pid(tag, 3)));
  assert.equal(m.status, 'guessing', 'writing waited for somebody who had left');
  assert.equal(m.options!.length, 4);

  for (let i = 0; i < 2; i++) submitGuess(m.id, pid(tag, i), truthOption(m));
  assert.ok(kickFromTable(m.id, pid(tag, 0), pid(tag, 2)));
  assert.equal(m.status, 'reveal', 'guessing waited for somebody who was removed');
});

test('a phone that drops mid-round is not waited for, and keeps its seat for when it comes back', () => {
  const tag = 'lt15';
  const m = table(tag, 3);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  submitBluff(m.id, pid(tag, 0), bluffOf(tag, 0));
  submitBluff(m.id, pid(tag, 1), bluffOf(tag, 1));
  assert.equal(disconnectSocket(`${tag}_s2`), m.id);
  assert.equal(m.status, 'guessing', 'a dropped phone held the round up');
  assert.equal(m.players.length, 3, 'a dropped phone lost its seat');
  assert.equal(resumeForUser(pid(tag, 2), `${tag}_s2b`)?.id, m.id);
  assert.equal(m.players[2]!.connected, true);
});

test('the host\'s phone drops during the reveal: anybody still there can move the table on', () => {
  const tag = 'lt16';
  const m = table(tag, 4);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  forcePhaseEnd(m.id); forcePhaseEnd(m.id);
  assert.equal(m.status, 'reveal');
  assert.equal(nextRound(m.id, pid(tag, 1)), null, 'a guest moved the game on over a host who is there');
  disconnectSocket(`${tag}_s0`);
  assert.ok(nextRound(m.id, pid(tag, 1)), 'the table was stuck waiting for a host who is not there');
  assert.equal(m.status, 'writing');
});

test('too few left to play: the game ends for the rest as dissolved, and the watchers are told', () => {
  const tag = 'lt17';
  const m = table(tag, 3);
  const eye = watch(m, tag);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  assert.ok(leaveMatch(m.id, pid(tag, 2)));
  assert.equal(m.status, 'writing', 'two players can still play a round');
  assert.ok(leaveMatch(m.id, pid(tag, 0)));
  const s = getSafeState(m, eye);
  assert.equal(s.status, 'finished');
  assert.equal(s.dissolved, true);
  assert.deepEqual(s.winnerIds, [], 'a dissolved game has a winner');
  assert.equal(s.options, null);
  assert.equal(s.reveal, null);
  assert.equal(s.hostId, pid(tag, 1), 'the table has no host');
  assert.equal(resumeForUser(pid(tag, 1), 'x'), null);
  assert.equal(resumeForUser(eye, 'y'), null);
});

test('a game over, then again: who left is forgotten, and the watchers stay watching', () => {
  const tag = 'lt18';
  const m = table(tag, 4);
  const eye = watch(m, tag);
  assert.ok(startMatch(m.id, pid(tag, 0)));
  leaveMatch(m.id, pid(tag, 3));
  m.status = 'reveal'; m.round = m.settings.rounds;
  assert.ok(nextRound(m.id, pid(tag, 0)));
  assert.equal(m.status, 'finished');
  // Leaving the results keeps a line on the board for the others.
  leaveMatch(m.id, pid(tag, 2));
  assert.deepEqual(m.departed.map(d => d.userId).sort(), [pid(tag, 2), pid(tag, 3)].sort());
  assert.ok(rematch(m.id, pid(tag, 0)));
  assert.equal(m.status, 'waiting');
  assert.deepEqual(m.departed, []);
  assert.equal(m.players.length, 2);
  assert.equal(getSafeState(m, eye).amSpectator, true);
});

test('the voice room: players speak, watchers and strangers listen, other rooms are not ours', () => {
  const m = table('lt19');
  const eye = watch(m, 'lt19');
  const room = liesVoiceRoom(m.id);
  assert.equal(room, `lies_${m.id}`);
  assert.deepEqual(liesVoiceRights(room, pid('lt19', 1)), { canPublish: true });
  assert.deepEqual(liesVoiceRights(room, eye), { canPublish: false });
  assert.deepEqual(liesVoiceRights(room, 'stranger'), { canPublish: false });
  assert.deepEqual(liesVoiceRights('lies_nosuch', pid('lt19', 1)), { canPublish: false });
  assert.equal(liesVoiceRights(`alias_${m.id}`, pid('lt19', 1)), null);
  // Somebody who walked out no longer speaks.
  leaveMatch(m.id, pid('lt19', 2));
  assert.deepEqual(liesVoiceRights(room, pid('lt19', 2)), { canPublish: false });
});
