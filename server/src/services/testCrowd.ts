/**
 * Test accounts for the owner.
 *
 * WHAT THEY ARE: accounts called "🧪 ტესტი 01" … "🧪 ტესტი 200", made in one tap, that can react to a post or comment on it
 * when the owner asks, so a new screen can be tried with likes and comments on it without fifty phones. They are marked
 * as what they are — in their name, which everybody sees — and they never pretend to be people.
 *
 * WHAT THEY ARE NOT: they have no email and no password, nobody can sign in as one, they take no part in statistics or
 * rankings (their ids start with `bot_`, the same rule the table bots use, and they have played no games), and they
 * send nobody a notification. Only the owner can make, use or remove them.
 */
import { sql } from '../db.js';
import { getOrCreatePlayer } from './playerService.js';
import { togglePostReaction, addComment, follow } from './communityService.js';

export const MAX_TEST_ACCOUNTS = 200;
const PREFIX = 'bot_test_';
export const REACTIONS = ['🔥', '❤️', '😂', '💀', '🤝', '👑'] as const;

const idOf = (n: number) => `${PREFIX}${String(n).padStart(2, '0')}`;
const nameOf = (n: number) => `🧪 ტესტი ${String(n).padStart(2, '0')}`;

export async function testIds(): Promise<string[]> {
  const rows = await sql<{ id: string }[]>`SELECT id FROM players WHERE id LIKE 'bot\\_test\\_%' ORDER BY id`;
  return rows.map(r => r.id);
}

/** Makes accounts up to `total` (at most 200) and returns how many exist now. */
export async function ensureTestAccounts(total: number): Promise<number> {
  const want = Math.max(0, Math.min(MAX_TEST_ACCOUNTS, Math.floor(total)));
  for (let n = 1; n <= want; n++) {
    const id = idOf(n);
    await getOrCreatePlayer(id, nameOf(n));
    await sql`UPDATE players SET avatar = '🧪', username = ${nameOf(n)} WHERE id = ${id}`;
  }
  return (await testIds()).length;
}

/** Removes every test account with everything it did. */
export async function removeTestAccounts(): Promise<number> {
  const ids = await testIds();
  if (!ids.length) return 0;
  const posts = await sql<{ post_id: string }[]>`SELECT DISTINCT post_id FROM community_post_comments WHERE author_id = ANY(${ids})`;
  await sql`DELETE FROM follows WHERE follower_id = ANY(${ids})`;
  await sql`DELETE FROM community_comment_reactions WHERE player_id = ANY(${ids})`;
  await sql`DELETE FROM community_post_reactions WHERE player_id = ANY(${ids})`;
  await sql`DELETE FROM community_post_likes WHERE player_id = ANY(${ids})`.catch(() => {});
  await sql`DELETE FROM community_post_comments WHERE author_id = ANY(${ids})`;
  for (const p of posts) {
    await sql`UPDATE community_posts SET comments_count = (SELECT COUNT(*) FROM community_post_comments WHERE post_id = ${p.post_id}) WHERE id = ${p.post_id}`;
  }
  await sql`DELETE FROM players WHERE id = ANY(${ids})`;
  return ids.length;
}

function pick<T>(arr: T[], n: number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j]!, a[i]!]; }
  return a.slice(0, Math.max(0, n));
}

/** `count` test accounts that have not reacted to the post yet each react with `emoji`. */
export async function crowdReact(postId: string, count: number, emoji: string): Promise<{ done: number; reactions: Record<string, number> }> {
  if (!(REACTIONS as readonly string[]).includes(emoji)) throw new Error('Invalid reaction.');
  const [post] = await sql`SELECT id FROM community_posts WHERE id = ${postId}`;
  if (!post) throw new Error('Post not found.');
  const ids = await testIds();
  const reacted = new Set((await sql<{ player_id: string }[]>`SELECT player_id FROM community_post_reactions WHERE post_id = ${postId} AND player_id = ANY(${ids})`).map(r => r.player_id));
  const free = ids.filter(i => !reacted.has(i));
  let done = 0;
  let reactions: Record<string, number> = {};
  for (const id of pick(free, count)) {
    reactions = (await togglePostReaction(postId, id, emoji)).reactions;
    done++;
  }
  if (!done) {
    const rows = await sql<{ emoji: string; c: string }[]>`SELECT emoji, COUNT(*) AS c FROM community_post_reactions WHERE post_id = ${postId} GROUP BY emoji`;
    for (const r of rows) reactions[r.emoji] = Number(r.c);
  }
  return { done, reactions };
}

