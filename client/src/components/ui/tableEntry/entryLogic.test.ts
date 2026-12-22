import { test } from 'node:test';
import { strict as assert } from 'assert';
import {
  mergeRooms, roomState, filterRooms, sortRooms, roomsToWatch, watchableRooms, filtersFor, defaultsOf, clampValue, buildCreateOptions, startBlock, geError, capacityPct,
  type BaseRoom, type WatchRoom, type CreateField,
} from './entryLogic';

const room = (o: Partial<BaseRoom> & { code: string }): BaseRoom => ({ id: o.code, hostName: 'H', playerCount: 2, maxPlayers: 8, status: 'waiting', ...o });
const watch = (o: Partial<BaseRoom> & { code: string; spectatorCount?: number }): WatchRoom => ({ ...room(o), spectatorCount: o.spectatorCount ?? 0 });

test('mergeRooms: private rooms are never listed, whatever list they came in on; accept() hides foreign packs', () => {
  const rooms = mergeRooms(
    [room({ code: 'PUB' }), room({ code: 'PRV', isPrivate: true }), room({ code: 'VOR' })],
    [watch({ code: 'PUB', spectatorCount: 3 }), watch({ code: 'FPR', playerCount: 8, isPrivate: true }), watch({ code: 'FUL', playerCount: 8 })],
    { accept: r => r.code !== 'VOR' },
  );
  assert.deepEqual(rooms.map(r => r.code).sort(), ['FUL', 'PUB']);
  assert.equal(rooms.find(r => r.code === 'PUB')!.spectatorCount, 3);
  assert.equal(rooms.find(r => r.code === 'FUL')!.full, true);
});

test('status rules: a game with its own words (writing / guessing) is "playing"; default lobby is waiting', () => {
  assert.equal(roomState({ full: false, status: 'writing' }), 'playing');
  assert.equal(roomState({ full: false, status: 'waiting' }), 'waiting');
  assert.equal(roomState({ full: true, status: 'waiting' }), 'full');
  assert.equal(roomState({ full: false, status: 'lobby' }, { isLobby: s => s === 'lobby' }), 'waiting');
});

const rooms = mergeRooms(
  [room({ code: 'W2', playerCount: 2 }), room({ code: 'W5', playerCount: 5 }), room({ code: 'G1', playerCount: 4, status: 'guessing' })],
  [watch({ code: 'F8', playerCount: 8 })],
);

test('filters and order are the same for every game', () => {
  assert.deepEqual(filterRooms(rooms, 'waiting').map(r => r.code).sort(), ['W2', 'W5']);
  assert.deepEqual(filterRooms(rooms, 'playing').map(r => r.code), ['G1']);
  assert.deepEqual(filterRooms(rooms, 'full').map(r => r.code), ['F8']);
  assert.deepEqual(sortRooms(rooms).map(r => r.code), ['W5', 'W2', 'G1', 'F8']);
  assert.deepEqual(filtersFor().map(f => f.id), ['all', 'waiting', 'playing', 'full']);
  assert.deepEqual(filtersFor(['waiting', 'playing']).map(f => f.id), ['all', 'waiting', 'playing']);
});

test('REGRESSION: a public lobby with ONE player is in the play list for others (and is the host\'s own room too); private is not', () => {
  const merged = mergeRooms([room({ code: 'ONE', playerCount: 1, status: 'lobby' }), room({ code: 'PRV', playerCount: 1, status: 'lobby', isPrivate: true })], [], {});
  assert.deepEqual(merged.map(r => r.code), ['ONE']);
  assert.equal(roomState(merged[0]!, { isLobby: s => s === 'lobby' }), 'waiting');
  assert.equal(filterRooms(merged, 'waiting', { isLobby: s => s === 'lobby' }).length, 1);
  assert.equal(filterRooms(merged, 'all').length, 1, 'the default chip shows it');
});

