import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyRow } from './storyRow.ts';

const friends = [{ profileId: 'b' }, { profileId: 'a' }, { profileId: 'me' }, { profileId: 'c', presence: { code: 'X' } }];

test('my story lives in my own tile, and nobody appears twice', () => {
  const r = storyRow([{ authorId: 'a' }, { authorId: 'me' }], friends, 'me');
  assert.equal(r.mine?.index, 1);
  assert.deepEqual(r.stories.map(s => [s.group.authorId, s.index, s.friend?.profileId]), [['a', 0, 'a']]);
  assert.deepEqual(r.online.map(f => f.profileId), ['c', 'b']);
});

test('without a story of my own my tile only adds', () => {
  assert.equal(storyRow([{ authorId: 'a' }], friends, 'me').mine, undefined);
});
