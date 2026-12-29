/**
 * ჯაშუში — the table: who is watching it, who may remove whom, who holds it, and what happens when somebody
 * walks out.
 *
 * What can go wrong here is quiet. A watcher handed the location (or told who the spy is) spoils the round for
 * everybody without anybody noticing; one counted as a player lets three people start a game of two; a round
 * whose spy walked out, or a vote waiting on a ballot that will never come, sits there for ever.
 *
 *   npx tsx --test src/services/spyfallTable.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveSpectator, leaveMatch, startMatch, beginVoting, castVote, spyGuess,
  startAccusation, respondAccusation, nextRound, rematch, kickFromTable, transferHost, nudge, resumeForUser,
  disconnectSocket, getSafeState, getMatch, listMatches, listWatchable, tableOf, spyfallVoiceRights, spyfallVoiceRoom,
  type SpyfallMatch,
} from './spyfallService.js';
import { SPYFALL_LOCATIONS } from './spyfallLocations.js';
import { NUDGE_COOLDOWN_MS } from './tableKit.js';

/** A lobby with `n` players: `<tag>_p0` (the host) … `<tag>_p<n-1>`. */
function lobby(tag: string, n = 4, opts: { rounds?: number } = {}): SpyfallMatch {
  const m = createMatch(`${tag}_p0`, `${tag}_s0`, 'P0', { rounds: opts.rounds ?? 3 });
  for (let i = 1; i < n; i++) assert.ok(joinMatch(m.id, `${tag}_p${i}`, `${tag}_s${i}`, `P${i}`));
  return m;
}
function watch(m: SpyfallMatch, tag: string, n = 1, staff = false) {
  const r = spectateMatch(m.id, `${tag}_eye${n}`, `${tag}_seye${n}`, `Eye${n}`, { staff });
  assert.ok(r, 'the watcher was not let in');
  return `${tag}_eye${n}`;
}
/** A table of `n` in its first round, and a watcher. */
function playing(tag: string, n = 4, rounds = 3) {
  const m = lobby(tag, n, { rounds });
  const eye = watch(m, tag);
  assert.ok(startMatch(m.id, m.hostId));
  const spy = m.players.find(p => p.isSpy)!.userId;
  const towns = m.players.filter(p => !p.isSpy).map(p => p.userId);
  return { m, eye, spy, towns };
}

/**
 * Every secret this round has: the location (its name and emoji) and each player's role. A watcher's state, with
 * the public list of every location taken out of it, must contain none of them — and must not say who the spy is.
 */
function assertNoSecrets(m: SpyfallMatch, viewer: string, phase: string) {
  const s = getSafeState(m, viewer);
  assert.equal(s.amSpy, false, `${phase}: a watcher was told they are the spy`);
  assert.equal(s.myLocation, null, `${phase}: a watcher was told the location`);
  assert.equal(s.myLocationEmoji, null, `${phase}: a watcher was shown the location's picture`);
  assert.equal(s.myRole, null, `${phase}: a watcher was dealt a role`);
  assert.equal(s.myVote, null);
  assert.equal(s.amSpectator, true, `${phase}: a watcher was not told they are watching`);
  if (m.status === 'play' || m.status === 'voting') assert.equal(s.reveal, null, `${phase}: the reveal went out before the round ended`);
  const { locations: _public, ...rest } = s;
  const wire = JSON.stringify(rest);
  const loc = SPYFALL_LOCATIONS[m.locationIdx ?? 0]!;
  if (m.status === 'play' || m.status === 'voting') {
    assert.ok(!wire.includes(loc.name), `${phase}: the location is in a watcher's state`);
    for (const p of m.players) if (p.role) assert.ok(!wire.includes(p.role), `${phase}: ${p.nickname}'s role is in a watcher's state`);
    assert.ok(!/isSpy|"role"|locationIdx|spyId/.test(wire), `${phase}: a secret field is in a watcher's state`);
  }
  return s;
}

// ── Watching ─────────────────────────────────────────────────────────────────