test('watch browser: every public open room — lobby and running — most useful first; finished/private/hidden are left out', () => {
  const l = roomsToWatch([watch({ code: 'L', status: 'waiting' }), watch({ code: 'A', status: 'writing', spectatorCount: 1 }), watch({ code: 'B', status: 'reveal', spectatorCount: 4 }), watch({ code: 'D', status: 'finished' }), watch({ code: 'Q', status: 'writing', isPrivate: true }), watch({ code: 'H', status: 'writing' })], { accept: r => r.code !== 'H' });
  assert.deepEqual(l.map(r => r.code), ['B', 'A', 'L']);
  const own = roomsToWatch([watch({ code: 'ONE', playerCount: 1, status: 'lobby' })], { isLobby: s => s === 'lobby', isLive: s => s === 'play' });
  assert.deepEqual(own.map(r => r.code), ['ONE'], 'a lobby with a single player can be watched');
});

test('watchableRooms: a game without a watch list still shows its open rooms to watch', () => {
  const w = watchableRooms([room({ code: 'X' }), room({ code: 'Y' })], [watch({ code: 'Y', spectatorCount: 2 })]);
  assert.deepEqual(w.map(r => r.code).sort(), ['X', 'Y']);
  assert.equal(w.find(r => r.code === 'Y')!.spectatorCount, 2);
});

test('capacity', () => {
  assert.equal(capacityPct({ playerCount: 3, maxPlayers: 8 }), 38);
  assert.equal(capacityPct({ playerCount: 9, maxPlayers: 8 }), 100);
  assert.equal(capacityPct({ playerCount: 1, maxPlayers: 0 }), 0);
});

const fields: CreateField[] = [
  { kind: 'choice', key: 'maxPlayers', label: 'x', values: [3, 6, 8], default: 8 },
  { kind: 'stepper', key: 'rounds', label: 'y', min: 1, max: 12, step: 1, default: 5 },
  { kind: 'segmented', key: 'mode', label: 'z', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], default: 'a' },
  { kind: 'toggle', key: 'hard', label: 't', default: false },
];

test('create form: defaults, and a stale or hand-made value never leaves the allowed range', () => {
  assert.deepEqual(defaultsOf(fields), { maxPlayers: 8, rounds: 5, mode: 'a', hard: false });
  assert.equal(clampValue(fields[0]!, 7), 8, 'not an offered choice -> default');
  assert.equal(clampValue(fields[1]!, 99), 12);
  assert.equal(clampValue(fields[1]!, -3), 1);
  assert.equal(clampValue(fields[1]!, NaN), 5);
  assert.equal(clampValue(fields[2]!, 'zzz'), 'a');
  assert.equal(clampValue(fields[3]!, 'yes'), false);
  assert.deepEqual(buildCreateOptions(fields, { maxPlayers: 6, rounds: 50, mode: 'b', hard: true }), { maxPlayers: 6, rounds: 12, mode: 'b', hard: true });
});

test('start rule: players, and one each per team', () => {
  assert.equal(startBlock([{}, {}, {}], { minPlayers: 3 }), null);
  assert.deepEqual(startBlock([{}, {}], { minPlayers: 3 }), { kind: 'players', missing: 1 });
  assert.deepEqual(startBlock([{ team: 0 }, { team: 0 }], { minPlayers: 2, minPerTeam: 1 }, 2), { kind: 'teams' });
  assert.equal(startBlock([{ team: 0 }, { team: 1 }], { minPlayers: 2, minPerTeam: 1 }, 2), null);
  assert.equal(startBlock([{ team: 0 }, { team: 0 }], { minPlayers: 2, minPerTeam: 1 }, 0), null, 'no teams layout -> no team rule');
});

test('server errors are shown in Georgian, never raw', () => {
  assert.equal(geError(null), null);
  assert.ok(/ვერ მოიძებნა/.test(geError('Match not found')!));
  assert.ok(!/[a-z]{4}/i.test(geError('some weird english')!));
  assert.equal(geError('მხოლოდ ჰოსტს შეუძლია'), 'მხოლოდ ჰოსტს შეუძლია');
});
