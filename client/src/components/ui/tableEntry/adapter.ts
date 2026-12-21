import type { BaseRoom, CreateField, RoomChip, RoomFilter, StatusRules, WatchRoom } from './entryLogic';

/** The part of a game's zustand store the entry screens read and call. Every table game's store already has these (store/tableExtras). */
export interface EntryStoreState<R extends BaseRoom = BaseRoom, W extends WatchRoom = WatchRoom> {
  matchList: R[];
  watchList: W[];
  error: string | null;
  isLoading: boolean;
  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  /** `<prefix>:create` with the form's options (+ the private draft, added by emitWithAck). The store seats the person on success. */
  createMatch: (nickname: string, opts?: any) => Promise<void>;
  /** `<prefix>:join`. Failure lands in `error`. */
  joinMatch: (code: string, nickname: string) => Promise<void>;
  /** `<prefix>:spectate`. Resolves true when the viewer is in. */
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  clearError: () => void;
}

export interface EntryStoreHook<R extends BaseRoom = BaseRoom, W extends WatchRoom = WatchRoom> {
  <T>(selector: (s: EntryStoreState<R, W>) => T): T;
  getState: () => EntryStoreState<R, W>;
}

/** Words on the entry screens that a game may want to say its own way. Everything has a Georgian default. */
export interface EntryTexts {
  playTitle: string; playText: string; playAction: string;
  watchTitle: string; watchText: string; watchAction: string;
  browseTitle: string; browseSub: string;
  createTitle: string;
}

/**
 * Everything a game tells the shared entry flow (`TableEntry`). The server events are the existing `<prefix>:list`,
 * `:create`, `:join`, `:spectate`, `:watch_list` — reached through the game's own store, never invented here.
 */
export interface TableEntryAdapter<R extends BaseRoom = BaseRoom, W extends WatchRoom = WatchRoom> {
  /** Socket prefix AND test-id prefix: `alias`, `lies`, … */
  prefix: string;
  /** Georgian name of the game, used in the copy. */
  name: string;
  accent: string;
  accent2?: string;
  store: EntryStoreHook<R, W>;
  /** The game has spectating (`:spectate` + `:watch_list`). Default true. */
  canWatch?: boolean;
  /** Rooms this game does not show (e.g. Alias hides the ვოროვსკოი pack). */
  accept?: (r: R) => boolean;
  /** Map the game's status words to lobby / live. Default: 'waiting' is the lobby, anything else unfinished is live. */
  status?: StatusRules;
  /** Which filter chips make sense for the engine (default: all four). */
  filters?: readonly RoomFilter[];
  /** The settings summary on a card (the fields the list item really carries). */
  roomChips: (r: R) => RoomChip[];
  /** Only the settings the engine's `<prefix>:create` takes, with its ranges. Empty = nothing to configure. */
  createFields: readonly CreateField[];
  codeLength?: number;
  texts?: Partial<EntryTexts>;
}

export type AnyAdapter = TableEntryAdapter<any, any>;
