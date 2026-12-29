/**
 * "Who is in my room?" for the quick panel. Classic mafia rooms are looked up properly (seat, alive/dead,
 * spectator). Every other game keeps its table in its own service, but every one of them puts its people in a
 * socket.io room named `<game>:<id>` (watchers in `<game>:<id>:w`), so for those the answer is "everyone whose socket
 * is in the same game room as the moderator" — generic, no per-game code.
 */
import type { Server, Socket } from 'socket.io';
import { getRoom } from './services/roomService.js';

export interface RoomPeople {
  kind: 'classic' | 'table';
  label: string;
  profileIds: string[];
  tags: Record<string, string>;
}

const NOT_GAMES = new Set(['spec', 'space', 'clanchat', 'debate', 'lounge', 'world', 'backrooms', 'live', 'dm', 'user', 'profile', 'mods']);
const GAME_LABEL: Record<string, string> = {
  ck: 'დამები', blackout: 'ბლექაუთი', jk: 'ჯოკერი', wp: 'ერთად ყურება', deathrun: 'დეზრანი', guess: 'გამოიცანი',
  gal: 'გალერეა', xm: 'ხრიკი', www: 'რა? სად? როდის?', ice: 'ყინული', bx: 'ბოქსი', draw: 'დახაზე', spyfall: 'ჯაშუში',
  trust: 'ნდობა', identity: 'ვინ ვარ მე?', decode: 'გაშიფრე', ring: 'ბეჭედი', mine: 'ნაღმი', cn: 'კოდური სახელები', auc: 'აუქციონი', alias: 'ალიასი', vor: 'ვოროვსკოი ალიასი', sensei: 'სენსეი', uno: 'უნო',
  yavela: 'იაველა', toko: 'ტოკო', ludo: 'ლუდო', lk: 'ლუდო', lies: 'ტყუილების ოსტატი', tel: 'ტელეფონი',
};

export function collectRoomPeople(io: Pick<Server, 'sockets'>, socket: Pick<Socket, 'rooms' | 'id'> & { data: any }): RoomPeople | null {
  // 1) classic mafia room
  const roomId = socket.data?.roomId as string | null | undefined;
  const room = roomId ? getRoom(roomId) : undefined;
  if (room) {
    const ids: string[] = []; const tags: Record<string, string> = {};
    for (const p of room.players.values()) {
      if (!p.profileId) continue;
      ids.push(p.profileId);
      tags[p.profileId] = p.isSpectator ? 'მაყურებელი' : p.isAlive === false ? `#${p.seat ?? '?'} · მკვდარი` : `#${p.seat ?? '?'}`;
    }
    return { kind: 'classic', label: `მაფია · ${room.code ?? ''}`.trim(), profileIds: ids, tags };
  }

  // 2) any other game's table: the socket.io rooms this socket is in
  const bases = new Map<string, string>(); // base room → prefix
  for (const r of socket.rooms) {
    if (r === socket.id) continue;
    const m = /^([a-z]+):([^:]+)(?::w)?$/.exec(r);
    if (!m || NOT_GAMES.has(m[1])) continue;
    bases.set(`${m[1]}:${m[2]}`, m[1]);
  }
  for (const [base, prefix] of bases) {
    const adapterRooms = io.sockets.adapter.rooms;
    const ids: string[] = []; const tags: Record<string, string> = {};
    for (const suffix of ['', ':w']) {
      for (const sid of adapterRooms.get(base + suffix) ?? []) {
        const s = io.sockets.sockets.get(sid);
        const pid = (s?.data as any)?.profileId as string | undefined;
        if (!pid || ids.includes(pid)) continue;
        ids.push(pid);
        if (suffix) tags[pid] = 'მაყურებელი';
      }
    }
    if (ids.length > 0) return { kind: 'table', label: GAME_LABEL[prefix] ?? prefix, profileIds: ids, tags };
  }
  return null;
}