test('a watcher is not a player: not counted, cannot start, cannot fill the table', () => {
  const m = createMatch('w1_p0', 'w1_s0', 'P0', {});
  joinMatch(m.id, 'w1_p1', 'w1_s1', 'P1');
  const eye = watch(m, 'w1');
  assert.equal(m.players.length, 2);
  assert.equal(m.spectators.length, 1);
  assert.equal(startMatch(m.id, m.hostId), null, 'two players and a watcher started a round that needs three');
  assert.equal(listMatches().find(l => l.id === m.id)?.playerCount, 2, 'the open list counted the watcher');
  const w = listWatchable().find(l => l.id === m.id)!;
  assert.equal(w.spectatorCount, 1);
  assert.equal(w.status, 'waiting', 'the hub tells a lobby by status "waiting"');
  const s = getSafeState(m, eye);
  assert.equal(s.amSpectator, true);
  assert.equal(s.canModerate, false);
  assert.deepEqual(s.spectators.map(x => x.userId), [eye]);
  assert.equal(getSafeState(m, m.hostId).amSpectator, false);
  assert.equal(getSafeState(m, m.hostId).canModerate, true);
  assert.equal(tableOf(eye)?.id, m.id, 'the one-table rule does not see a watcher');
});

test('a watcher can sit down mid-round, but cannot take a seat in one', () => {
  const { m } = playing('w2');
  assert.ok(spectateMatch(m.id, 'w2_late', 'w2_slate', 'Late'));
  assert.equal(joinMatch(m.id, 'w2_late2', 'w2_slate2', 'Late2'), null);
  assert.equal(m.players.length, 4);
});

test('a watcher sitting down in the lobby to play stops watching', () => {
  const m = lobby('w3', 3);
  const eye = watch(m, 'w3');
  assert.ok(joinMatch(m.id, eye, 'w3_seye1b', 'Eye1'));
  assert.equal(m.spectators.length, 0);
  assert.equal(m.players.length, 4);
  assert.equal(getSafeState(m, eye).amSpectator, false);
});

test('a watcher cannot act: no vote, no accusation, no jury, no guess, no clock', () => {
  const { m, eye, spy, towns } = playing('w4');
  assert.equal(startAccusation(m.id, eye, spy), null, 'a watcher accused somebody');
  assert.equal(beginVoting(m.id, eye), null, 'a watcher ended the discussion');
  assert.equal(spyGuess(m.id, eye, SPYFALL_LOCATIONS[m.locationIdx!]!.name), null, 'a watcher guessed the location');
  // An accusation with every player answering: the watcher is not one of the jurors and is not waited for.
  assert.ok(startAccusation(m.id, towns[0]!, towns[1]!));
  assert.equal(respondAccusation(m.id, eye, true), null, 'a watcher sat on the jury');
  const jurors = m.players.map(p => p.userId).filter(id => id !== towns[0] && id !== towns[1]);
  assert.equal(getSafeState(m, eye).accusation?.jurorCount, jurors.length, 'the watcher was counted on the jury');
  for (const j of jurors) respondAccusation(m.id, j, false);
  assert.equal(m.accusation, null, 'the jury was left waiting for a watcher');
  assert.ok(beginVoting(m.id, null));
  assert.equal(castVote(m.id, eye, spy), null, 'a watcher voted');
  for (const p of m.players) castVote(m.id, p.userId, p.userId === spy ? towns[0]! : spy);
  assert.equal(m.status, 'reveal', 'the vote waited for a watcher');
  assert.equal(nextRound(m.id, eye), null, 'a watcher moved the game on');
});

test('a watcher is never sent a secret, in any phase', () => {
  const m = lobby('w5', 4, { rounds: 1 });
  const eye = watch(m, 'w5');
  assertNoSecrets(m, eye, 'lobby');
  assert.ok(startMatch(m.id, m.hostId));
  const spy = m.players.find(p => p.isSpy)!.userId;
  const towns = m.players.filter(p => !p.isSpy).map(p => p.userId);
  assertNoSecrets(m, eye, 'discussion');
  // The players themselves are dealt their cards, so the test is not just looking at an empty state.
  assert.equal(getSafeState(m, spy).amSpy, true);
  assert.equal(getSafeState(m, towns[0]!).myLocation, SPYFALL_LOCATIONS[m.locationIdx!]!.name);
  assert.ok(startAccusation(m.id, towns[0]!, towns[1]!));
  assertNoSecrets(m, eye, 'accusation');
  for (const p of m.players) if (p.userId !== towns[0] && p.userId !== towns[1]) respondAccusation(m.id, p.userId, false);
  assert.equal(m.accusation, null);
  assert.ok(beginVoting(m.id, null));
  assertNoSecrets(m, eye, 'voting');
  castVote(m.id, towns[0]!, spy);
  assertNoSecrets(m, eye, 'voting, part-cast');
  for (const p of m.players) castVote(m.id, p.userId, p.userId === spy ? towns[0]! : spy);
  assert.equal(m.status, 'reveal');
  // The round's own reveal: the watcher learns it with everybody, and exactly what a player is shown.
  const s = assertNoSecrets(m, eye, 'reveal');
  assert.deepEqual(s.reveal, getSafeState(m, towns[0]!).reveal);
  assert.ok(nextRound(m.id, m.hostId));
  assert.equal(m.status, 'finished');
  assertNoSecrets(m, eye, 'finished');
});

