/**
 * Table entry — the pure rules (no React, no sockets), shared by every game that adopts `TableEntry`.
 *
 * Everything shown comes from what the server really lists: `<prefix>:list` (rooms that can be joined: a lobby with a free
 * seat, or a running game with a place to wait for the next one) and `<prefix>:watch_list` (every live room, full ones
 * too). A room only in the second list is FULL. Private rooms are never in either list; they are dropped here as well
 * (defence in depth), so a card can never show one.
 */

/** What every table game's list item has (the kit's `WatchItem` plus a status word). Games may add their own fields. */
export interface BaseRoom { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string; isPrivate?: boolean }
export interface WatchRoom extends BaseRoom { spectatorCount: number }
export type BrowseRoom<R extends BaseRoom = BaseRoom> = R & { spectatorCount: number; full: boolean };

/** How a game's own status words map onto the two the screen cares about. Defaults: lobby = 'waiting', live = anything else unfinished. */
export interface StatusRules { isLobby?: (status: string) => boolean; isLive?: (status: string) => boolean }
const lobby = (rules: StatusRules | undefined, s: string): boolean => (rules?.isLobby ? rules.isLobby(s) : s === 'waiting');
const live = (rules: StatusRules | undefined, s: string): boolean => (rules?.isLive ? rules.isLive(s) : s !== 'waiting' && s !== 'finished');

export type RoomState = 'waiting' | 'playing' | 'full';
export type RoomFilter = 'all' | RoomState;

export const FILTERS: Array<{ id: RoomFilter; label: string }> = [
  { id: 'all', label: 'ყველა ოთახი' },
  { id: 'waiting', label: 'ღია ოთახები' },
  { id: 'playing', label: 'მიმდინარე' },
  { id: 'full', label: 'შევსებული' },
];

/** The chips a game offers (a game whose engine has no "full" state, or no lobby, trims them). Default: all four. */
export function filtersFor(ids?: readonly RoomFilter[]): typeof FILTERS {
  return ids && ids.length ? FILTERS.filter(f => f.id === 'all' || ids.includes(f.id)) : FILTERS;
}

export interface MergeOpts<R> { accept?: (r: R) => boolean }

/** Joinable rooms plus the full ones (only the watch list knows them), one entry per room. */
export function mergeRooms<R extends BaseRoom, W extends R & { spectatorCount: number }>(joinable: R[], watchable: W[], opts: MergeOpts<R> = {}): Array<BrowseRoom<R>> {
  const ok = (r: R) => !r.isPrivate && (opts.accept ? opts.accept(r) : true);
  const spectators = new Map(watchable.map(w => [w.id, w.spectatorCount]));
  const out: Array<BrowseRoom<R>> = joinable.filter(ok).map(r => ({ ...r, spectatorCount: spectators.get(r.id) ?? 0, full: false }));
  const have = new Set(out.map(r => r.id));
  for (const w of watchable) {
    if (!ok(w) || have.has(w.id) || w.playerCount < w.maxPlayers) continue;
    out.push({ ...w, full: true });
  }
  return out;
}

/** What a card says: a full room is FULL whatever else it is; otherwise the game has started or it is still gathering. */
export function roomState(r: Pick<BrowseRoom, 'full' | 'status'>, rules?: StatusRules): RoomState {
  if (r.full) return 'full';
  return lobby(rules, r.status) ? 'waiting' : 'playing';
}

export const STATE_LABEL: Record<RoomState, string> = { waiting: 'ლოდინი', playing: 'მიმდინარეობს', full: 'შევსებულია' };

export const capacityPct = (r: Pick<BaseRoom, 'playerCount' | 'maxPlayers'>): number =>
  r.maxPlayers > 0 ? Math.max(0, Math.min(100, Math.round((r.playerCount / r.maxPlayers) * 100))) : 0;

export function filterRooms<R extends BaseRoom>(rooms: Array<BrowseRoom<R>>, f: RoomFilter, rules?: StatusRules): Array<BrowseRoom<R>> {
  return f === 'all' ? rooms : rooms.filter(r => roomState(r, rules) === f);
}

/** Lobby rooms first (they start soonest), fuller before emptier, then the running, then the full. */
export function sortRooms<R extends BaseRoom>(rooms: Array<BrowseRoom<R>>, rules?: StatusRules): Array<BrowseRoom<R>> {
  const rank = (r: BrowseRoom<R>) => { const s = roomState(r, rules); return s === 'waiting' ? 0 : s === 'playing' ? 1 : 2; };
  return [...rooms].sort((a, b) => rank(a) - rank(b) || b.playerCount - a.playerCount || a.code.localeCompare(b.code));
}

