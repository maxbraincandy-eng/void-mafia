/**
 * დახაზე და გამოიცანი — who is at the table, what a watcher may see and do, and what happens when somebody
 * leaves, is removed, drops, or is handed the table.
 *
 * Leaving mid-game used to end the match for everyone, and the host leaving the lobby closed it. These pin down
 * the other behaviour: the leaver is gone, the host passes on, a drawer's turn ends, the turn order closes up
 * behind them, and the game ends (dissolved) only when fewer than two are left to play.
 *
 *   npx tsx --test src/services/drawTable.test.ts
 */

import { test } from 'node:test';
import { strict as assert } from 'assert';

import {
  createMatch, joinMatch, spectateMatch, leaveSpectator, leaveMatch, startMatch, chooseWord, autoChoose, guess,
  endTurn, nextTurn, rematch, addSeg, clearCanvas, kickFromTable, transferHost, nudge, tableOf, getSafeState,
  getMatch, listMatches, listWatchable, disconnectSocket, resumeForUser, insiders, drawVoiceRights, drawVoiceRoom,
  type DrawMatch,
} from './drawService.js';
import { NUDGE_COOLDOWN_MS } from './tableKit.js';

const seg = { x0: 0, y0: 0, x1: 0.5, y1: 0.5, c: '#000', w: 0.01 };

/** n players (`<tag>_a`, `_b`, …), the first one the host. */
function table(tag: string, n: number, opts: { rounds?: number } = {}): DrawMatch {
  const m = createMatch(`${tag}_a`, `${tag}_sa`, 'A', { rounds: opts.rounds ?? 1 });
  for (let i = 1; i < n; i++) {
    const c = String.fromCharCode(97 + i);
    joinMatch(m.id, `${tag}_${c}`, `${tag}_s${c}`, c.toUpperCase());
  }
  return m;
}
const pick = (m: DrawMatch) => { assert.equal(m.status, 'choosing'); return chooseWord(m.id, m.drawerId!, m.wordChoices[0]!); };
/** Everything in a viewer's state, as it goes over the wire. */
const wire = (m: DrawMatch, who: string) => JSON.stringify(getSafeState(m, who));

test('a watcher is not a player: not seated, not counted to start or for "full"', () => {
  const m = createMatch('w1_a', 'w1_sa', 'A', { maxPlayers: 2 });
  const w = spectateMatch(m.id, 'w1_w', 'w1_sw', 'W');
  assert.ok(w?.isNew);
  assert.equal(m.players.length, 1);
  assert.equal(startMatch(m.id, 'w1_a'), null, 'a host and a watcher started a game');
  assert.ok(joinMatch(m.id, 'w1_b', 'w1_sb', 'B'));
  assert.equal(joinMatch(m.id, 'w1_c', 'w1_sc', 'C'), null, 'the table is full of players, not of watchers');
  assert.ok(spectateMatch(m.id, 'w1_x', 'w1_sx', 'X'), 'a full table cannot be watched');
  assert.equal(spectateMatch(m.id, 'w1_w', 'w1_sw2', 'W')?.isNew, false, 'the same watcher twice is two pairs of eyes');
  assert.equal(m.spectators.length, 2);
  assert.equal(tableOf('w1_w')?.id, m.id, 'a watcher is not known to be at the table');
  const s = getSafeState(m, 'w1_w');
  assert.equal(s.amSpectator, true);
  assert.equal(s.canModerate, false);
  assert.equal(getSafeState(m, 'w1_a').amSpectator, false);
  assert.equal(getSafeState(m, 'w1_a').canModerate, true);
  assert.deepEqual(s.spectators.map(x => x.userId).sort(), ['w1_w', 'w1_x']);
  assert.ok('avatar' in s.players[0]! && 'frame' in s.players[0]!, 'the players\' look is not sent');
  assert.equal(listWatchable().find(x => x.id === m.id)?.spectatorCount, 2);
});

