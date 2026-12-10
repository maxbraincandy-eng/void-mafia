import { ok, err } from './types/index.js';
import { isOwner } from './services/testBots.js';
import { testIds, ensureTestAccounts, removeTestAccounts, crowdReact, crowdComment, recentPosts, findPeople, crowdFollow, crowdUnfollow, MAX_TEST_ACCOUNTS, REACTIONS } from './services/testCrowd.js';
function unpack(a, b) {
    if (typeof a === 'function')
        return [{}, a];
    return [(a ?? {}), typeof b === 'function' ? b : () => { }];
}
async function findPeopleById(id) { const { sql } = await import('./db.js'); const [p] = await sql `SELECT username FROM players WHERE id = ${id}`; return p ? findPeople(p.username) : []; }
const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));
export function registerCrowdHandlers(io, socket) {
    const on = socket.on.bind(socket);
    // Every call is checked against the profile on the socket, never against anything the client sent.
    const guard = (fn) => async (a, b) => {
        const [d, ack] = unpack(a, b);
        try {
            if (!(await isOwner(socket.data.profileId))) {
                ack(err('Unauthorized.'));
                return;
            }
            ack(ok(await fn(d)));
        }
        catch (e) {
            ack(err(e?.message ?? 'Failed.'));
        }
    };
    const status = async () => ({ count: (await testIds()).length, max: MAX_TEST_ACCOUNTS, reactions: [...REACTIONS], posts: await recentPosts(12) });
    on('crowd:status', guard(status));
    on('crowd:create', guard(async (d) => { await ensureTestAccounts(num(d.total, 1, MAX_TEST_ACCOUNTS)); return status(); }));
    on('crowd:remove_all', guard(async () => { await removeTestAccounts(); return status(); }));
    on('crowd:react', guard(async (d) => {
        const r = await crowdReact(String(d.postId ?? ''), num(d.count, 1, MAX_TEST_ACCOUNTS), String(d.emoji ?? '❤️'));
        io.emit('community:post_reacted', { postId: String(d.postId), reactions: r.reactions, myReaction: null });
        return { ...r, ...(await status()) };
    }));
    on('crowd:comment', guard(async (d) => {
        const r = await crowdComment(String(d.postId ?? ''), num(d.count, 1, MAX_TEST_ACCOUNTS), String(d.text ?? ''));
        return { ...r, ...(await status()) };
    }));
    on('crowd:find', guard(async (d) => ({ people: await findPeople(String(d.query ?? '')) })));
    on('crowd:follow', guard(async (d) => {
        const r = await crowdFollow(String(d.playerId ?? ''), num(d.count, 1, MAX_TEST_ACCOUNTS));
        return { ...r, people: await findPeopleById(String(d.playerId)) };
    }));
    on('crowd:unfollow', guard(async (d) => {
        const r = await crowdUnfollow(String(d.playerId ?? ''));
        return { ...r, people: await findPeopleById(String(d.playerId)) };
    }));
}
//# sourceMappingURL=crowd.js.map