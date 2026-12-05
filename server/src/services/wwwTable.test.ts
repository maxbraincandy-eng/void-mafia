/**
 * რა? სად? როდის? — the table: who watches it, who may run it, who may be removed, and what each screen is sent.
 *
 * The game is a quiz between two teams, read and judged by its host. What can go wrong is quiet: a watcher who
 * is counted as a player, a watcher (or the other team) sent a team's answer — or the right one — before the
 * reveal, a host handing the answers to somebody on a team, a game left with nobody able to run it.
 *
 *   npx tsx --test src/services/wwwTable.test.ts
 */

import { test, beforeEach } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveSpectator, leaveMatch, setRole, startMatch, advanceToDiscussion,
  submitAnswer, judgeAnswer, nextQuestion, autoAdvanceToJudging, sendChat, kickFromTable, transferHost, nudge,
  resumeForUser, disconnectSocket, endIfHostGone, toPublic, getMatch, getMatchByCode, listMatches, listWatchable,
  tableOf, canTakeHost, wwwVoiceRights, wwwVoiceRoom, _resetForTests, type WWWMatch,
} from './wwwService.js';
import { NUDGE_COOLDOWN_MS } from './tableKit.js';

beforeEach(() => _resetForTests());

const STAFF = { avatar: '🛡', staff: true };

/** A lobby: the host, and one player on each team (a1 on A, b1 on B). */
function lobby(): WWWMatch {
  const m = createMatch('host', 's_host', 'Host', {}, { avatar: '🎩', avatarUrl: null, frame: 'gold' });
  joinMatch(m.id, 'a1', 's_a1', 'A1');
  joinMatch(m.id, 'b1', 's_b1', 'B1');
  return m;
}
function watch(m: WWWMatch, id = 'eye', who = {}) {
  const r = spectateMatch(m.id, id, `s_${id}`, id.toUpperCase(), who);
  assert.ok(r, 'the watcher was not let in');
  return r;
}
/** Serialized, as it goes over the wire — the honest place to look for a leak. */
const wire = (m: WWWMatch, viewer: string) => JSON.stringify(toPublic(m, viewer));

test('a watcher is at the screen, not at the table', () => {
  const m = lobby();
  const r = watch(m);
  assert.equal(r.isNew, true);
  assert.equal(Object.keys(m.players).length, 3, 'the watcher was counted as a participant');
  assert.equal(m.teams.reduce((n, t) => n + t.playerIds.length, 0), 2);
  assert.equal(listMatches()[0]!.playerCount, 2, 'the hub counted the watcher');
  const w = listWatchable()[0]!;
  assert.equal(w.spectatorCount, 1);
  assert.equal(w.hostName, 'Host');
  assert.equal(w.maxPlayers, 12);
  assert.equal(w.status, 'waiting');
  const s = toPublic(m, 'eye');
  assert.equal(s.amSpectator, true);
  assert.equal(s.canModerate, false);
  assert.deepEqual(s.spectators.map(x => x.userId), ['eye']);
  assert.equal(toPublic(m, 'a1').amSpectator, false);
  assert.equal(toPublic(m, 'host').canModerate, true);
  // The look of a participant reaches the screens; their socket and staff flag do not.
  assert.equal(toPublic(m, 'a1').players.host!.frame, 'gold');
  assert.ok(!wire(m, 'a1').includes('s_host'), 'a socket id was sent to the screens');
  assert.ok(!wire(m, 'a1').includes('"staff"'), 'the staff flag was sent to the screens');
  // Twice is one pair of eyes; a participant asking to watch is simply back at their seat.
  assert.equal(watch(m).isNew, false);
  assert.equal(spectateMatch(m.id, 'a1', 's_a1b', 'A1')!.isNew, false);
  assert.equal(m.players.a1!.socketId, 's_a1b');
  assert.equal(m.spectators.length, 1);
});

