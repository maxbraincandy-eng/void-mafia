/**
 * The official account ("Void - News") and what makes its posts look different from anybody's.
 *
 * Who is official is a short list kept in the database (`official_accounts`), never a guess from a name: a name is
 * something anybody can type, and a frame that says "official" is worth nothing if it can be had by registering
 * "Void-News". The list starts with the one account whose name is exactly "Void - News" (only if that is one account),
 * and the owner can change it with `news:official_set`.
 *
 * A post by an official account — or any post carrying a kind, which only an official account or the owner can give —
 * is an official post: the card gets its frame, its bar and its label. The kind is one of five fixed words.
 */
import { sql } from '../db.js';
import { sendPushToUser } from '../pushService.js';
export const NEWS_KINDS = ['news', 'tech', 'event', 'important', 'update'];
export function cleanKind(raw) {
    return typeof raw === 'string' && NEWS_KINDS.includes(raw) ? raw : null;
}
let schemaReady = null;
export function ensureNewsSchema() {
    if (!schemaReady) {
        schemaReady = (async () => {
            await sql `ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS news_kind TEXT`;
            await sql `CREATE TABLE IF NOT EXISTS official_accounts (player_id TEXT PRIMARY KEY, created_at BIGINT NOT NULL)`;
            await sql `CREATE TABLE IF NOT EXISTS news_subscribers (player_id TEXT PRIMARY KEY, created_at BIGINT NOT NULL)`;
            // First run only: the account that is exactly "Void - News" (a dash of any kind, any case), and only if there is one.
            const [{ n }] = await sql `SELECT COUNT(*)::text AS n FROM official_accounts`;
            if (Number(n) === 0) {
                const rows = await sql `
          SELECT id FROM players
          WHERE regexp_replace(lower(username), '[–—‑‐−]', '-', 'g') = 'void - news'`;
                if (rows.length === 1) {
                    await sql `INSERT INTO official_accounts (player_id, created_at) VALUES (${rows[0].id}, ${Date.now()}) ON CONFLICT DO NOTHING`;
                }
            }
        })().catch(e => { schemaReady = null; throw e; });
    }
    return schemaReady;
}
let cache = null;
export async function officialIds() {
    if (cache && Date.now() - cache.at < 60000)
        return cache.ids;
    await ensureNewsSchema();
    const rows = await sql `SELECT player_id FROM official_accounts`;
    cache = { at: Date.now(), ids: new Set(rows.map(r => r.player_id)) };
    return cache.ids;
}
export function forgetOfficialIds() { cache = null; }
async function isOwnerId(id) {
    const [r] = await sql `SELECT moderator_level FROM players WHERE id = ${id}`;
    return r?.moderator_level === 'owner';
}
/** An official post: its author is on the list, or it carries a kind. Anonymous posts never are. */
export async function isOfficialPost(row) {
    if (row?.is_anonymous)
        return false;
    if (cleanKind(row?.news_kind))
        return true;
    return (await officialIds()).has(String(row?.author_id ?? ''));
}
/** Adds `official` and `newsKind` to a built post — kept here so the post builder only has to call one function. */
export async function withOfficial(post, row) {
    let official = false;
    try {
        official = await isOfficialPost(row);
    }
    catch { /* the post is shown as an ordinary one */ }
    return { ...post, official, newsKind: official ? cleanKind(row?.news_kind) : null };
}
/** Gives a new post its kind — only if the author may (an official account or the owner). */
export async function applyNewsKind(postId, authorId, raw) {
    const kind = cleanKind(raw);
    if (!kind)
        return;
    if (!(await officialIds()).has(authorId) && !(await isOwnerId(authorId)))
        return;
    await sql `UPDATE community_posts SET news_kind = ${kind} WHERE id = ${postId}`;
}
export async function canLabel(playerId) {
    return (await officialIds()).has(playerId) || await isOwnerId(playerId);
}
export const KIND_PUSH = {
    news: '🆕 სიახლე', tech: '🔧 ტექნიკური', event: '🎉 ივენთი', important: '⚠️ მნიშვნელოვანი', update: '🚀 განახლება',
};
export async function subscribed(playerId) {
    await ensureNewsSchema();
    const r = await sql `SELECT 1 FROM news_subscribers WHERE player_id = ${playerId}`;
    return r.length > 0;
}
export async function setSubscribed(playerId, on) {
    await ensureNewsSchema();
    if (on)
        await sql `INSERT INTO news_subscribers (player_id, created_at) VALUES (${playerId}, ${Date.now()}) ON CONFLICT DO NOTHING`;
    else
        await sql `DELETE FROM news_subscribers WHERE player_id = ${playerId}`;
    return on;
}
export async function subscriberIds() {
    await ensureNewsSchema();
    return (await sql `SELECT player_id FROM news_subscribers`).map(r => r.player_id);
}
/** The latest official posts anybody can see (public, not hidden, not deleted), newest first. */
export async function latestOfficial(limit = 3, days = 14) {
    await ensureNewsSchema();
    const ids = [...(await officialIds())];
    const since = Date.now() - days * 86400000;
    const byOfficial = ids.length ? sql `author_id IN ${sql(ids)}` : sql `false`;
    const rows = await sql `
    SELECT id, news_kind, content, created_at, is_pinned, (image_url IS NOT NULL OR image_urls IS NOT NULL OR gif_url IS NOT NULL OR video_url IS NOT NULL OR audio_url IS NOT NULL) AS has_media
    FROM community_posts
    WHERE hidden = false AND deleted_at IS NULL AND is_anonymous = false AND visibility = 'public' AND created_at > ${since}
      AND (news_kind IS NOT NULL OR ${byOfficial})
    ORDER BY is_pinned DESC, created_at DESC LIMIT ${limit}`;
    return rows.map(r => ({
        id: r.id, kind: cleanKind(r.news_kind), text: String(r.content ?? '').slice(0, 400),
        createdAt: Number(r.created_at), pinned: Boolean(r.is_pinned), hasMedia: Boolean(r.has_media),
    }));
}
export async function setOfficial(username, on) {
    await ensureNewsSchema();
    const [p] = await sql `SELECT id FROM players WHERE lower(username) = ${username.trim().toLowerCase()} LIMIT 1`;
    if (!p)
        return null;
    if (on)
        await sql `INSERT INTO official_accounts (player_id, created_at) VALUES (${p.id}, ${Date.now()}) ON CONFLICT DO NOTHING`;
    else
        await sql `DELETE FROM official_accounts WHERE player_id = ${p.id}`;
    forgetOfficialIds();
    return p.id;
}
/** A new official post: everybody who asked for it gets a push and a line in their notifications (never the author). */
export async function announceOfficialPost(post) {
    if (!post.official)
        return 0;
    const ids = (await subscriberIds()).filter(id => id !== post.authorId);
    if (!ids.length)
        return 0;
    const title = `📣 Void News${post.newsKind ? ' · ' + KIND_PUSH[post.newsKind] : ''}`;
    const body = String(post.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 110) || 'ახალი ოფიციალური პოსტი';
    const { createNotification } = await import('./communityService.js');
    for (const id of ids) {
        await createNotification(id, 'void_news', title, body, null, { postId: post.id }).catch(() => { });
        sendPushToUser(id, { title, body, tag: 'void-news' }).catch(() => { });
    }
    return ids.length;
}
//# sourceMappingURL=officialNews.js.map