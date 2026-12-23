import { test } from 'node:test';
import { strict as assert } from 'assert';
import { countdown, dateKa, fmt, gameMeta, medals, monthName, topGames } from './logic.ts';
import { pinnedOf, withHidden } from '../../lib/giftLogic.ts';

test('profile: numbers, month and countdown are written the Georgian page way', () => {
  assert.equal(fmt(1234567), '1 234 567');
  assert.equal(monthName('2026-12'), 'დეკემბერი 2026');
  assert.equal(countdown(3_723_000), '01:02:03');
  assert.equal(countdown(-5), '00:00:00');
  assert.equal(dateKa(Date.UTC(2026, 0, 5, 12), Date.UTC(2026, 0, 6, 12)), 'გუშინ');
  assert.equal(dateKa(null), '—');
});

test('profile: my games, best first, without the hidden ones', () => {
  assert.deepEqual(topGames({ lk: 10, gal: 30, mfn: 99, tel: 0 }, ['mfn']).map(g => g.id), ['gal', 'lk']);
  assert.equal(gameMeta('lk').name, 'ლუდო კინგი');
  assert.equal(gameMeta('new_game').name, 'new_game');
});

test('profile: medals come from the numbers, earned first', () => {
  const none = medals({ level: 1, kingPoints: 0, kingGames: 0, kingWins: 0, gameKinds: 0, seasonRank: null, friends: 0, gifts: 0 });
  assert.equal(none.filter(m => m.earned).length, 0);
  assert.ok(!none.some(m => m.id === 'top10'));
  const some = medals({ level: 12, kingPoints: 500, kingGames: 40, kingWins: 25, gameKinds: 6, seasonRank: 3, friends: 2, gifts: 9 });
  assert.deepEqual(some.filter(m => m.earned).map(m => m.id).sort(), ['allround', 'level', 'top10', 'winner']);
  assert.equal(some.find(m => m.id === 'winner')!.have, 10);
  assert.ok(some.findIndex(m => !m.earned) === 4);
});

test('profile: favourites are shown gifts, three at most, and hiding takes one down', () => {
  const g = (id: string, over: object = {}) => ({ id, openedAt: 1, hidden: false, pinned: true, ...over }) as never;
  const list = [g('a'), g('b', { hidden: true }), g('c', { openedAt: null }), g('d'), g('e'), g('f')];
  assert.deepEqual(pinnedOf(list).map((x: { id: string }) => x.id), ['a', 'd', 'e']);
  assert.deepEqual(pinnedOf(withHidden(list, 'a', true)).map((x: { id: string }) => x.id), ['d', 'e', 'f']);
});