test('a watcher cannot act: not start, answer, judge, chat or wake anybody', () => {
  const m = lobby();
  watch(m);
  assert.equal(startMatch(m.id, 'eye'), null);
  startMatch(m.id, 'host');
  assert.equal(advanceToDiscussion(m.id, 'eye'), null);
  advanceToDiscussion(m.id, 'host');
  assert.equal(submitAnswer(m.id, 'eye', 'x'), null);
  assert.equal(sendChat(m.id, 'eye', 'psst'), null, 'a watcher wrote in the chat');
  assert.equal(nudge(m.id, 'eye', 'a1'), null);
  assert.equal(nudge(m.id, 'a1', 'eye'), null, 'a watcher was woken up');
  submitAnswer(m.id, 'a1', 'Descartes');
  submitAnswer(m.id, 'b1', 'Kant');
  assert.equal(m.status, 'judging');
  assert.equal(judgeAnswer(m.id, 'eye', 'team_a', true), null);
  assert.equal(setRole(m.id, 'eye', 'team_a'), null, 'a watcher sat on a team mid-game');
  assert.equal(joinMatch(m.id, 'eye', 's_eye', 'EYE'), null, 'a watcher joined mid-game');
});

test('the start waits for the teams, not for the audience', () => {
  const m = createMatch('host', 's_host', 'Host');
  joinMatch(m.id, 'a1', 's_a1', 'A1');
  watch(m, 'e1'); watch(m, 'e2');
  assert.equal(startMatch(m.id, 'host'), null, 'started with an empty team because watchers were counted');
});

test('a watcher is never sent a team\'s answer, nor the right one, before the reveal', () => {
  const m = lobby();
  watch(m);
  startMatch(m.id, 'host');
  const q = m.questions[0]!;
  // The question is read: the right answer is the host's alone.
  for (const v of ['eye', 'a1', 'b1', 'stranger']) {
    const s = toPublic(m, v);
    assert.equal(s.currentQuestion!.questionText, q.questionText);
    assert.equal(s.currentQuestion!.correctAnswer, '');
    assert.equal(s.currentQuestion!.explanation, '');
    if (q.correctAnswer.length > 3) assert.ok(!wire(m, v).includes(q.correctAnswer), `${v} was sent the right answer`);
  }
  assert.equal(toPublic(m, 'host').currentQuestion!.correctAnswer, q.correctAnswer);

  advanceToDiscussion(m.id, 'host');
  submitAnswer(m.id, 'a1', 'ANSWER-OF-A');
  assert.equal(m.status, 'discussion');
  assert.ok(!wire(m, 'eye').includes('ANSWER-OF-A'), 'a watcher saw a team\'s answer mid-discussion');
  assert.ok(!wire(m, 'b1').includes('ANSWER-OF-A'), 'the other team saw an answer mid-discussion');
  assert.ok(wire(m, 'a1').includes('ANSWER-OF-A'));
  assert.deepEqual(toPublic(m, 'eye').answeredTeams, ['team_a'], 'that A has answered is not shown');
  assert.ok(wire(m, 'host').includes('ANSWER-OF-A'));
  assert.equal(toPublic(m, 'a1').currentQuestion!.correctAnswer, '', 'a team was sent the right answer while it could still change its own');

  submitAnswer(m.id, 'b1', 'ANSWER-OF-B');
  assert.equal(m.status, 'judging');
  // Every answer is locked in: the table sees the right one (the judging screen shows it), not each other's.
  assert.equal(toPublic(m, 'eye').currentQuestion!.correctAnswer, q.correctAnswer);
  assert.ok(!wire(m, 'eye').includes('ANSWER-OF-'), 'a watcher saw an answer before the reveal');
  judgeAnswer(m.id, 'host', 'team_a', true);
  judgeAnswer(m.id, 'host', 'team_b', false);
  assert.equal(m.status, 'round_result');
  assert.ok(wire(m, 'eye').includes('ANSWER-OF-A') && wire(m, 'eye').includes('ANSWER-OF-B'), 'the reveal did not reach the watcher');
});

test('chat: a watcher reads the broadcasts only, never a team\'s channel', () => {
  const m = lobby();
  watch(m);
  sendChat(m.id, 'host', 'hello all');
  sendChat(m.id, 'a1', 'TEAM-A-SECRET');
  const forEye = wire(m, 'eye');
  assert.ok(forEye.includes('hello all'));
  assert.ok(!forEye.includes('TEAM-A-SECRET'), 'a watcher read a team\'s channel');
  assert.ok(!wire(m, 'b1').includes('TEAM-A-SECRET'));
  assert.ok(wire(m, 'host').includes('TEAM-A-SECRET'));
  // The name is the table's, not the client's.
  assert.equal(sendChat(m.id, 'a1', 'x')!.msg.nickname, 'A1');
});

