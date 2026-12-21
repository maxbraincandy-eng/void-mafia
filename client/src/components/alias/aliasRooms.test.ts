import { test } from 'node:test';
import { strict as assert } from 'assert';
import { mergeRooms, roomState, capacityPct, filterRooms, sortRooms, pickQuickJoin, liveToWatch, CREATE_OPTIONS, geError, type BrowseRoom } from './aliasRooms';
import { seatOffer, canTakeSeat } from '../../lib/tableSeat';
import type { AliasListItem, AliasWatchItem } from '@/types/alias';

const item = (o: Partial<AliasListItem> & { code: string }): AliasListItem => ({ id: o.code, pack: 'alias', hostName: 'H', playerCount: 2, maxPlayers: 8, status: 'waiting', ...o });
const watch = (o: Partial<AliasWatchItem> & { code: string }): AliasWatchItem => ({ ...item(o), spectatorCount: 0, ...o });

test('mergeRooms: joinable rooms + full ones from the watch list, one per room, never the vor pack', () => {
  const rooms = mergeRooms(
    [item({ code: 'AAA', playerCount: 3 }), item({ code: 'VOR', pack: 'vor' })],
    [watch({ code: 'AAA', playerCount: 3, spectatorCount: 2 }), watch({ code: 'FUL', playerCount: 8, status: 'waiting' }), watch({ code: 'RUN', playerCount: 4, status: 'play' }), watch({ code: 'VF', pack: 'vor', playerCount: 8 })],
  );
  assert.deepEqual(rooms.map(r => r.code).sort(), ['AAA', 'FUL']);
  assert.equal(rooms.find(r => r.code === 'AAA')!.spectatorCount, 2);
  assert.equal(rooms.find(r => r.code === 'AAA')!.full, false);
  assert.equal(rooms.find(r => r.code === 'FUL')!.full, true);
});

test('roomState and capacity', () => {
  assert.equal(roomState({ full: true, status: 'play' }), 'full');
  assert.equal(roomState({ full: false, status: 'play' }), 'playing');
  assert.equal(roomState({ full: false, status: 'waiting' }), 'waiting');
  assert.equal(capacityPct({ playerCount: 3, maxPlayers: 8 }), 38);
  assert.equal(capacityPct({ playerCount: 9, maxPlayers: 8 }), 100);
  assert.equal(capacityPct({ playerCount: 1, maxPlayers: 0 }), 0);
});

const rooms: BrowseRoom[] = mergeRooms(
  [item({ code: 'W2', playerCount: 2 }), item({ code: 'W5', playerCount: 5 }), item({ code: 'R4', playerCount: 4, status: 'play' })],
  [watch({ code: 'F8', playerCount: 8 })],
);

test('filters', () => {
  assert.equal(filterRooms(rooms, 'all').length, 4);
  assert.deepEqual(filterRooms(rooms, 'waiting').map(r => r.code).sort(), ['W2', 'W5']);
  assert.deepEqual(filterRooms(rooms, 'playing').map(r => r.code), ['R4']);
  assert.deepEqual(filterRooms(rooms, 'full').map(r => r.code), ['F8']);
  assert.deepEqual(sortRooms(rooms).map(r => r.code), ['W5', 'W2', 'R4', 'F8']);
});

test('quick join: the fullest lobby with a seat; none -> null (never creates); not the room I am in; not running, not full', () => {
  assert.equal(pickQuickJoin(rooms)!.code, 'W5');
  assert.equal(pickQuickJoin(rooms, { excludeCode: 'W5' })!.code, 'W2');
  assert.equal(pickQuickJoin(rooms.filter(r => r.code === 'R4' || r.code === 'F8')), null);
  assert.equal(pickQuickJoin([]), null);
});

test('watch browser: only games in play, the most watched first', () => {
  const l = liveToWatch([watch({ code: 'L1', status: 'waiting' }), watch({ code: 'P1', status: 'play', spectatorCount: 1 }), watch({ code: 'P2', status: 'play', spectatorCount: 4 }), watch({ code: 'V', pack: 'vor', status: 'play' })]);
  assert.deepEqual(l.map(r => r.code), ['P2', 'P1']);
});

test('create options stay inside what the engine accepts', () => {
  for (const n of CREATE_OPTIONS.maxPlayers) assert.ok(n >= 2 && n <= 12);
  for (const n of CREATE_OPTIONS.targetScore) assert.ok(n >= 10 && n <= 100);
  for (const n of CREATE_OPTIONS.roundSeconds) assert.ok(n >= 30 && n <= 120);
});

test('spectator -> player eligibility', () => {
  assert.deepEqual(seatOffer({ amSpectator: false, status: 'waiting', seatsFree: 3 }), { kind: 'none' });
  assert.deepEqual(seatOffer({ amSpectator: true, status: 'waiting', seatsFree: 2 }), { kind: 'take', now: true });
  assert.deepEqual(seatOffer({ amSpectator: true, status: 'play', seatsFree: 1 }), { kind: 'take', now: false });
  assert.deepEqual(seatOffer({ amSpectator: true, status: 'play', seatsFree: 0 }), { kind: 'full' });
  assert.deepEqual(seatOffer({ amSpectator: true, amWaiting: true, status: 'play', seatsFree: 0 }), { kind: 'waiting' });
  assert.deepEqual(seatOffer({ amSpectator: true, status: 'finished', seatsFree: 3 }), { kind: 'none' });
  assert.deepEqual(seatOffer({ amSpectator: true, status: 'waiting', dissolved: true, seatsFree: 3 }), { kind: 'none' });
  assert.equal(canTakeSeat({ amSpectator: true, status: 'waiting' }), false, 'no seatsFree known -> no button');
  assert.equal(canTakeSeat({ amSpectator: true, status: 'waiting', seatsFree: 1 }), true);
});

test('server errors are shown in Georgian, never raw', () => {
  assert.equal(geError(null), null);
  assert.ok(/ვერ მოიძებნა/.test(geError('Match not found')!));
  assert.ok(/შესვლა ვერ მოხერხდა/.test(geError('Cannot join — full or already started')!));
  assert.ok(!/[a-z]{4}/i.test(geError('some weird english')!));
  assert.equal(geError('მხოლოდ ჰოსტს შეუძლია'), 'მხოლოდ ჰოსტს შეუძლია');
});
