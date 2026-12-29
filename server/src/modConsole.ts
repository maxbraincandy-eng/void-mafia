/**
 * The full moderator panel's two reads (events registered in modQuick.ts, behind its staff gate):
 *  - liveBoard:  who is online (by name) and every running table of every game;
 *  - playerCard: what the player card shows beside mod:get_player_detail.
 *
 * Stealth: a hidden person is left out of everything anybody else is shown. Closed (private) rooms and tables of every
 * game are shown to the owner only; other staff just see that somebody is "at a private table".
 */
import type { Server } from 'socket.io';
import { sql } from './db.js';
import { canDo, logVisibility } from './services/moderationService.js';
import { getOnlineProfileIds, isOnlineRaw, getPlayerStatus } from './services/friendService.js';
import { getAllRooms, isPrivateRoom } from './services/roomService.js';
import { listMatchesForMod } from './services/sxvaMafiaService.js';
import { GAME_ROOM_PREFIXES, GAME_TITLES } from './gamesLive.js';
import { privateSocketRooms } from './ownerRooms.js';
import { hiddenOnlineFrom, hiddenAtTableFrom } from './lib/stealth.js';
import { cleanText } from './services/modQuickCore.js';
import type { PlayerProfile } from './types/index.js';

type AnyServer = Server<any, any, any, any>;

export interface BoardPerson { profileId: string | null; name: string; seat: number | null; watching: boolean; connected: boolean }
export interface BoardTable {
  key: string; kind: 'classic' | 'hosted' | 'table'; game: string; title: string; emoji: string;
  /** Only classic and hosted tables can be acted on as a table (mod:* room events). */
  roomId: string | null; code: string | null; phase: string | null; paused: boolean; private: boolean;
  host?: string | null; day?: number | null;
  count: number; people: BoardPerson[];
}
export interface BoardOnline { id: string; username: string; publicId: number | null; level: number; avatarUrl: string | null; modLevel: string | null; where: string | null }

const PREFIXES = new Set<string>([...GAME_ROOM_PREFIXES, 'poker']);
PREFIXES.delete('xm'); // hosted mafia comes from its own service, with seats

function tables(io: AnyServer, viewerId: string, owner: boolean): BoardTable[] {
  const hidden = (pid: string | null | undefined) => !!pid && hiddenAtTableFrom(pid, viewerId);
  const out: BoardTable[] = [];
  const push = (t: Omit<BoardTable, 'count'>) => { if (t.people.length) out.push({ ...t, count: t.people.filter(p => !p.watching).length }); };

  // Closed rooms are the owner's alone: nobody else is shown them at all.
  for (const room of getAllRooms()) {
    if (!owner && isPrivateRoom(room)) continue;
    push({
      key: `mafia:${room.id}`, kind: 'classic', game: 'mafia', ...GAME_TITLES.mafia!,
      roomId: room.id, code: room.code, phase: room.phase, paused: !!room.isPaused, private: isPrivateRoom(room), day: room.day,
      host: [...room.players.values()].find(p => p.id === room.hostId && !hidden(p.profileId))?.name ?? null,
      people: [...room.players.values()].filter(p => !hidden(p.profileId)).map(p => ({
        profileId: p.profileId ?? null, name: p.name, seat: p.isSpectator ? null : p.seat ?? null, watching: !!p.isSpectator, connected: p.isConnected,
      })),
    });
  }
  for (const h of listMatchesForMod()) {
    if (!owner && h.isPrivate) continue;
    push({
      key: `xm:${h.id}`, kind: 'hosted', game: 'xm', ...GAME_TITLES.xm!,
      roomId: h.id, code: h.code, phase: h.phase, paused: false, private: h.isPrivate, day: h.round,
      host: h.players.some(p => p.name === h.hostName && hidden(p.profileId)) ? null : h.hostName,
      people: h.players.filter(p => !hidden(p.profileId)).map(p => ({ profileId: p.profileId, name: p.name, seat: p.seat, watching: false, connected: p.isConnected })),
    });
  }

  // Every other game: its table is a socket.io room `<game>:<id>` (watchers in `<game>:<id>:w`).
  const priv = privateSocketRooms(io);
  const found = new Map<string, { prefix: string; isPrivate: boolean; people: Map<string, BoardPerson> }>();
  for (const [name, sids] of io.sockets.adapter.rooms) {
    const m = /^([a-z]+):([^:]+)(:.*)?$/.exec(name);
    if (!m || !PREFIXES.has(m[1]!)) continue;
    const base = `${m[1]}:${m[2]}`;
    let t = found.get(base);
    if (!t) found.set(base, t = { prefix: m[1]!, isPrivate: priv.has(base), people: new Map() });
    for (const sid of sids) {
      const pid = io.sockets.sockets.get(sid)?.data?.profileId as string | undefined;
      if (!pid || hidden(pid)) continue;
      const watching = m[3] === ':w';
      const before = t.people.get(pid);
      t.people.set(pid, { profileId: pid, name: '', seat: null, watching: before ? before.watching && watching : watching, connected: true });
    }
  }
  for (const [base, t] of found) {
    const meta = GAME_TITLES[t.prefix] ?? (t.prefix === 'poker' ? { title: 'პოკერი', emoji: '♠️' } : { title: t.prefix, emoji: '🎮' });
    const people = [...t.people.values()];
    if (!people.length || (t.isPrivate && !owner)) continue;
    out.push({
      key: base, kind: 'table', game: t.prefix, ...meta, roomId: null, code: null, phase: null, paused: false, private: t.isPrivate,
      count: people.filter(p => !p.watching).length, people,
    });
  }
  return out;
}