test('somebody who is at no table at all is sent no card either', () => {
  const { m } = playing('w6');
  const s = getSafeState(m, 'w6_stranger');
  assert.equal(s.amSpy, false);
  assert.equal(s.myLocation, null);
  assert.equal(s.myRole, null);
  assert.equal(s.amSpectator, false);
});

test('a watcher who drops is gone, and one who walks out leaves the game alone', () => {
  const { m, eye } = playing('w7');
  assert.equal(disconnectSocket('w7_seye1'), m.id);
  assert.equal(m.spectators.length, 0);
  assert.equal(resumeForUser(eye, 'w7_new'), null, 'a dropped watcher was held a place');
  const eye2 = watch(m, 'w7', 2);
  assert.equal(resumeForUser(eye2, 'w7_seye2b')?.id, m.id, 'a watcher still there was not re-attached');
  assert.equal(m.spectators[0]!.socketId, 'w7_seye2b');
  leaveSpectator(m.id, eye2);
  assert.equal(m.status, 'play');
  assert.equal(tableOf(eye2), null);
});

test('a finished table cannot be watched', () => {
  const { m, spy } = playing('w8', 4, 1);
  assert.ok(spyGuess(m.id, spy, 'nowhere'));
  assert.ok(nextRound(m.id, m.hostId));
  assert.equal(m.status, 'finished');
  assert.equal(spectateMatch(m.id, 'w8_late', 'w8_slate', 'Late'), null);
});

// ── Removing, handing over, waking up ────────────────────────────────────────

test('the host removes a watcher, who cannot come back — to watch or to play', () => {
  const m = lobby('k1', 3);
  const eye = watch(m, 'k1');
  assert.equal(kickFromTable(m.id, 'k1_p1', eye), null, 'a guest removed somebody');
  const r = kickFromTable(m.id, m.hostId, eye);
  assert.ok(r);
  assert.equal(r.target.userId, eye);
  assert.equal(m.spectators.length, 0);
  assert.ok(spectateMatch(m.id, eye, 'x', 'Eye1'), 'a removed player may come back');
  assert.ok(joinMatch(m.id, eye, 'x', 'Eye1'), 'a removed player may come back');
  assert.equal(kickFromTable(m.id, m.hostId, m.hostId), null, 'the host removed themselves');
});

test('staff watching may remove; the removed player is out and the round goes on', () => {
  const { m, towns } = playing('k2', 5);
  const mod = watch(m, 'k2', 2, true);
  assert.equal(getSafeState(m, mod).canModerate, true);
  const victim = towns.find(t => t !== m.hostId)!;
  const r = kickFromTable(m.id, mod, victim);
  assert.ok(r);
  assert.equal(m.players.length, 4);
  assert.equal(m.status, 'play', 'removing one of five ended the round');
  assert.equal(joinMatch(m.id, victim, 'x', 'Back'), null);
});

test('the host hands the table to a player — not to a watcher, and only the host can', () => {
  const m = lobby('h1', 3);
  const eye = watch(m, 'h1');
  assert.equal(transferHost(m.id, 'h1_p1', 'h1_p2'), null);
  assert.equal(transferHost(m.id, m.hostId, eye), null);
  assert.ok(transferHost(m.id, 'h1_p0', 'h1_p2'));
  assert.equal(m.hostId, 'h1_p2');
  assert.equal(listMatches().find(l => l.id === m.id)?.hostName, 'P2');
});

