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
  'alias', 'auc', 'blackout', 'bx', 'ck', 'cn', 'deathrun', 'draw', 'gal', 'guess', 'ice', 'identity', 'jk', 'lies', 'lk', 'ld', 'one', 'gsp', 'mfn', 'bnk', 'court', 'ag', 'decode', 'ring', 'mine',
  'sensei', 'spyfall', 'vor', 'xm', 'tel', 'toko', 'trust', 'uno', 'wp', 'whosaid', 'www', 'yavela',
] as const;

/**
 * Georgian titles for the prefixes (as in the Games hub / INVITABLE_GAMES). Prefixes of one game share a title
 * (`lk` and `ld` are both Ludo) and are merged where titles are shown.
 */
export const GAME_TITLES: Record<string, { title: string; emoji: string }> = {
  mafia: { title: 'მაფია', emoji: '🎭' }, alias: { title: 'ალიასი', emoji: '🗣' }, vor: { title: 'ვოროვსკოი ალიასი', emoji: '✯' }, auc: { title: 'მაფიის აუქციონი', emoji: '💰' },
  blackout: { title: 'ბლექაუთი', emoji: '🌑' }, bx: { title: 'ბალისტიქსი', emoji: '⚽' }, ck: { title: 'შაშკი', emoji: '⚪' },
  cn: { title: 'Codenames', emoji: '🔤' }, deathrun: { title: 'დეზრანი', emoji: '🏃' }, draw: { title: 'დახაზე & გამოიცანი', emoji: '🎨' },
  gal: { title: 'გალერეა', emoji: '🖼' }, guess: { title: 'გამოიცანი მოთამაშე', emoji: '🕵️' }, ice: { title: 'ყინულის ბიძგი', emoji: '🧊' },
  jk: { title: 'ჯოკერი', emoji: '🃏' }, lies: { title: 'ტყუილების ოსტატი', emoji: '🎭' }, lk: { title: 'ლუდო', emoji: '🎲' },
  ld: { title: 'ლუდო', emoji: '🎲' }, sensei: { title: 'სენსეის კუჭები', emoji: '🥟' }, spyfall: { title: 'ჯაშუში', emoji: '🕵️' },
  xm: { title: 'მაფია ჰოსტით', emoji: '🎬' }, tel: { title: 'გატეხილი ტელეფონი', emoji: '📞' }, toko: { title: 'თოკო და ქაშაყუნები', emoji: '🎣' },
  identity: { title: 'ვინ ვარ მე?', emoji: '🪪' },
  decode: { title: 'გაშიფრე', emoji: '🧩' },
  ring: { title: 'ბეჭედი', emoji: '💍' },
  mine: { title: 'ნაღმი', emoji: '💣' },
  trust: { title: 'ნდობა თუ ღალატი', emoji: '🤝' }, one: { title: 'აზაზელი', emoji: '😈' }, gsp: { title: 'ჭორიანი სოფელი', emoji: '🗣️' }, mfn: { title: 'მაფიის ღამე', emoji: '🌙' }, bnk: { title: 'ბუნკერი', emoji: '☢️' }, court: { title: 'სასამართლო', emoji: '⚖️' }, ag: { title: 'არისტოკრატები და გლეხები', emoji: '🌾' }, uno: { title: 'UNO', emoji: '🎴' }, wp: { title: 'ერთად ყურება', emoji: '📺' },
  whosaid: { title: 'ვინ თქვა?', emoji: '💬' }, www: { title: 'ვინ იქნება მილიონერი', emoji: '❓' }, yavela: { title: 'ყაველას თავგადასავალი', emoji: '🏆' },
};

export interface LiveCounts { people: Record<string, number>; tables: Record<string, number>; /** public rooms still gathering players (a human at them): the "open tables" of the hub */ open?: Record<string, number> }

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

/** A game's list event name -> the prefix its socket rooms (and the hub tile) use, where they differ. */
const LIST_PREFIX: Record<string, string> = { spy: 'spyfall', ws: 'whosaid', joker: 'jk', ludo: 'ld', checkers: 'ck' };
const openByPrefix = new Map<string, number>();

/**
 * Every game broadcasts its PUBLIC list (`<prefix>:list_update`: private tables are never in it). The hub's "open tables" are
 * the rooms in the latest such list that are still gathering players and have somebody at them.
 */
export function noteList(event: string, payload: unknown): void {
  if (!event.endsWith(':list_update')) return;
  const ev = event.slice(0, -':list_update'.length);
  const prefix = LIST_PREFIX[ev] ?? ev;
  const open = Array.isArray(payload) ? payload.filter((r: any) => r && (r.status === undefined || r.status === 'lobby' || r.status === 'waiting')) : [];
  const set = (p: string, n: number) => { if (n > 0) openByPrefix.set(p, n); else openByPrefix.delete(p); };
  // ვოროვსკოი ალიასი shares ალიასი's list but has its own tile.
  if (prefix === 'alias') { const vor = open.filter((r: any) => r.pack === 'vor').length; set('vor', vor); set('alias', open.length - vor); }
  else set(prefix, open.length);
  cache = null;
}

let cache: { at: number; data: LiveCounts } | null = null;

/** The counts, cached 4 s: the Games hub and every moderator panel ask. */
export function getLiveCounts(io: AnyServer): LiveCounts {
  const now = Date.now();
  if (!cache || now - cache.at > 4000) {
    const data = countLive(io.sockets.adapter.rooms as unknown as Map<string, Set<string>>, isHiddenSocket);
    data.open = Object.fromEntries(openByPrefix);
    // Classic mafia: people sitting in rooms, bots and the empty not counted.
    try {
      const rooms = getAllRooms();
      const live = rooms.map(r => [...r.players.values()].filter(p => !p.isBot && !!p.socketId && !p.isSpectator).length);
      data.people.mafia = live.reduce((a, b) => a + b, 0);
      data.tables.mafia = live.filter(n => n > 0).length;
    } catch { /* the count is a nicety */ }
    cache = { at: now, data };
  }
  return cache.data;
}

export interface LiveRow { prefix: string; title: string; emoji: string; people: number; tables: number }

/** Rows for the moderators' "alive now" tab: one per game (Ludo's two prefixes merged), busiest first, empty ones left out. */
export function liveRows(c: LiveCounts): LiveRow[] {
  const byTitle = new Map<string, LiveRow>();
  for (const prefix of Object.keys({ ...c.people, ...c.tables })) {
    const people = c.people[prefix] ?? 0; const tables = c.tables[prefix] ?? 0;
    if (people <= 0 && tables <= 0) continue;
    const meta = GAME_TITLES[prefix] ?? { title: prefix, emoji: '🎮' };
    const row = byTitle.get(meta.title);
    if (row) { row.people += people; row.tables += tables; }
    else byTitle.set(meta.title, { prefix, title: meta.title, emoji: meta.emoji, people, tables });
  }
  return [...byTitle.values()].sort((a, b) => b.people - a.people || b.tables - a.tables || a.title.localeCompare(b.title));
}

export function registerGamesLive(io: AnyServer, socket: AnySocket): void {
  socket.on('games:live', (cb?: (r: unknown) => void) => {
    const reply = typeof cb === 'function' ? cb : () => {};
    reply({ ok: true, data: getLiveCounts(io) });
  });
}
