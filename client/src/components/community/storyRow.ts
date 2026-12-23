/**
 * The band on top of the feed, in two clearly separate groups: stories (my own tile first, which is also where a story is
 * added) and the friends who are only online. Nobody appears twice.
 */
export function storyRow<G extends { authorId: string }, F extends { profileId: string; presence?: unknown }>(groups: G[], friends: F[], myId: string | undefined) {
  const byId = new Map(friends.map(f => [f.profileId, f]));
  const authors = new Set(groups.map(g => g.authorId));
  const all = groups.map((group, index) => ({ group, index, friend: byId.get(group.authorId) }));
  return {
    mine: all.find(s => s.group.authorId === myId),
    stories: all.filter(s => s.group.authorId !== myId),
    // Friends who are doing something joinable come first.
    online: friends.filter(f => f.profileId !== myId && !authors.has(f.profileId)).sort((a, b) => (b.presence ? 1 : 0) - (a.presence ? 1 : 0)),
  };
}