test('waking somebody up: players only, and not twice in a row', () => {
  const m = lobby('n1', 3);
  const eye = watch(m, 'n1');
  const t0 = 1_000_000;
  const r = nudge(m.id, 'n1_p0', 'n1_p1', t0);
  assert.ok(r && r !== 'cooldown');
  assert.equal(r.from, 'P0');
  assert.equal(nudge(m.id, 'n1_p0', 'n1_p1', t0 + 1000), 'cooldown');
  assert.ok(nudge(m.id, 'n1_p2', 'n1_p1', t0 + 1000), 'the cooldown is per pair');
  assert.ok(nudge(m.id, 'n1_p0', 'n1_p1', t0 + NUDGE_COOLDOWN_MS + 1) !== 'cooldown');
  assert.equal(nudge(m.id, eye, 'n1_p1', t0), null, 'a watcher woke a player');
  assert.equal(nudge(m.id, 'n1_p1', eye, t0), null, 'a watcher was woken');
  assert.equal(nudge(m.id, 'n1_p1', 'n1_p1', t0), null);
});

// ── Walking out ──────────────────────────────────────────────────────────────

test('the host walking out of the lobby passes the table on; it stays open', () => {
  const m = lobby('l1', 3);
  leaveMatch(m.id, m.hostId);
  assert.ok(getMatch(m.id));
  assert.equal(m.status, 'waiting');
  assert.equal(m.hostId, 'l1_p1');
  assert.equal(m.dissolved, false);
  assert.ok(listMatches().some(l => l.id === m.id));
});

test('a player who is not the spy walks out mid-round: the round goes on', () => {
  const { m, eye, towns } = playing('l2', 4);
  const leaver = towns.find(t => t !== m.hostId)!;
  leaveMatch(m.id, leaver);
  assert.equal(m.status, 'play');
  assert.equal(m.players.length, 3);
  assert.equal(m.dissolved, false);
  assert.equal(tableOf(leaver), null);
  assertNoSecrets(m, eye, 'after a leave');
});

test('the host walks out mid-round: the table passes on and the round goes on', () => {
  const m = lobby('l3', 5);
  assert.ok(startMatch(m.id, m.hostId));
  const host = m.hostId;
  const spy = m.players.find(p => p.isSpy)!.userId;
  if (host === spy) { assert.ok(transferHost(m.id, host, m.players.find(p => !p.isSpy && p.userId !== host)!.userId)); }
  const h = m.hostId;
  leaveMatch(m.id, h);
  assert.notEqual(m.hostId, h);
  assert.ok(m.players.some(p => p.userId === m.hostId && p.connected));
  assert.equal(m.status, 'play');
});

test('the spy walks out mid-round: the round ends, the spy is named, the rest score', () => {
  const { m, eye, spy, towns } = playing('l4', 4);
  leaveMatch(m.id, spy);
  assert.equal(m.status, 'reveal');
  assert.equal(m.reveal?.outcome, 'spy_left');
  assert.equal(m.reveal?.spyId, spy);
  assert.equal(m.reveal?.location, SPYFALL_LOCATIONS[m.locationIdx!]!.name);
  for (const t of towns) assert.equal(m.players.find(p => p.userId === t)!.score, 1);
  assert.ok(!m.players.some(p => p.userId === spy));
  assert.deepEqual(getSafeState(m, eye).reveal, getSafeState(m, towns[0]!).reveal);
  // The game goes on: the host starts the next round, with a new spy among those still here.
  assert.ok(nextRound(m.id, m.hostId));
  assert.equal(m.status, 'play');
  assert.equal(m.players.filter(p => p.isSpy).length, 1);
});

test('the spy walks out in the vote, or during an accusation: the round ends too', () => {
  const a = playing('l5a', 4);
  assert.ok(beginVoting(a.m.id, null));
  castVote(a.m.id, a.towns[0]!, a.spy);
  leaveMatch(a.m.id, a.spy);
  assert.equal(a.m.status, 'reveal');
  assert.equal(a.m.reveal?.outcome, 'spy_left');

  const b = playing('l5b', 4);
  assert.ok(startAccusation(b.m.id, b.towns[0]!, b.spy));
  leaveMatch(b.m.id, b.spy);
  assert.equal(b.m.status, 'reveal');
  assert.equal(b.m.accusation, null);
  assert.equal(b.m.pausedMsLeft, null);
});

