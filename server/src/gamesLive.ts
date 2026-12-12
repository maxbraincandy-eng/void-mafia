/**
 * Who is at the games right now: for the Games hub, so a tile can say "3 playing" and light up.
 *
 * Every table game keeps its people in socket.io rooms named `<prefix>:<tableId>`, so the count is read from the
 * rooms themselves — one place, no game has to report anything. Watchers who sit down unseen (stealth) are not
 * counted. Classic mafia keeps its own rooms and is counted from them.
 */
import type { Server, Socket } from 'socket.io';
import { isHiddenSocket } from './lib/stealth.js';
import { getAllRooms } from './services/roomService.js';

type AnyServer = Server<any, any, any, any>;
type AnySocket = Socket<any, any, any, any>;

/** The prefixes of the games' socket rooms (see each game's ROOM helper). */
export const GAME_ROOM_PREFIXES = [
  'alias', 'auc', 'blackout', 'bx', 'ck', 'cn', 'deathrun', 'draw', 'gal', 'guess', 'ice', 'jk', 'lies', 'lk', 'ld',
  'sensei', 'spyfall', 'xm', 'tel', 'toko', 'trust', 'uno', 'wp', 'whosaid', 'www', 'yavela',
] as const;

export interface LiveCounts { people: Record<string, number>; tables: Record<string, number> }

/** Count the sockets in the rooms `prefix:*`. A socket in two rooms of one game counts once. */
export function countLive(rooms: ReadonlyMap<string, ReadonlySet<string>>, hidden: (sid: string) => boolean = () => false): LiveCounts {
  const prefixes = new Set<string>(GAME_ROOM_PREFIXES);
  const seen: Record<string, Set<string>> = {};
  const tables: Record<string, number> = {};
  for (const [name, sids] of rooms) {
    const i = name.indexOf(':');
    if (i <= 0) continue;
    const prefix = name.slice(0, i);
    if (!prefixes.has(prefix)) continue;
    const visible = [...sids].filter(s => !hidden(s));
    if (visible.length === 0) continue;
    tables[prefix] = (tables[prefix] ?? 0) + 1;
    const set = (seen[prefix] ??= new Set<string>());
    for (const s of visible) set.add(s);
  }
  const people: Record<string, number> = {};
  for (const [p, set] of Object.entries(seen)) people[p] = set.size;
  return { people, tables };
}

let cache: { at: number; data: LiveCounts } | null = null;

export function registerGamesLive(io: AnyServer, socket: AnySocket): void {
  socket.on('games:live', (cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    const now = Date.now();
    if (!cache || now - cache.at > 4000) {
      const data = countLive(io.sockets.adapter.rooms as unknown as Map<string, Set<string>>, isHiddenSocket);
      // Classic mafia: people sitting in rooms, bots and the empty not counted.
      try {
        const rooms = getAllRooms();
        const live = rooms.map(r => [...r.players.values()].filter(p => !p.isBot && !!p.socketId && !p.isSpectator).length);
        data.people.mafia = live.reduce((a, b) => a + b, 0);
        data.tables.mafia = live.filter(n => n > 0).length;
      } catch { /* the count is a nicety */ }
      cache = { at: now, data };
    }
    reply({ ok: true, data: cache.data });
  });
}