/** Can this card's button put the person at the table (as a player, or waiting for the next game)? */
export const isJoinable = (r: Pick<BrowseRoom, 'full'>): boolean => !r.full;

/**
 * სწრაფი შესვლა: a room in its lobby with a free seat, the one closest to starting (most players). Never a running
 * game (that would be a wait for the next one), never a full room, never a room the caller is already at, and never a
 * made-up one: null means "none", and the screen offers to create a room — it never creates one by itself.
 */
export function pickQuickJoin<R extends BaseRoom>(rooms: Array<BrowseRoom<R>>, opts: { excludeCode?: string | null } & StatusRules = {}): BrowseRoom<R> | null {
  const open = rooms.filter(r => !r.full && !r.isPrivate && lobby(opts, r.status) && r.playerCount < r.maxPlayers && r.code !== opts.excludeCode);
  if (open.length === 0) return null;
  return [...open].sort((a, b) => b.playerCount - a.playerCount || a.code.localeCompare(b.code))[0]!;
}

/** Live rooms that can be watched: a game that is going on. A lobby is not a game to watch (and has nothing to see yet). */
export function liveToWatch<W extends WatchRoom>(watchable: W[], opts: MergeOpts<W> & StatusRules = {}): W[] {
  return watchable
    .filter(w => !w.isPrivate && (opts.accept ? opts.accept(w) : true) && live(opts, w.status))
    .sort((a, b) => b.spectatorCount - a.spectatorCount || b.playerCount - a.playerCount || a.code.localeCompare(b.code));
}

export const NO_ROOM_MESSAGE = 'ამჟამად თავისუფალი ოთახი ვერ მოიძებნა.';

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

// ── create form ────────────────────────────────────────────────────────────

/** One setting of the create screen. `key` is the option name the server's `<prefix>:create` takes. Only what the engine really supports. */
export type CreateField =
  | { kind: 'choice'; key: string; label: string; values: readonly number[]; default: number; icon?: ChipIcon; testKey?: string }
  | { kind: 'stepper'; key: string; label: string; min: number; max: number; step?: number; default: number; icon?: ChipIcon; unit?: string }
  | { kind: 'segmented'; key: string; label: string; options: ReadonlyArray<{ value: string | number; label: string }>; default: string | number; icon?: ChipIcon }
  | { kind: 'toggle'; key: string; label: string; hint?: string; default: boolean };

export type ChipIcon = 'users' | 'target' | 'clock' | 'eye' | 'repeat' | 'lock';
/** A small fact on a room card / preview / waiting room: the settings summary. `detail` is the longer wording for the preview. */
export interface RoomChip { icon?: ChipIcon; label: string; detail?: string }

export type CreateValues = Record<string, number | string | boolean>;

export const defaultsOf = (fields: readonly CreateField[]): CreateValues => Object.fromEntries(fields.map(f => [f.key, f.default]));

/** A value forced back inside what the field allows (a stale or hand-made value never reaches the server). */
export function clampValue(f: CreateField, v: unknown): number | string | boolean {
  switch (f.kind) {
    case 'toggle': return typeof v === 'boolean' ? v : f.default;
    case 'choice': return typeof v === 'number' && f.values.includes(v) ? v : f.default;
    case 'segmented': return f.options.some(o => o.value === v) ? (v as string | number) : f.default;
    case 'stepper': {
      const n = typeof v === 'number' && Number.isFinite(v) ? v : f.default, st = f.step ?? 1;
      return Math.min(f.max, Math.max(f.min, Math.round((n - f.min) / st) * st + f.min));
    }
  }
}

/** The options object for `<prefix>:create`: every field present, every value inside its range. */
export function buildCreateOptions(fields: readonly CreateField[], values: CreateValues): CreateValues {
  return Object.fromEntries(fields.map(f => [f.key, clampValue(f, values[f.key])]));
}

// ── waiting room ───────────────────────────────────────────────────────────

export interface StartRule { minPlayers: number; /** teams layout: how many each side needs (0 = no rule) */ minPerTeam?: number }
export type StartBlock = null | { kind: 'players'; missing: number } | { kind: 'teams' };

/** Can the host start? `teamOf` gives each player's team (teams layout only). Pure, so it is tested. */
export function startBlock(players: ReadonlyArray<{ team?: number | null }>, rule: StartRule, teams = 0): StartBlock {
  if (players.length < rule.minPlayers) return { kind: 'players', missing: rule.minPlayers - players.length };
  const per = rule.minPerTeam ?? 0;
  if (teams > 0 && per > 0) {
    for (let t = 0; t < teams; t++) if (players.filter(p => p.team === t).length < per) return { kind: 'teams' };
  }
  return null;
}
