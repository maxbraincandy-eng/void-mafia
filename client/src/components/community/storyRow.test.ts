import { test } from 'node:test';
import assert from 'node:assert/strict';
import { storyRow } from './storyRow.ts';

test('a friend with a story appears once, keeping the story order; joinable friends lead the rest', () => {
  const groups = [{ authorId: 'me' }, { authorId: 'a' }];
  const friends = [{ profileId: 'b' }, { profileId: 'a' }, { profileId: 'c', presence: { code: 'X' } }];
  const r = storyRow(groups, friends);
  assert.deepEqual(r.stories.map(s => [s.group.authorId, s.index, s.friend?.profileId]), [['me', 0, undefined], ['a', 1, 'a']]);
  assert.deepEqual(r.online.map(f => f.profileId), ['c', 'b']);
});
