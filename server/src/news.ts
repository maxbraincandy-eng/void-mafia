/** The official account's socket events: who may label a post, the strip at the top of the feed, the subscription. */
import { Server, Socket } from 'socket.io';
import { ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err } from './types/index.js';
import { canLabel, latestOfficial, setSubscribed, subscribed, setOfficial, officialIds } from './services/officialNews.js';
import { isOwner } from './services/testBots.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type Ack = (r: unknown) => void;

function unpack<T extends object>(a: unknown, b: unknown): [T, Ack] {
  if (typeof a === 'function') return [{} as T, a as Ack];
  return [(a ?? {}) as T, typeof b === 'function' ? (b as Ack) : () => {}];
}

export function registerNewsHandlers(_io: AppServer, socket: AppSocket): void {
  const on = socket.on.bind(socket) as (ev: string, fn: (a: unknown, b?: unknown) => void) => void;
  const me = () => socket.data.profileId as string | undefined;

  // What I may do and whether I get the pushes.
  on('news:me', async (a, b) => {
    const [, ack] = unpack<object>(a, b);
    try {
      const id = me();
      if (!id) { ack(ok({ canLabel: false, subscribed: false })); return; }
      ack(ok({ canLabel: await canLabel(id), subscribed: await subscribed(id) }));
    } catch (e: any) { ack(err(e?.message ?? 'Failed.')); }
  });

  // The strip at the top of the feed: the newest official posts. Anybody, signed in or not, may read them.
  on('news:strip', async (a, b) => {
    const [, ack] = unpack<object>(a, b);
    try {
      const id = me();
      // the strip carries the bell's state too, so the page asks once, not twice
      ack(ok({ items: await latestOfficial(3, 14), subscribed: id ? await subscribed(id) : false }));
    }
    catch (e: any) { ack(err(e?.message ?? 'Failed.')); }
  });

  on('news:subscribe', async (a, b) => {
    const [d, ack] = unpack<{ on?: boolean }>(a, b);
    try {
      const id = me();
      if (!id) { ack(err('Not authenticated.')); return; }
      ack(ok({ subscribed: await setSubscribed(id, Boolean(d.on)) }));
    } catch (e: any) { ack(err(e?.message ?? 'Failed.')); }
  });

  // Owner only: add or remove an official account by its exact username.
  on('news:official_set', async (a, b) => {
    const [d, ack] = unpack<{ username?: string; on?: boolean }>(a, b);
    try {
      if (!(await isOwner(me()))) { ack(err('Unauthorized.')); return; }
      const name = String(d.username ?? '').trim();
      if (!name) { ack(err('Username required.')); return; }
      const id = await setOfficial(name, d.on !== false);
      if (!id) { ack(err('No such player.')); return; }
      ack(ok({ officials: [...(await officialIds())].length }));
    } catch (e: any) { ack(err(e?.message ?? 'Failed.')); }
  });
}