test('a watcher never gets the word or the choices — in any phase', () => {
  const m = table('w2', 3);
  spectateMatch(m.id, 'w2_w', 'w2_sw', 'W');
  assert.ok(startMatch(m.id, 'w2_a'));
  // choosing: the drawer has three words; nobody else, the watcher above all, has any of them.
  const choices = [...m.wordChoices];
  assert.equal(choices.length, 3);
  for (const c of choices) assert.ok(!wire(m, 'w2_w').includes(c), `the watcher was sent the choice ${c}`);
  assert.equal(getSafeState(m, 'w2_w').myChoices, null);
  assert.deepEqual(getSafeState(m, m.drawerId!).myChoices, choices);

  pick(m);
  const word = m.word!;
  const ws = getSafeState(m, 'w2_w');
  assert.equal(ws.myWord, null);
  assert.ok(ws.wordMask, 'the watcher was not given the mask');
  assert.equal(ws.amDrawer, false);
  assert.ok(!wire(m, 'w2_w').includes(word), 'the watcher was sent the word while it was being drawn');

  // Somebody guesses it: they see it now; the watcher still does not.
  const guesser = m.players.find(p => p.userId !== m.drawerId)!.userId;
  assert.equal(guess(m.id, guesser, word)?.kind, 'correct');
  assert.equal(getSafeState(m, guesser).myWord, word);
  assert.ok(!wire(m, 'w2_w').includes(word), 'the watcher was sent the word after a guess');
  assert.ok(!insiders(m).some(p => p.userId === 'w2_w'));

  // At turn end the word is shown to everyone — watchers too; that is the reveal, not a leak.
  endTurn(m.id);
  assert.equal(getSafeState(m, 'w2_w').revealedWord, word);
  nextTurn(m.id);
  assert.equal(m.status, 'choosing');
  for (const c of m.wordChoices) assert.ok(!wire(m, 'w2_w').includes(c));
});

test('a watcher cannot guess, draw, clear, choose, start, rematch, wake, hand over or remove', () => {
  const m = table('w3', 2);
  spectateMatch(m.id, 'w3_w', 'w3_sw', 'W');
  assert.equal(startMatch(m.id, 'w3_w'), null);
  startMatch(m.id, 'w3_a');
  assert.equal(chooseWord(m.id, 'w3_w', m.wordChoices[0]!), null);
  pick(m);
  assert.equal(guess(m.id, 'w3_w', m.word!), null, 'a watcher guessed');
  assert.equal(addSeg(m.id, 'w3_w', seg), false, 'a watcher drew');
  assert.equal(clearCanvas(m.id, 'w3_w'), false, 'a watcher cleared the canvas');
  assert.equal(nudge(m.id, 'w3_w', 'w3_a'), null);
  assert.equal(nudge(m.id, 'w3_a', 'w3_w'), null, 'a watcher was woken up');
  assert.equal(transferHost(m.id, 'w3_w', 'w3_b'), null);
  assert.equal(transferHost(m.id, 'w3_a', 'w3_w'), null, 'the table was handed to a watcher');
  assert.equal(kickFromTable(m.id, 'w3_w', 'w3_b'), null);
  assert.ok(addSeg(m.id, m.drawerId!, seg), 'the drawer cannot draw');
  assert.equal(m.segs.length, 1);
  assert.equal(m.players.every(p => !p.guessedThisTurn), true);
});

test('a watcher who drops is gone, and a resume finds a watcher still sitting', () => {
  const m = table('w4', 2);
  spectateMatch(m.id, 'w4_w', 'w4_sw', 'W');
  assert.equal(resumeForUser('w4_w', 'w4_sw2')?.id, m.id);
  assert.equal(disconnectSocket('w4_sw2'), m.id);
  assert.equal(m.spectators.length, 0);
  assert.equal(tableOf('w4_w'), null);
  spectateMatch(m.id, 'w4_w', 'w4_sw3', 'W');
  assert.ok(leaveSpectator(m.id, 'w4_w'));
  assert.equal(m.spectators.length, 0);
  // A watcher who takes a free seat in the lobby is no longer watching.
  spectateMatch(m.id, 'w4_v', 'w4_sv', 'V');
  assert.ok(joinMatch(m.id, 'w4_v', 'w4_sv', 'V'));
  assert.equal(m.spectators.length, 0);
  assert.equal(getSafeState(m, 'w4_v').amSpectator, false);
});

