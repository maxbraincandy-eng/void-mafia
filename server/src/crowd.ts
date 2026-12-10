/** The owner's test accounts: make them, use them on a post, remove them. Nobody else can reach any of it. */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err } from './types/index.js';
import { isOwner } from './services/testBots.js';
import { testIds, ensureTestAccounts, removeTestAccounts, crowdReact, crowdComment, recentPosts, findPeople, crowdFollow, crowdUnfollow, MAX_TEST_ACCOUNTS, REACTIONS } from './services/testCrowd.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}
async function findPeopleById(id: string) { const { sql } = await import('./db.js'); const [p] = await sql<{ username: string }[]>`SELECT username FROM players WHERE id = ${id}`; return p ? findPeople(p.username) : []; }
const num = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.floor(Number(v) || 0)));

export function registerCrowdHandlers(io: AppServer, socket: AppSocket): void {
  const on = socket.on.bind(socket) as (ev: string, fn: (a: unknown, b?: unknown) => void) => void;
  // Every call is checked against the profile on the socket, never against anything the client sent.
  const guard = (fn: (d: any) => Promise<unknown>) => async (a: unknown, b?: unknown) => {
    const [d, ack] = unpack<any>(a, b);
    try {
      if (!(await isOwner(socket.data.profileId))) { ack(err('Unauthorized.')); return; }
      ack(ok(await fn(d)));
    } catch (e: any) { ack(err(e?.message ?? 'Failed.')); }
  };

  const status = async () => ({ count: (await testIds()).length, max: MAX_TEST_ACCOUNTS, reactions: [...REACTIONS], posts: await recentPosts(12) });

  on('crowd:status', guard(status));
  on('crowd:create', guard(async d => { await ensureTestAccounts(num(d.total, 1, MAX_TEST_ACCOUNTS)); return status(); }));
  on('crowd:remove_all', guard(async () => { await removeTestAccounts(); return status(); }));
  on('crowd:react', guard(async d => {
    const r = await crowdReact(String(d.postId ?? ''), num(d.count, 1, MAX_TEST_ACCOUNTS), String(d.emoji ?? '❤️'));
    io.emit('community:post_reacted', { postId: String(d.postId), reactions: r.reactions, myReaction: null });
    return { ...r, ...(await status()) };
  }));
  on('crowd:comment', guard(async d => {
    const r = await crowdComment(String(d.postId ?? ''), num(d.count, 1, MAX_TEST_ACCOUNTS), String(d.text ?? ''));
    return { ...r, ...(await status()) };
  }));
  on('crowd:find', guard(async d => ({ people: await findPeople(String(d.query ?? '')) })));
  on('crowd:follow', guard(async d => {
    const r = await crowdFollow(String(d.playerId ?? ''), num(d.count, 1, MAX_TEST_ACCOUNTS));
    return { ...r, people: await findPeopleById(String(d.playerId)) };
  }));
  on('crowd:unfollow', guard(async d => {
    const r = await crowdUnfollow(String(d.playerId ?? ''));
    return { ...r, people: await findPeopleById(String(d.playerId)) };
  }));
}