/** `count` test accounts that have not commented on the post yet each write `text` (the owner's own words). */
export async function crowdComment(postId: string, count: number, text: string): Promise<{ done: number; comments: number }> {
  const body = text.trim().slice(0, 300);
  if (!body) throw new Error('Comment cannot be empty.');
  const [post] = await sql`SELECT id FROM community_posts WHERE id = ${postId}`;
  if (!post) throw new Error('Post not found.');
  const ids = await testIds();
  const did = new Set((await sql<{ author_id: string }[]>`SELECT DISTINCT author_id FROM community_post_comments WHERE post_id = ${postId} AND author_id = ANY(${ids})`).map(r => r.author_id));
  const free = ids.filter(i => !did.has(i));
  let done = 0;
  for (const id of pick(free, count)) { await addComment(postId, id, body); done++; }
  const [{ c }] = await sql<{ c: string }[]>`SELECT comments_count::text AS c FROM community_posts WHERE id = ${postId}`;
  return { done, comments: Number(c) };
}

export interface CrowdPost { id: string; text: string; author: string; reactions: number; comments: number; createdAt: number }
export async function recentPosts(limit = 12): Promise<CrowdPost[]> {
  const rows = await sql<any[]>`
    SELECT p.id, p.content, p.created_at, p.comments_count, pl.username,
           (SELECT COUNT(*) FROM community_post_reactions r WHERE r.post_id = p.id) AS reactions
    FROM community_posts p JOIN players pl ON pl.id = p.author_id
    WHERE p.hidden = false AND p.deleted_at IS NULL AND p.is_anonymous = false
    ORDER BY p.created_at DESC LIMIT ${limit}`;
  return rows.map(r => ({
    id: r.id, text: String(r.content ?? '').slice(0, 80) || '(მედია)', author: r.username,
    reactions: Number(r.reactions), comments: Number(r.comments_count ?? 0), createdAt: Number(r.created_at),
  }));
}

export interface CrowdPerson { id: string; username: string; avatarUrl: string | null; avatar: string; testFollowers: number }

/** A player by (part of) the name, for the owner to pick — the test accounts themselves are left out. */
export async function findPeople(query: string): Promise<CrowdPerson[]> {
  const q = query.trim().slice(0, 40);
  if (q.length < 2) return [];
  const rows = await sql<any[]>`
    SELECT id, username, avatar, avatar_url,
           (SELECT COUNT(*) FROM follows f WHERE f.following_id = players.id AND f.follower_id LIKE 'bot\\_test\\_%') AS tf
    FROM players WHERE id NOT LIKE 'bot\\_%' AND LOWER(username) LIKE ${'%' + q.toLowerCase().replace(/[\\%_]/g, m => '\\' + m) + '%'}
    ORDER BY last_seen_at DESC LIMIT 8`;
  return rows.map(r => ({ id: r.id, username: r.username, avatar: r.avatar, avatarUrl: r.avatar_url ?? null, testFollowers: Number(r.tf) }));
}

/** `count` test accounts that do not follow `targetId` yet follow them. Nobody is notified. */
export async function crowdFollow(targetId: string, count: number): Promise<{ done: number; testFollowers: number }> {
  if (targetId.startsWith('bot_')) throw new Error('Pick a real player.');
  const ids = await testIds();
  const already = new Set((await sql<{ follower_id: string }[]>`SELECT follower_id FROM follows WHERE following_id = ${targetId} AND follower_id = ANY(${ids})`).map(r => r.follower_id));
  let done = 0;
  for (const id of pick(ids.filter(i => !already.has(i)), count)) { await follow(id, targetId); done++; }
  return { done, testFollowers: already.size + done };
}

/** Every test account stops following `targetId`. */
export async function crowdUnfollow(targetId: string): Promise<{ removed: number }> {
  const ids = await testIds();
  const r = await sql`DELETE FROM follows WHERE following_id = ${targetId} AND follower_id = ANY(${ids})`;
  return { removed: r.count };
}