test('removing: the host or staff; the removed cannot come back, to play or to watch', () => {
  const m = table('k1', 3);
  assert.equal(kickFromTable(m.id, 'k1_b', 'k1_c'), null, 'a player removed another');
  assert.equal(kickFromTable(m.id, 'k1_a', 'k1_a'), null, 'the host removed themself');
  const r = kickFromTable(m.id, 'k1_a', 'k1_c');
  assert.equal(r?.target.userId, 'k1_c');
  assert.equal(m.players.length, 2);
  assert.equal(joinMatch(m.id, 'k1_c', 'k1_sc', 'C'), null, 'the removed sat back down');
  assert.equal(spectateMatch(m.id, 'k1_c', 'k1_sc', 'C'), null, 'the removed sat down to watch');
  assert.equal(tableOf('k1_c'), null);

  // Staff at the table may remove anybody — the host too; the table passes on.
  spectateMatch(m.id, 'k1_mod', 'k1_smod', 'Mod', { staff: true });
  assert.equal(getSafeState(m, 'k1_mod').canModerate, true);
  const r2 = kickFromTable(m.id, 'k1_mod', 'k1_a');
  assert.ok(r2);
  assert.equal(m.hostId, 'k1_b');
  // A watcher can be removed too.
  spectateMatch(m.id, 'k1_w', 'k1_sw', 'W');
  assert.ok(kickFromTable(m.id, 'k1_b', 'k1_w'));
  assert.equal(m.spectators.some(s => s.userId === 'k1_w'), false);
});

test('handing over and waking up', () => {
  const m = table('h1', 3);
  assert.equal(transferHost(m.id, 'h1_b', 'h1_c'), null, 'a guest handed over the table');
  assert.ok(transferHost(m.id, 'h1_a', 'h1_b'));
  assert.equal(m.hostId, 'h1_b');
  assert.equal(listMatches().find(x => x.id === m.id)?.hostName, 'B');

  const t0 = 1_000_000;
  const r = nudge(m.id, 'h1_a', 'h1_c', t0);
  assert.ok(r && r !== 'cooldown' && r.from === 'A' && r.to.userId === 'h1_c');
  assert.equal(nudge(m.id, 'h1_a', 'h1_c', t0 + 1000), 'cooldown');
  assert.ok(nudge(m.id, 'h1_b', 'h1_c', t0 + 1000), 'the cooldown is per pair');
  assert.ok(nudge(m.id, 'h1_a', 'h1_c', t0 + NUDGE_COOLDOWN_MS + 1));
  assert.equal(nudge(m.id, 'h1_a', 'h1_a', t0), null);
});

test('the host leaving the lobby hands it on — it is not closed', () => {
  const m = table('l1', 3);
  const after = leaveMatch(m.id, 'l1_a');
  assert.equal(after?.status, 'waiting');
  assert.equal(after?.hostId, 'l1_b');
  assert.equal(after?.dissolved, false);
  assert.equal(listMatches().find(x => x.id === m.id)?.hostName, 'B');
  assert.deepEqual(after?.players.map(p => p.seat), [0, 1]);
  assert.equal(after?.left.length, 0, 'somebody who left a lobby is on the scoreboard');
});

test('a guesser leaving mid-game does not end it; their points stay, dimmed', () => {
  const m = table('l2', 3);
  startMatch(m.id, 'l2_a');
  pick(m);
  const guessers = m.players.filter(p => p.userId !== m.drawerId).map(p => p.userId);
  assert.equal(guess(m.id, guessers[0]!, m.word!)?.kind, 'correct');
  const scored = m.players.find(p => p.userId === guessers[0])!.score;
  // The one who guessed leaves: the game goes on (the other still has to guess).
  const after = leaveMatch(m.id, guessers[0]!);
  assert.equal(after?.status, 'drawing');
  assert.equal(after?.dissolved, false);
  assert.deepEqual(after?.left.map(l => [l.userId, l.score]), [[guessers[0], scored]]);
  assert.equal(getSafeState(m, guessers[1]!).left[0]?.score, scored);
  assert.equal(tableOf(guessers[0]!), null);
});

test('the last guesser who had not guessed leaving ends the turn — nothing waits for them', () => {
  const m = table('l3', 4);
  startMatch(m.id, 'l3_a');
  pick(m);
  const [g1, g2, g3] = m.players.filter(p => p.userId !== m.drawerId).map(p => p.userId);
  assert.equal(guess(m.id, g1!, m.word!)?.kind, 'correct');
  const r = guess(m.id, g2!, m.word!);
  assert.equal(r?.kind === 'correct' && r.allGuessed, false);
  leaveMatch(m.id, g3!);
  assert.equal(m.status, 'turnend', 'the turn went on waiting for somebody who left');
});

