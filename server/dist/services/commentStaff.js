/** An admin or the owner removes somebody else's comment — with the replies under it, and its reactions. */
import { sql } from '../db.js';
export async function deleteCommentAsStaff(commentId) {
    const [c] = await sql `SELECT post_id, author_id FROM community_post_comments WHERE id = ${commentId}`;
    if (!c)
        return null;
    // replies hang under a root comment (one level of threading), so they go with it
    const ids = [commentId, ...(await sql `SELECT id FROM community_post_comments WHERE parent_id = ${commentId}`).map(r => r.id)];
    await sql `DELETE FROM community_comment_reactions WHERE comment_id = ANY(${ids})`;
    await sql `DELETE FROM community_post_comments WHERE id = ANY(${ids})`;
    await sql `UPDATE community_posts SET comments_count = (SELECT COUNT(*) FROM community_post_comments WHERE post_id = ${c.post_id}) WHERE id = ${c.post_id}`;
    return { postId: c.post_id, authorId: c.author_id };
}
//# sourceMappingURL=commentStaff.js.map