test('mid-round, fewer than three left: the game ends for everybody as dissolved — watchers are told', () => {
  for (const who of ['spy', 'town'] as const) {
    const { m, eye, spy, towns } = playing(`l6${who}`, 3);
    leaveMatch(m.id, who === 'spy' ? spy : towns[0]!);
    assert.equal(m.status, 'finished', `${who}: a round of two went on`);
    assert.equal(m.dissolved, true);
    assert.equal(m.accusation, null);
    const s = getSafeState(m, eye);
    assert.equal(s.dissolved, true, 'the watcher was not told');
    assert.equal(s.reveal, null, 'a dissolved round revealed its secrets');
  }
});

test('between rounds and on the results screen, somebody leaving is simply gone', () => {
  const { m, spy } = playing('l7', 3);
  assert.ok(spyGuess(m.id, spy, 'nowhere'));
  assert.equal(m.status, 'reveal');
  leaveMatch(m.id, m.players.find(p => p.userId !== m.hostId)!.userId);
  assert.equal(m.status, 'reveal');
  // Two left: the next press ends the game instead of starting a round nobody can play.
  assert.ok(nextRound(m.id, m.hostId));
  assert.equal(m.status, 'finished');
  assert.equal(m.dissolved, false);
});

test('an accusation whose accuser walks out is called off; the clock starts again', () => {
  const { m, towns, spy } = playing('l8', 5);
  const [accuser, target] = [towns[0]!, towns[1]!];
  assert.ok(startAccusation(m.id, accuser, target));
  leaveMatch(m.id, accuser);
  assert.equal(m.accusation, null);
  assert.equal(m.pausedMsLeft, null);
  assert.equal(m.status, 'play');
  assert.ok(m.endsAt > Date.now());
  assert.ok(spy);
});

test('an accusation whose target walks out is called off, and the accuser keeps theirs', () => {
  const { m, towns } = playing('l9', 5);
  const [accuser, target] = [towns[0]!, towns[1]!];
  assert.ok(startAccusation(m.id, accuser, target));
  leaveMatch(m.id, target);
  assert.equal(m.accusation, null);
  assert.equal(m.players.find(p => p.userId === accuser)!.accusationUsed, false);
  assert.ok(startAccusation(m.id, accuser, towns[2]!), 'the accuser lost the accusation the target walked out of');
});

test('a juror walks out: their answer no longer counts, and the rest may now be unanimous', () => {
  const { m, spy, towns } = playing('l10', 5);
  // Accuse the spy; every juror but one agrees, then the silent one walks out.
  const accuser = towns[0]!;
  assert.ok(startAccusation(m.id, accuser, spy));
  const jurors = m.players.map(p => p.userId).filter(id => id !== accuser && id !== spy);
  const silent = jurors.find(j => j !== m.hostId)!;
  for (const j of jurors) if (j !== silent) respondAccusation(m.id, j, true);
  assert.ok(m.accusation, 'resolved before the last juror answered');
  leaveMatch(m.id, silent);
  assert.equal(m.accusation, null, 'the jury waited for somebody who left');
  assert.equal(m.status, 'reveal');
  assert.equal(m.reveal?.outcome, 'spy_caught');
});

test('a juror who answered and walked out is taken off the count', () => {
  const { m, spy, towns } = playing('l11', 6);
  assert.ok(startAccusation(m.id, towns[0]!, spy));
  const jurors = m.players.map(p => p.userId).filter(id => id !== towns[0] && id !== spy);
  respondAccusation(m.id, jurors[0]!, true);
  leaveMatch(m.id, jurors[0]!);
  assert.deepEqual(m.accusation?.agree, []);
  assert.equal(getSafeState(m, spy).accusation?.jurorCount, jurors.length - 1);
});

test('in the vote: the last one who had not voted walks out, and the vote is counted', () => {
  const { m, spy, towns } = playing('l12', 5);
  assert.ok(beginVoting(m.id, null));
  const late = towns.find(t => t !== m.hostId)!;
  const decoy = towns.find(t => t !== late)!;
  for (const p of m.players) if (p.userId !== late) castVote(m.id, p.userId, p.userId === spy ? decoy : spy);
  assert.equal(m.status, 'voting');
  leaveMatch(m.id, late);
  assert.equal(m.status, 'reveal', 'the vote waited for somebody who left');
  assert.equal(m.reveal?.outcome, 'spy_caught');
});

