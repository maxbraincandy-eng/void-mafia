/** Poker has no end of game: XP is for a stretch of hands really played (XP_BLOCK). */
import { test } from 'node:test';
import { strict as assert } from 'assert';
import { PokerTableService, XP_BLOCK } from './poker/services/tableService.js';
import { ManualClock } from './poker/services/clock.js';
import { seededRandomness } from './poker/engine/cards.js';
import type { PokerTable } from './poker/services/types.js';
import { setPrivateRoomsAllowed } from './services/tablePrivacy.js';

setPrivateRoomsAllowed(true);   // switched off in the game; private rooms are still tested here

function table(ids: string[], patch: Record<string, unknown> = {}) {
  const clock = new ManualClock();
  const paid: string[] = [];
  const service = new PokerTableService({
    emit: () => {}, clock, rng: seededRandomness(3), isBot: id => id.startsWith('bot_'), botThinkMs: 10,
    played: e => paid.push(e.playerId),
  });
  const t = service.createTable({ playerId: ids[0]!, name: ids[0]! }, { name: 'T', maxSeats: 6, ...patch });
  ids.forEach((id, i) => service.sit(t.id, { playerId: id, name: id }, i));
  const deal = () => clock.advance(t.config.handIntervalSeconds * 1000 + 10);
  deal();
  return { service, clock, t, paid, deal };
}
/** Everybody checks or calls to the end of the hand; bots act on their own timer. */
function hand(x: ReturnType<typeof table>): void {
  const { service, clock, t } = x;
  for (let i = 0; i < 200 && t.hand && t.hand.phase !== 'COMPLETE'; i++) {
    const pid = (t as PokerTable).hand!.seats.find(s => s.seat === t.hand!.actingSeat)!.playerId;
    if (pid.startsWith('bot_')) { clock.advance(20); continue; }
    const legal = service.viewFor(t, pid).youCan!;
    service.act(t.id, pid, { handId: t.hand.handId, actionSeq: t.actionSeq, action: { type: legal.canCheck ? 'check' : 'call' } });
  }
  x.deal();
}
const hands = (x: ReturnType<typeof table>, n: number) => { for (let i = 0; i < n; i++) hand(x); };

test('paid once per stretch: enough hands AND enough time', () => {
  const x = table(['a', 'b']);
  hands(x, XP_BLOCK.hands + 2);
  assert.deepEqual(x.paid, [], 'ten quick hands are not five minutes');
  x.clock.advance(XP_BLOCK.ms);
  hands(x, 1);
  assert.deepEqual([...x.paid].sort(), ['a', 'b']);
  hands(x, 3);
  assert.equal(x.paid.length, 2, 'the next stretch starts from nothing');
});

test('a private table and a table with a bot pay nothing', () => {
  for (const x of [table(['a', 'b'], { isPrivate: true }), table(['a', 'b'], { password: 'pw' }), table(['a', 'b', 'bot_1'])]) {
    hands(x, XP_BLOCK.hands);
    x.clock.advance(XP_BLOCK.ms);
    hands(x, 3);
    assert.deepEqual(x.paid, []);
  }
});

test('leaving before the stretch is done throws it away', () => {
  const x = table(['a', 'b', 'c']);
  hands(x, XP_BLOCK.hands - 1);
  x.service.leave(x.t.id, 'c');
  x.service.sit(x.t.id, { playerId: 'c', name: 'c' }, 2);
  x.clock.advance(XP_BLOCK.ms);
  hands(x, 2);
  assert.ok(x.paid.includes('a') && x.paid.includes('b'));
  assert.ok(!x.paid.includes('c'));
});