/** Where each listed person is, in words ("მაფია · AB12CD", "ჯოკერი", "პირად მაგიდაზე"). */
function whereOf(list: BoardTable[], all: Map<string, string[]>): Map<string, string> {
  const where = new Map<string, string>();
  for (const t of list) {
    const label = t.code ? `${t.title} · ${t.code}` : t.title;
    for (const p of t.people) if (p.profileId) where.set(p.profileId, p.watching ? `${label} (უყურებს)` : label);
  }
  for (const [pid, rooms] of all) if (!where.has(pid) && rooms.length) where.set(pid, 'პირად მაგიდაზე');
  return where;
}

/** People at private tables whose names are withheld: they still read as "at a private table". */
function atPrivate(io: AnyServer, viewerId: string, owner: boolean): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (owner) return out;
  for (const base of privateSocketRooms(io)) {
    for (const suffix of ['', ':w']) {
      for (const sid of io.sockets.adapter.rooms.get(base + suffix) ?? []) {
        const pid = io.sockets.sockets.get(sid)?.data?.profileId as string | undefined;
        if (pid && !hiddenAtTableFrom(pid, viewerId)) out.set(pid, [base]);
      }
    }
  }
  return out;
}

export async function liveBoard(io: AnyServer, me: PlayerProfile): Promise<{ online: BoardOnline[]; onlineTotal: number; tables: BoardTable[] }> {
  const owner = me.moderatorLevel === 'owner';
  const list = tables(io, me.id, owner);
  const onlineIds = new Set(getOnlineProfileIds()); // already leaves hidden people out
  if (isOnlineRaw(me.id)) onlineIds.add(me.id);
  const seatIds = list.flatMap(t => t.people.flatMap(p => (p.profileId ? [p.profileId] : [])));
  const ids = [...new Set([...onlineIds, ...seatIds])].slice(0, 600);
  const rows = ids.length ? await sql`SELECT id, username, public_id, level, avatar_url, moderator_level FROM players WHERE id IN ${sql(ids)}` as unknown as any[] : [];
  const byId = new Map(rows.map(r => [String(r.id), r]));
  for (const t of list) for (const p of t.people) if (!p.name) p.name = String(byId.get(p.profileId!)?.username ?? 'სტუმარი');

  const where = whereOf(list, atPrivate(io, me.id, owner));
  const online: BoardOnline[] = rows.filter(r => onlineIds.has(String(r.id))).map(r => {
    const id = String(r.id);
    return {
      id, username: String(r.username), publicId: r.public_id != null ? Number(r.public_id) : null, level: Number(r.level ?? 1),
      avatarUrl: r.avatar_url ?? null, modLevel: r.moderator_level ?? null,
      where: where.get(id) ?? (getPlayerStatus(id) === 'in_lounge' ? 'სივრცეში' : null),
    };
  }).sort((a, b) => Number(!!b.where) - Number(!!a.where) || a.username.localeCompare(b.username)).slice(0, 200);
  list.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
  return { online, onlineTotal: onlineIds.size, tables: list.slice(0, 100) };
}

export async function playerCard(io: AnyServer, me: PlayerProfile, targetId: string) {
  const owner = me.moderatorLevel === 'owner';
  const online = isOnlineRaw(targetId) && !hiddenOnlineFrom(targetId, me.id);
  let where: string | null = null;
  let roomKey: string | null = null;
  if (online) {
    const list = tables(io, me.id, owner);
    roomKey = list.find(t => t.people.some(p => p.profileId === targetId))?.key ?? null;
    where = whereOf(list, atPrivate(io, me.id, owner)).get(targetId)
      ?? (getPlayerStatus(targetId) === 'in_lounge' ? 'სივრცეში' : null);
  }
  const [reports, history] = await Promise.all([
    sql`SELECT id, reporter_name, reason, details, status, created_at FROM reports
        WHERE reported_id = ${targetId} ORDER BY created_at DESC LIMIT 15` as unknown as Promise<any[]>,
    // The log itself is admin+ (view_logs): a lower level does not get it through the card either.
    canDo(me, 'view_logs')
      ? sql`SELECT id, action_type, moderator_name, reason, duration, created_at FROM mod_logs
            WHERE target_player_id = ${targetId} AND ${logVisibility(owner)} ORDER BY created_at DESC LIMIT 40` as unknown as Promise<any[]>
      : Promise.resolve(null),
  ]);
  return {
    online, where, roomKey,
    reports: reports.map(r => ({ id: String(r.id), reporterName: String(r.reporter_name), reason: String(r.reason), details: cleanText(r.details, 200), status: String(r.status), at: Number(r.created_at) })),
    history: history && history.map(r => ({ id: String(r.id), action: String(r.action_type), by: String(r.moderator_name), reason: cleanText(r.reason, 160), duration: r.duration != null ? Number(r.duration) : null, at: Number(r.created_at) })),
  };
}
