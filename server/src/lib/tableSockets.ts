import type { Server, Socket } from 'socket.io';
import {
  ServerToClientEvents, ClientToServerEvents, InterServerEvents, SocketData, ok, err,
} from '../types/index.js';
import { socketForUser } from './liveSocket.js';
import { getPlayer } from '../services/playerService.js';
import { lightAvatar } from './avatarUrl.js';
import { canDo, logKick } from '../services/moderationService.js';
import type { Who, Seat, Table } from '../services/tableKit.js';

type AppSocket = Socket<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;
type AppServer = Server<ClientToServerEvents, ServerToClientEvents, InterServerEvents, SocketData>;

/**
 * How somebody looks at a table, and whether they are staff — from their profile. A guest has no profile, so a
 * table shows them by name alone and they have no powers beyond a player's.
 */
export async function whoIsProfile(profileId: string | null | undefined): Promise<Who> {
  if (!profileId) return {};
  try {
    const p = await getPlayer(profileId);
    if (!p) return {};
    return { avatar: p.avatar, avatarUrl: lightAvatar(p.id, p.avatarUrl), frame: p.cosmetics?.equippedFrame ?? null, staff: canDo(p, 'kick') };
  } catch { return {}; }
}

/** What a game says about itself, so that what every table has the same way is registered once. */
export interface TableAdapter<M extends Table> {
  /** The game's event prefix: `lies` makes `lies:spectate`, `lies:kick`, … */
  prefix: string;
  /** The game's name, for the moderation log. */
  label: string;
  room(id: string): string;
  getMatch(id: string): M | null;
  getMatchByCode(code: string): M | null;
  /** Sit down to watch (the game decides whether this table may be watched now). */
  spectate(id: string, userId: string, socketId: string, nickname: string, who: Who): { match: M; isNew: boolean } | null;
  kick(id: string, byUserId: string, targetUserId: string): { match: M | null; target: Seat } | null;
  transferHost(id: string, byUserId: string, targetUserId: string): M | null;
  nudge(id: string, byUserId: string, targetUserId: string): { from: string; to: Seat } | 'cooldown' | null;
  listWatchable(): unknown[];
  /** One viewer's version of the table. */
  stateFor(m: M, viewerUserId: string): unknown;
  /** Everybody at the table, players and watchers, is sent their own version of it. */
  broadcast(io: AppServer, id: string): void;
  /** After anything that changed who is at a table: the clocks, everyone's screen, and the open list. */
  settle(io: AppServer, id: string, m: M | null): void;
  /** One table at a time: stand them up from wherever else they were. */
  leaveOther(io: AppServer, socket: AppSocket, keepMatchId?: string): void;
  /** What a new watcher is sent at once besides the state (a drawing so far). */
  onWatch?(socket: AppSocket, m: M): void;
}

const userId = (s: AppSocket): string => s.data.profileId ?? s.id;

/**
 * Watching a table, removing somebody from it, handing it over, and waking somebody up — the events every table
 * game answers the same way (`<prefix>:spectate`, `:watch_list`, `:kick`, `:transfer_host`, `:nudge`). The game
 * still answers its own (create, join, leave, start, …) and sends its own states.
 */
export function registerTableExtras<M extends Table>(io: AppServer, socket: AppSocket, a: TableAdapter<M>): void {
  const uid = () => userId(socket);
  const on = (event: string, handler: (data: any, cb: (r: any) => void) => void | Promise<void>) =>
    socket.on(`${a.prefix}:${event}` as any, (data: any, cb: unknown) => {
      // A client with nothing to say sends the acknowledgement alone.
      const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
      const reply = typeof ack === 'function' ? (ack as (r: any) => void) : () => {};
      try { const r = handler(payload, reply); if (r && typeof (r as Promise<void>).catch === 'function') (r as Promise<void>).catch(e => reply(err(e?.message ?? 'error'))); }
      catch (e: any) { reply(err(e?.message ?? 'error')); }
    });

  /** Tables that can be watched — asked for when the watch screen opens, not pushed to everyone. */
  on('watch_list', (_data, cb) => cb(ok(a.listWatchable())));

  /**
   * Sit down to watch. The same code as joining, but nobody takes a seat: the watcher gets the screen and (through
   * the voice room) the sound, and the players are told someone is looking.
   */
  on('spectate', async (data: { code?: string; nickname?: string }, cb) => {
    const code = String(data?.code ?? '').trim().toUpperCase();
    const nickname = String(data?.nickname ?? 'Viewer').trim().slice(0, 24) || 'Viewer';
    const m = a.getMatchByCode(code);
    if (!m) return cb(err('Match not found'));
    a.leaveOther(io, socket, m.id);
    const res = a.spectate(m.id, uid(), socket.id, nickname, await whoIsProfile(socket.data.profileId));
    if (!res) return cb(err('Cannot watch this table'));
    socket.join(a.room(m.id));
    if (res.isNew) a.broadcast(io, m.id);
    a.onWatch?.(socket, res.match);
    cb(ok(a.stateFor(res.match, uid())));
  });

  /** Remove someone from the table: the host may, and so may staff (a moderator or admin at the table). */
  on('kick', (data: { matchId?: string; targetUserId?: string }, cb) => {
    const matchId = String(data?.matchId);
    const before = a.getMatch(matchId);
    const asHost = before?.hostId === uid();
    const actorName = before?.players.find(p => p.userId === uid())?.nickname ?? before?.spectators.find(s => s.userId === uid())?.nickname ?? 'Staff';
    const res = a.kick(matchId, uid(), String(data?.targetUserId));
    if (!res) return cb(err('Cannot remove them'));
    const gone = socketForUser(io, res.target.userId, res.target.socketId);
    gone?.emit(`${a.prefix}:kicked` as any, { by: asHost ? 'host' : 'staff' });
    gone?.leave(a.room(matchId));
    // Staff acting on a table they do not run leave a trace in the moderation log, like a kick anywhere else.
    if (!asHost) void logKick(uid(), actorName, res.target.userId, res.target.nickname, matchId, `${a.label} — removed from the table`).catch(() => {});
    a.settle(io, matchId, res.match);
    cb(ok(null));
  });

  /** The host hands the table to another player. The open list shows the new host's name from then on. */
  on('transfer_host', (data: { matchId?: string; targetUserId?: string }, cb) => {
    const m = a.transferHost(String(data?.matchId), uid(), String(data?.targetUserId));
    if (!m) return cb(err('Cannot hand over the table'));
    a.settle(io, m.id, m);
    cb(ok(null));
  });

  /** "Wake up": a sound and a buzz on another player's phone. Rate-limited per pair. */
  on('nudge', (data: { matchId?: string; targetUserId?: string }, cb) => {
    const r = a.nudge(String(data?.matchId), uid(), String(data?.targetUserId));
    if (r === null) return cb(err('Cannot wake them'));
    if (r === 'cooldown') return cb(err('cooldown'));
    socketForUser(io, r.to.userId, r.to.socketId)?.emit(`${a.prefix}:nudged` as any, { from: r.from });
    cb(ok(null));
  });
}
