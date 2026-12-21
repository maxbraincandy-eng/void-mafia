/**
 * Alias room browser — the pure rules (no React, no sockets).
 *
 * Everything shown comes from what the server really lists: `alias:list` (rooms that can be joined: a lobby with a
 * free seat, or a running game with a place to wait for the next one) and `alias:watch_list` (every live room, full
 * ones too). A room only in the second list is FULL. There is no private room in the engine, so there is no such state here.
 */
import type { AliasListItem, AliasWatchItem } from '@/types/alias';

export type RoomState = 'waiting' | 'playing' | 'full';
export type RoomFilter = 'all' | 'waiting' | 'playing' | 'full';

export interface BrowseRoom extends AliasListItem { spectatorCount: number; full: boolean }

export const FILTERS: Array<{ id: RoomFilter; label: string }> = [
  { id: 'all', label: 'ყველა ოთახი' },
  { id: 'waiting', label: 'ღია ოთახები' },
  { id: 'playing', label: 'მიმდინარე' },
  { id: 'full', label: 'შევსებული' },
];

/** Joinable rooms plus the full ones (only the watch list knows them), one entry per room, alias pack only. */
export function mergeRooms(joinable: AliasListItem[], watchable: AliasWatchItem[]): BrowseRoom[] {
  const spectators = new Map(watchable.map(w => [w.id, w.spectatorCount]));
  const out: BrowseRoom[] = joinable.filter(r => r.pack !== 'vor').map(r => ({ ...r, spectatorCount: spectators.get(r.id) ?? 0, full: false }));
  const have = new Set(out.map(r => r.id));
  for (const w of watchable) {
    if (w.pack === 'vor' || have.has(w.id) || w.playerCount < w.maxPlayers) continue;
    out.push({ ...w, full: true });
  }
  return out;
}

/** What a card says: a full room is FULL whatever else it is; otherwise the game has started or it is still gathering. */
export function roomState(r: Pick<BrowseRoom, 'full' | 'status'>): RoomState {
  if (r.full) return 'full';
  return r.status === 'waiting' ? 'waiting' : 'playing';
}

export const STATE_LABEL: Record<RoomState, string> = { waiting: 'ლოდინი', playing: 'მიმდინარეობს', full: 'შევსებულია' };

export const capacityPct = (r: Pick<AliasListItem, 'playerCount' | 'maxPlayers'>): number =>
  r.maxPlayers > 0 ? Math.max(0, Math.min(100, Math.round((r.playerCount / r.maxPlayers) * 100))) : 0;

export function filterRooms(rooms: BrowseRoom[], f: RoomFilter): BrowseRoom[] {
  return f === 'all' ? rooms : rooms.filter(r => roomState(r) === f);
}

/** Rooms with the lobby ones first (they start soonest), fuller before emptier, then the running, then the full. */
export function sortRooms(rooms: BrowseRoom[]): BrowseRoom[] {
  const rank = (r: BrowseRoom) => (roomState(r) === 'waiting' ? 0 : roomState(r) === 'playing' ? 1 : 2);
  return [...rooms].sort((a, b) => rank(a) - rank(b) || b.playerCount - a.playerCount || a.code.localeCompare(b.code));
}

/** Can this card's button put the person at the table (as a player, or waiting for the next game)? */
export const isJoinable = (r: BrowseRoom): boolean => !r.full;

/**
 * სწრაფი შესვლა: a room in its lobby with a free seat, the one closest to starting (most players). Never a running
 * game (that would be a wait for the next one), never a full room, never a room the caller is already at, and never a
 * made-up one: null means "none", and the screen offers to create a room — it never creates one by itself.
 */
export function pickQuickJoin(rooms: BrowseRoom[], opts: { excludeCode?: string | null } = {}): BrowseRoom | null {
  const open = rooms.filter(r => !r.full && r.status === 'waiting' && r.playerCount < r.maxPlayers && r.code !== opts.excludeCode);
  if (open.length === 0) return null;
  return [...open].sort((a, b) => b.playerCount - a.playerCount || a.code.localeCompare(b.code))[0]!;
}

/** Live rooms that can be watched: a game that is going on. A lobby is not a game to watch (and has nothing to see yet). */
export function liveToWatch(watchable: AliasWatchItem[]): AliasWatchItem[] {
  return watchable.filter(w => w.pack !== 'vor' && w.status === 'play').sort((a, b) => b.spectatorCount - a.spectatorCount || b.playerCount - a.playerCount || a.code.localeCompare(b.code));
}

export const NO_ROOM_MESSAGE = 'ამჟამად თავისუფალი ოთახი ვერ მოიძებნა.';

/** The settings the engine accepts (aliasService.createMatch clamps to the same ranges). */
export const CREATE_OPTIONS = {
  maxPlayers: [2, 4, 6, 8, 10, 12],
  targetScore: [20, 30, 50, 100],
  roundSeconds: [30, 45, 60, 90, 120],
  defaults: { maxPlayers: 8, targetScore: 30, roundSeconds: 60 },
} as const;

/** What the server says (English, for the log) → what the person reads. Anything unknown is the generic line, never raw text. */
export function geError(msg: string | null | undefined): string | null {
  if (!msg) return null;
  const m = String(msg);
  if (/not found/i.test(m)) return 'ოთახი ვერ მოიძებნა — შესაძლოა უკვე დაიხურა.';
  if (/cannot join|full|already started/i.test(m)) return 'ოთახში შესვლა ვერ მოხერხდა — ადგილები შევსებულია ან თამაში არ იღებს ახალ მოთამაშეებს.';
  if (/cannot watch/i.test(m)) return 'ამ თამაშის ყურება ვერ ხერხდება.';
  if (/timeout|timed out|disconnect|network/i.test(m)) return 'კავშირი შეწყდა. შეამოწმე ინტერნეტი და სცადე ხელახლა.';
  if (/[\u10A0-\u10FF]/.test(m)) return m; // already Georgian (a rule the server states, e.g. the start conditions)
  return 'რაღაც არ გამოვიდა. სცადე ხელახლა.';
}
