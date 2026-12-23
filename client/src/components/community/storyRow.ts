/** The one row on top of the feed: each story author once, then the online friends who have no story. */
export function storyRow<G extends { authorId: string }, F extends { profileId: string; presence?: unknown }>(groups: G[], friends: F[]) {
  const byId = new Map(friends.map(f => [f.profileId, f]));
  const authors = new Set(groups.map(g => g.authorId));
  return {
    stories: groups.map((group, index) => ({ group, index, friend: byId.get(group.authorId) })),
    // Friends who are doing something joinable come first.
    online: friends.filter(f => !authors.has(f.profileId)).sort((a, b) => (b.presence ? 1 : 0) - (a.presence ? 1 : 0)),
  };
}
