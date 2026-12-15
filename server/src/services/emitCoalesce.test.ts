import { test } from 'node:test';
import { strict as assert } from 'assert';
import { coalesceEmit, isListEvent } from '../lib/emitCoalesce.js';

test('list/online messages that follow each other become one, the latest content; other events go straight through', async () => {
  const sent: Array<[string, unknown[]]> = [];
  const emit = coalesceEmit((e, ...a) => { sent.push([e, a]); return true; }, isListEvent, 20);
  emit('trust:list_update', [1]); emit('trust:list_update', [1, 2]); emit('trust:list_update', [1, 2, 3]);
  emit('online:count', { count: 5 }); emit('online:count', { count: 6 });
  emit('game:vote', 'now');
  assert.deepEqual(sent, [['game:vote', ['now']]]);
  await new Promise(r => setTimeout(r, 60));
  assert.deepEqual(sent.slice(1).map(([e]) => e).sort(), ['online:count', 'trust:list_update']);
  assert.deepEqual(sent.find(([e]) => e === 'trust:list_update')![1], [[1, 2, 3]]);
  assert.deepEqual(sent.find(([e]) => e === 'online:count')![1], [{ count: 6 }]);
  // a later burst is a new message
  emit('online:count', { count: 7 }); await new Promise(r => setTimeout(r, 60));
  assert.equal(sent.filter(([e]) => e === 'online:count').length, 2);
});
