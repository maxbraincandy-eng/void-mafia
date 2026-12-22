import { test } from 'node:test';
import { strict as assert } from 'assert';
import { noteList, getLiveCounts } from '../gamesLive.js';

const io = { sockets: { adapter: { rooms: new Map<string, Set<string>>([['auc:t1', new Set(['s1'])]]) } } } as any;

test('hub: a public waiting room with a human counts as an open table (1 player is enough); a running game does not', () => {
  noteList('auc:list_update', [{ status: 'lobby', playerCount: 1 }, { status: 'play', playerCount: 4 }, { status: 'play', playerCount: 0 }]);
  assert.equal(getLiveCounts(io).open?.auc, 1);
  noteList('spy:list_update', [{ status: 'waiting', playerCount: 2 }]);
  assert.equal(getLiveCounts(io).open?.spyfall, 1, 'the list event name maps onto the hub prefix');
  noteList('auc:list_update', []);
  assert.equal(getLiveCounts(io).open?.auc, undefined);
});