test('in the vote: ballots cast for somebody who walks out are handed back', () => {
  const { m, spy, towns } = playing('l13', 5);
  assert.ok(beginVoting(m.id, null));
  const [voter, gone] = [towns[0]!, towns.find(t => t !== towns[0] && t !== m.hostId)!];
  castVote(m.id, voter, gone);
  leaveMatch(m.id, gone);
  assert.equal(m.players.find(p => p.userId === voter)!.vote, null);
  assert.equal(m.status, 'voting');
  for (const p of m.players) castVote(m.id, p.userId, p.userId === spy ? towns[0]! : spy);
  assert.equal(m.status, 'reveal');
  assert.ok(m.reveal!.votes.every(v => v.targetName !== '?'), 'a ballot named somebody who is not there');
});

test('removing the spy mid-round ends the round like the spy walking out', () => {
  const { m, spy } = playing('l14', 4);
  // The host may be the spy: then the table is handed to somebody else first, who does the removing.
  if (m.hostId === spy) assert.ok(transferHost(m.id, spy, m.players.find(p => p.userId !== spy)!.userId));
  assert.ok(kickFromTable(m.id, m.hostId, spy));
  assert.equal(m.status, 'reveal');
  assert.equal(m.reveal?.outcome, 'spy_left');
});

test('the last player walks out: with watchers the table closes and they are told; without, it is gone', () => {
  const m = lobby('l15', 1);
  const eye = watch(m, 'l15');
  leaveMatch(m.id, m.hostId);
  assert.ok(getMatch(m.id), 'the watchers were left without a table to be told about');
  assert.equal(m.status, 'finished');
  assert.equal(getSafeState(m, eye).dissolved, true);
  leaveSpectator(m.id, eye);
  assert.equal(getMatch(m.id), null);

  const n = lobby('l16', 1);
  leaveMatch(n.id, n.hostId);
  assert.equal(getMatch(n.id), null);
});

test('a player who drops mid-round keeps the seat and the card; the vote does not wait for them', () => {
  const { m, spy, towns } = playing('l17', 4);
  assert.ok(beginVoting(m.id, null));
  const drop = towns.find(t => t !== m.hostId)!;
  for (const p of m.players) if (p.userId !== drop) castVote(m.id, p.userId, p.userId === spy ? towns[0]! : spy);
  disconnectSocket(m.players.find(p => p.userId === drop)!.socketId);
  assert.equal(m.status, 'reveal');
  assert.ok(m.players.some(p => p.userId === drop));
});

test('rematch keeps the watchers watching', () => {
  const { m, eye, spy } = playing('l18', 3, 1);
  assert.ok(spyGuess(m.id, spy, 'nowhere'));
  assert.ok(nextRound(m.id, m.hostId));
  assert.ok(rematch(m.id, m.hostId));
  assert.equal(m.status, 'waiting');
  assert.equal(getSafeState(m, eye).amSpectator, true);
});

// ── Voice ────────────────────────────────────────────────────────────────────

test('voice: players may speak in spyfall_<id>; watchers and strangers only listen; other rooms are not ours', () => {
  const { m, eye, spy } = playing('v1', 3);
  const room = spyfallVoiceRoom(m.id);
  assert.equal(room, `spyfall_${m.id}`);
  assert.deepEqual(spyfallVoiceRights(room, spy), { canPublish: true });
  assert.deepEqual(spyfallVoiceRights(room, eye), { canPublish: false });
  assert.deepEqual(spyfallVoiceRights(room, 'v1_stranger'), { canPublish: false });
  assert.deepEqual(spyfallVoiceRights('spyfall_nope', spy), { canPublish: false });
  assert.equal(spyfallVoiceRights(`alias_${m.id}`, spy), null);
  // Somebody removed is no longer heard.
  const host = m.hostId;
  const out = m.players.find(p => p.userId !== host)!.userId;
  kickFromTable(m.id, host, out);
  assert.deepEqual(spyfallVoiceRights(room, out), { canPublish: false });
});
