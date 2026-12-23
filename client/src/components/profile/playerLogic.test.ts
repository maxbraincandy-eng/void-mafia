import { test } from 'node:test';
import { strict as assert } from 'assert';
import { earnedMedals, friendState, iqPercentileKa, presence } from './playerLogic.ts';

test('player card: the server\'s friendship words are all understood', () => {
  assert.deepEqual(['friends', 'request_sent', 'request_received', 'none', 'accepted', undefined].map(friendState), ['friends', 'sent', 'received', 'none', 'friends', 'none']);
});

test('player card: a hidden player has no presence line at all', () => {
  assert.equal(presence({ isOnline: false, lastSeenAt: 0 }), null);
  assert.deepEqual(presence({ isOnline: true, playerStatus: 'in_game' }), { online: true, text: 'ახლა თამაშშია' });
  const now = Date.UTC(2026, 11, 23, 12);
  assert.deepEqual(presence({ isOnline: false, lastSeenAt: now - 86_400_000 }, now), { online: false, text: 'ბოლოს ონლაინ: გუშინ' });
});

test('player card: only earned medals, and the percentile in Georgian', () => {
  const list = earnedMedals({ level: 11, kingPoints: 0, kingGames: 0, kingWins: 0, gameKinds: 0, seasonRank: null, friends: 3, gifts: 0 });
  assert.deepEqual(list.map(m => m.id), ['level']);
  assert.equal(iqPercentileKa(90), 'მოთამაშეთა 90%-ზე მაღალი');
});