test('lobby roles: a player may go watch, a watcher may sit on a team, the host stays the host', () => {
  const m = lobby();
  watch(m);
  assert.ok(setRole(m.id, 'eye', 'team_a'));
  assert.equal(m.players.eye!.teamId, 'team_a');
  assert.equal(m.spectators.length, 0);
  assert.ok(setRole(m.id, 'a1', 'spectator'));
  assert.equal(m.players.a1, undefined);
  assert.ok(m.spectators.some(s => s.userId === 'a1'));
  assert.equal(m.teams[0]!.captainId, 'eye', 'the armband did not pass on');
  assert.equal(m.players.eye!.isCaptain, true);
  assert.equal(setRole(m.id, 'host', 'team_a'), null);
  // A watcher who walks in through the front door is seated on a team.
  const j = joinMatch(m.id, 'a1', 's_a1', 'A1');
  assert.ok(j);
  assert.ok(m.players.a1!.teamId);
  assert.equal(m.spectators.length, 0);
});

test('kick: the host or staff only; the removed cannot come back; a captain\'s armband passes on', () => {
  const m = lobby();
  joinMatch(m.id, 'a2', 's_a2', 'A2');
  joinMatch(m.id, 'b2', 's_b2', 'B2');
  watch(m, 'mod', STAFF);
  watch(m, 'eye');
  startMatch(m.id, 'host');
  assert.equal(kickFromTable(m.id, 'a2', 'b1'), null, 'a player removed somebody');
  assert.equal(kickFromTable(m.id, 'eye', 'b1'), null, 'a watcher removed somebody');
  const r = kickFromTable(m.id, 'host', 'a1');
  assert.ok(r);
  assert.equal(r.target.userId, 'a1');
  assert.equal(m.players.a1, undefined);
  assert.equal(m.teams[0]!.captainId, 'a2', 'the captain was removed and nobody wears the armband');
  assert.equal(m.players.a2!.isCaptain, true);
  assert.equal(m.status, 'question', 'the game stopped although both teams can still play');
  assert.equal(joinMatch(m.id, 'a1', 's_a1', 'A1'), null);
  assert.equal(spectateMatch(m.id, 'a1', 's_a1', 'A1'), null, 'the removed sat back down to watch');
  // Staff at the table may remove a watcher too.
  assert.ok(kickFromTable(m.id, 'mod', 'eye'));
  assert.equal(m.spectators.some(s => s.userId === 'eye'), false);
  assert.equal(toPublic(m, 'mod').canModerate, true);
});

test('staff removing the host ends the game for everybody, watchers told', () => {
  const m = lobby();
  watch(m, 'mod', STAFF);
  startMatch(m.id, 'host');
  const r = kickFromTable(m.id, 'mod', 'host');
  assert.ok(r);
  assert.equal(m.status, 'finished');
  assert.equal(m.dissolved, true);
  assert.equal(m.endReason, 'host_left');
  assert.equal(toPublic(m, 'mod').dissolved, true);
});

test('soft leave: a team player goes and the game goes on; the last of a team, and it ends', () => {
  const m = lobby();
  joinMatch(m.id, 'a2', 's_a2', 'A2');
  watch(m);
  startMatch(m.id, 'host');
  advanceToDiscussion(m.id, 'host');
  submitAnswer(m.id, 'b1', 'B');
  // The captain of A leaves mid-discussion: the armband passes on and A can still answer.
  leaveMatch(m.id, 'a1');
  assert.equal(m.status, 'discussion');
  assert.equal(m.players.a2!.isCaptain, true);
  assert.equal(tableOf('a1'), null);
  submitAnswer(m.id, 'a2', 'A');
  assert.equal(m.status, 'judging');
  judgeAnswer(m.id, 'host', 'team_a', true);
  judgeAnswer(m.id, 'host', 'team_b', true);
  nextQuestion(m.id, 'host');
  // The last of team B leaves: two teams are the game — it ends, for the watcher too.
  leaveMatch(m.id, 'b1');
  assert.equal(m.status, 'finished');
  assert.equal(m.dissolved, true);
  assert.equal(m.endReason, 'team_empty');
  assert.equal(toPublic(m, 'eye').dissolved, true);
});

test('soft leave: a captain who walks out before answering does not stall the discussion', () => {
  const m = lobby();
  joinMatch(m.id, 'b2', 's_b2', 'B2');
  setRole(m.id, 'b2', 'team_b');
  startMatch(m.id, 'host');
  advanceToDiscussion(m.id, 'host');
  submitAnswer(m.id, 'a1', 'A');
  // B's captain leaves before answering; B2 now wears the armband and can still answer.
  leaveMatch(m.id, 'b1');
  assert.equal(m.status, 'discussion');
  assert.equal(m.players.b2!.isCaptain, true);
  submitAnswer(m.id, 'b2', 'B');
  assert.equal(m.status, 'judging');
});