test('a dropped phone that was the only one still guessing ends the turn too', () => {
  const m = table('l4', 3);
  startMatch(m.id, 'l4_a');
  pick(m);
  const [g1, g2] = m.players.filter(p => p.userId !== m.drawerId);
  guess(m.id, g1!.userId, m.word!);
  disconnectSocket(g2!.socketId);
  assert.equal(m.status, 'turnend');
});

test('the drawer leaving while choosing: the next drawer is up at once', () => {
  const m = table('l5', 3, { rounds: 2 });
  startMatch(m.id, 'l5_a');
  const order = [...m.turnOrder];
  const drawer = m.drawerId!;
  assert.equal(drawer, order[0]);
  leaveMatch(m.id, drawer);
  assert.equal(m.status, 'choosing');
  assert.equal(m.drawerId, order[1], 'the turn did not go to whoever was next');
  assert.ok(!getSafeState(m, drawer).amDrawer);
  // The auto-pick later chooses for the new drawer, who is there.
  autoChoose(m.id);
  assert.equal(m.status, 'drawing');
});

test('the drawer leaving mid-drawing ends the turn, and the order closes up behind them', () => {
  const m = table('l6', 4, { rounds: 1 });
  startMatch(m.id, 'l6_a');
  const order = [...m.turnOrder];
  pick(m); endTurn(m.id); nextTurn(m.id);          // order[0] drew
  assert.equal(m.drawerId, order[1]);
  pick(m);
  const word = m.word!;
  leaveMatch(m.id, order[1]!);                      // the drawer walks out mid-drawing
  assert.equal(m.status, 'turnend', 'the turn of a drawer who left is still running');
  assert.equal(getSafeState(m, order[2]!).revealedWord, word);
  nextTurn(m.id);
  assert.equal(m.drawerId, order[2], 'somebody was skipped (or drew twice) after the drawer left');
  pick(m); endTurn(m.id); nextTurn(m.id);
  assert.equal(m.drawerId, order[3]);
  pick(m); endTurn(m.id); nextTurn(m.id);
  assert.equal(m.status, 'finished', 'the round did not end after everybody still there had drawn');
  assert.equal(m.dissolved, false);
  assert.ok(m.round > m.settings.rounds, 'a played-out game does not count as completed');
  assert.ok(m.winner && m.players.some(p => p.userId === m.winner), 'somebody who left won');
});

test('somebody earlier in the order leaving does not make anybody draw twice or not at all', () => {
  const m = table('l7', 4, { rounds: 2 });
  startMatch(m.id, 'l7_a');
  const order = [...m.turnOrder];
  pick(m); endTurn(m.id); nextTurn(m.id);
  pick(m); endTurn(m.id); nextTurn(m.id);
  assert.equal(m.drawerId, order[2]);
  leaveMatch(m.id, order[0]!);                      // already drew this round
  assert.equal(m.drawerId, order[2]);
  pick(m); endTurn(m.id); nextTurn(m.id);
  assert.equal(m.drawerId, order[3]);
  pick(m); endTurn(m.id); nextTurn(m.id);
  assert.equal(m.round, 2);
  assert.equal(m.drawerId, order[1], 'round two did not start with the first one still there');
  assert.equal(getSafeState(m, order[1]!).round, 2);
});

test('the host leaving mid-phase: the host passes on and the game goes on', () => {
  const m = table('l8', 3);
  startMatch(m.id, 'l8_a');
  pick(m);
  const after = leaveMatch(m.id, 'l8_a');
  assert.ok(after);
  assert.notEqual(after!.hostId, 'l8_a');
  assert.ok(after!.players.some(p => p.userId === after!.hostId));
  assert.notEqual(after!.status, 'finished');
});

test('fewer than two left to play ends it as dissolved — and the watchers are told', () => {
  const m = table('l9', 2);
  spectateMatch(m.id, 'l9_w', 'l9_sw', 'W');
  startMatch(m.id, 'l9_a');
  pick(m);
  const after = leaveMatch(m.id, 'l9_b');
  assert.equal(after?.status, 'finished');
  assert.equal(after?.dissolved, true);
  assert.equal(after?.hostId, 'l9_a');
  const ws = getSafeState(m, 'l9_w');
  assert.equal(ws.status, 'finished');
  assert.equal(ws.dissolved, true);
  assert.equal(ws.myWord, null);
  assert.ok(!(m.round > m.settings.rounds), 'a dissolved game counted as played out');
  // The last player going too: with a watcher still there the table stays, closed; without, it is gone.
  assert.ok(leaveMatch(m.id, 'l9_a'));
  assert.equal(getMatch(m.id)?.dissolved, true);
  leaveSpectator(m.id, 'l9_w');
  assert.equal(getMatch(m.id), null);
});