test('the host leaving ends the game for everybody — in the lobby and mid-game; a finished game just loses them', () => {
  const m1 = lobby();
  watch(m1);
  leaveMatch(m1.id, 'host');
  assert.equal(m1.status, 'finished');
  assert.equal(m1.dissolved, true);
  assert.equal(getMatchByCode(m1.code), null, 'a closed table can still be joined by its code');
  assert.equal(resumeForUser('a1', 's_x'), null, 'a closed table was resumed');

  const m2 = lobby();
  startMatch(m2.id, 'host');
  advanceToDiscussion(m2.id, 'host');
  leaveMatch(m2.id, 'host');
  assert.equal(m2.status, 'finished');
  assert.equal(m2.timerEndsAt, null);
  assert.equal(m2.endReason, 'host_left');

  const m3 = lobby();
  m3.status = 'finished';
  leaveMatch(m3.id, 'host');
  assert.equal(m3.dissolved, false, 'a played-out game was marked as broken off');
});

test('nobody left at all: the table is gone', () => {
  const m = createMatch('host', 's_host', 'Host');
  watch(m);
  leaveSpectator(m.id, 'eye');
  assert.ok(getMatch(m.id));
  leaveMatch(m.id, 'host');
  assert.equal(getMatch(m.id), null);
});

test('hand-over: only to somebody who can fairly hold it', () => {
  const m = lobby();
  watch(m);
  // In the lobby a team player may take it (off their team); the old host is then watching.
  assert.equal(transferHost(m.id, 'a1', 'b1'), null, 'a non-host handed the table over');
  assert.ok(canTakeHost(m, 'b1'));
  assert.ok(transferHost(m.id, 'host', 'b1'));
  assert.equal(m.hostId, 'b1');
  assert.equal(m.players.b1!.teamId, null);
  assert.equal(m.teams[1]!.playerIds.length, 0);
  assert.equal(m.teams[1]!.captainId, null);
  assert.equal(m.players.host, undefined);
  assert.ok(m.spectators.some(s => s.userId === 'host'), 'the old host was dropped instead of watching');
  // …who may now sit on a team.
  assert.ok(setRole(m.id, 'host', 'team_b'));
  assert.equal(m.teams[1]!.captainId, 'host');

  // Mid-game a team player knows nothing the host knows — but the host would hand them the answers: refused.
  startMatch(m.id, 'b1');
  assert.equal(canTakeHost(m, 'a1'), false);
  assert.equal(transferHost(m.id, 'b1', 'a1'), null, 'the answers were handed to a team mid-game');
  // A watcher may be promoted at any time.
  assert.ok(transferHost(m.id, 'b1', 'eye'));
  assert.equal(m.hostId, 'eye');
  assert.ok(m.players.eye, 'the promoted watcher is not a participant');
  assert.equal(m.players.eye!.teamId, null);
  assert.equal(m.spectators.some(s => s.userId === 'eye'), false);
  assert.equal(toPublic(m, 'eye').currentQuestion!.correctAnswer, m.questions[0]!.correctAnswer);
  assert.equal(toPublic(m, 'eye').amSpectator, false);
  // A watcher who is not there cannot be handed anything.
  watch(m, 'gone');
  m.spectators.find(s => s.userId === 'gone')!.connected = false;
  assert.equal(transferHost(m.id, 'eye', 'gone'), null);
});

test('wake up: between participants, the host included; once per few seconds per pair', () => {
  const m = lobby();
  watch(m);
  const t0 = 1_000_000;
  const r = nudge(m.id, 'a1', 'host', t0);
  assert.ok(r && r !== 'cooldown');
  assert.equal(r.from, 'A1');
  assert.equal(r.to.userId, 'host');
  assert.equal(nudge(m.id, 'a1', 'host', t0 + 1000), 'cooldown');
  assert.ok(nudge(m.id, 'host', 'a1', t0 + 1000), 'the cooldown is per pair');
  assert.ok(nudge(m.id, 'a1', 'host', t0 + NUDGE_COOLDOWN_MS + 1));
  assert.equal(nudge(m.id, 'a1', 'a1', t0), null);
});

test('one table at a time is the socket layer\'s; the service knows where everybody is', () => {
  const m = lobby();
  watch(m);
  assert.equal(tableOf('eye')?.id, m.id);
  assert.equal(tableOf('a1')?.id, m.id);
  leaveSpectator(m.id, 'eye');
  assert.equal(tableOf('eye'), null);
});

test('drops: a watcher is gone, a lobby player is gone, a player mid-game keeps the place, the host gets a grace', () => {
  const m = lobby();
  joinMatch(m.id, 'a2', 's_a2', 'A2');
  watch(m);
  assert.deepEqual(disconnectSocket('s_eye'), { matchId: m.id, hostDropped: false });
  assert.equal(m.spectators.length, 0);
  assert.deepEqual(disconnectSocket('s_a2'), { matchId: m.id, hostDropped: false });
  assert.equal(m.players.a2, undefined, 'a lobby player who dropped was kept');
  startMatch(m.id, 'host');
  disconnectSocket('s_a1');
  assert.equal(m.players.a1!.connected, false);
  assert.equal(m.status, 'question');
  assert.equal(resumeForUser('a1', 's_a1_new')?.id, m.id);
  assert.equal(m.players.a1!.socketId, 's_a1_new');
  assert.equal(m.players.a1!.connected, true);

  assert.deepEqual(disconnectSocket('s_host'), { matchId: m.id, hostDropped: true });
  assert.equal(m.status, 'question', 'a host who lost signal for a moment ended the game');
  resumeForUser('host', 's_host2');
  assert.equal(endIfHostGone(m.id), null, 'the game ended although the host came back');
  disconnectSocket('s_host2');
  assert.ok(endIfHostGone(m.id));
  assert.equal(m.status, 'finished');
  assert.equal(m.endReason, 'host_left');
});

test('the host dropping from the lobby keeps the lobby for the grace period', () => {
  const m = lobby();
  assert.deepEqual(disconnectSocket('s_host'), { matchId: m.id, hostDropped: true });
  assert.ok(m.players.host);
  assert.equal(m.status, 'waiting');
});

test('voice: participants are heard where they belong; watchers, the other team and strangers only listen', () => {
  const m = lobby();
  watch(m);
  const shared = wwwVoiceRoom(m.id);
  const roomA = wwwVoiceRoom(m.id, 'team_a');
  assert.equal(shared, `www_${m.id}`);
  assert.equal(roomA, `www_${m.id}_team_a`);
  assert.deepEqual(wwwVoiceRights(shared, 'host'), { canPublish: true });
  assert.deepEqual(wwwVoiceRights(shared, 'a1'), { canPublish: true });
  assert.deepEqual(wwwVoiceRights(shared, 'eye'), { canPublish: false });
  assert.deepEqual(wwwVoiceRights(shared, 'stranger'), { canPublish: false });
  assert.deepEqual(wwwVoiceRights(roomA, 'a1'), { canPublish: true, canListen: true });
  // a team's own room is private to it: the other team, the host, a watcher and a stranger cannot even listen
  assert.deepEqual(wwwVoiceRights(roomA, 'b1'), { canPublish: false, canListen: false }, 'the other team can listen in');
  assert.deepEqual(wwwVoiceRights(roomA, 'host'), { canPublish: false, canListen: false });
  assert.deepEqual(wwwVoiceRights(roomA, 'eye'), { canPublish: false, canListen: false });
  assert.deepEqual(wwwVoiceRights(roomA, 'stranger'), { canPublish: false, canListen: false });
  assert.deepEqual(wwwVoiceRights('www_nosuchmatch', 'a1'), { canPublish: false });
  assert.equal(wwwVoiceRights(`alias_${m.id}`, 'a1'), null, 'another game\'s room was answered');
  // A watcher promoted to host may speak; the host who handed over may not.
  transferHost(m.id, 'host', 'eye');
  assert.deepEqual(wwwVoiceRights(shared, 'eye'), { canPublish: true });
  assert.deepEqual(wwwVoiceRights(shared, 'host'), { canPublish: false });
});

test('the discussion clock running out fills in silent teams and moves on', () => {
  const m = lobby();
  startMatch(m.id, 'host');
  advanceToDiscussion(m.id, 'host');
  submitAnswer(m.id, 'a1', 'A');
  autoAdvanceToJudging(m.id);
  assert.equal(m.status, 'judging');
  assert.equal(m.answers.team_b!.answerText, '');
});