test('three players, one leaves, one drops: what is left still cannot stall', () => {
  const m = table('l10', 3);
  startMatch(m.id, 'l10_a');
  const order = [...m.turnOrder];
  pick(m);
  // A guesser who is not the drawer drops: still two there, the game goes on.
  const dropper = m.players.find(p => p.userId !== m.drawerId)!;
  disconnectSocket(dropper.socketId);
  assert.equal(m.status, 'drawing');
  // Somebody else leaves: only one is still connected — it ends.
  const leaver = m.players.find(p => p.userId !== dropper.userId && p.userId !== order[0])!.userId;
  leaveMatch(m.id, leaver);
  assert.equal(m.status, 'finished');
  assert.equal(m.dissolved, true);
});

test('a dropped drawer: their turn ends, and they are passed over until they are back', () => {
  const m = table('l11', 3);
  startMatch(m.id, 'l11_a');
  const order = [...m.turnOrder];
  const d0 = m.players.find(p => p.userId === order[0])!;
  disconnectSocket(d0.socketId);
  assert.equal(m.status, 'choosing');
  assert.equal(m.drawerId, order[1], 'a dropped drawer kept the turn');
  assert.equal(d0.connected, false);
  assert.ok(m.players.some(p => p.userId === d0.userId), 'a dropped phone lost its seat mid-game');
  assert.equal(resumeForUser(d0.userId, 'l11_back')?.id, m.id);
});

test('chat that could give the word away goes only to those who know it', () => {
  const m = table('c1', 3);
  spectateMatch(m.id, 'c1_w', 'c1_sw', 'W');
  startMatch(m.id, 'c1_a');
  pick(m);
  const [g1, g2] = m.players.filter(p => p.userId !== m.drawerId).map(p => p.userId);
  assert.equal(guess(m.id, m.drawerId!, 'hello')?.kind, 'insider', 'the drawer\'s chat went to everyone');
  assert.equal(guess(m.id, g1!, `ეს ${m.word}ა`)?.kind, 'insider', 'a message with the word in it went to everyone');
  assert.equal(guess(m.id, g1!, 'zzz-not-it')?.kind, 'chat');
  guess(m.id, g1!, m.word!);
  assert.equal(guess(m.id, g1!, 'easy')?.kind, 'insider');
  assert.deepEqual(insiders(m).map(p => p.userId).sort(), [m.drawerId, g1].sort());
  assert.ok(!insiders(m).some(p => p.userId === g2 || p.userId === 'c1_w'));
});

test('a rematch keeps the watchers and clears who left', () => {
  const m = table('r1', 3);
  spectateMatch(m.id, 'r1_w', 'r1_sw', 'W');
  startMatch(m.id, 'r1_a');
  leaveMatch(m.id, 'r1_c');
  // play it out
  while (m.status !== 'finished') { if (m.status === 'choosing') pick(m); else if (m.status === 'drawing') endTurn(m.id); else nextTurn(m.id); }
  assert.equal(m.dissolved, false);
  assert.equal(rematch(m.id, 'r1_w'), null);
  assert.ok(rematch(m.id, m.hostId));
  assert.equal(m.status, 'waiting');
  assert.equal(m.left.length, 0);
  assert.equal(m.spectators.length, 1);
});

test('voice: the players speak; a watcher or a stranger only listens; other rooms are not ours', () => {
  const m = table('v1', 2);
  spectateMatch(m.id, 'v1_w', 'v1_sw', 'W');
  const room = drawVoiceRoom(m.id);
  assert.equal(room, `draw_${m.id}`);
  assert.deepEqual(drawVoiceRights(room, 'v1_a'), { canPublish: true });
  assert.deepEqual(drawVoiceRights(room, 'v1_w'), { canPublish: false });
  assert.deepEqual(drawVoiceRights(room, 'nobody'), { canPublish: false });
  assert.deepEqual(drawVoiceRights('draw_nosuch', 'v1_a'), { canPublish: false });
  assert.equal(drawVoiceRights(`alias_${m.id}`, 'v1_a'), null);
});
