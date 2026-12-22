/**
 * The room-family stores (yavela, ballistix, ice, derby, sensei duo, ludo, mafia night) call their list `list`, their
 * actions `createRoom / joinRoom` (true when seated) and mark a failure in `error`. The shared table entry
 * (components/ui/tableEntry) wants `matchList / createMatch / joinMatch / spectateMatch`. This is the ~15-line mirror
 * between the two: a small zustand store that follows the game's store, so the entry never knows the difference.
 */
import { create } from 'zustand';
import type { BaseRoom, WatchRoom } from '@/components/ui/tableEntry';
import type { EntryStoreHook, EntryStoreState } from '@/components/ui/tableEntry';

interface RoomSource {
  /** Match-family stores call the list `matchList` and the flag `isLoading`; room-family ones `list` and `busy`. */
  list?: any[]; matchList?: any[]; watchList?: any[]; busy?: boolean; isLoading?: boolean; error: string | null;
  fetchList: () => Promise<void>; fetchWatchList?: () => Promise<void>; clearError: () => void;
}
interface SourceHook<S> { (): S; getState: () => S; subscribe: (l: (s: S, p: S) => void) => () => void }

export interface RoomEntryOpts<S extends RoomSource, R extends BaseRoom, W extends WatchRoom> {
  /** A list item's status when the list only carries lobbies (the entry needs a status word). */
  listStatus?: string;
  mapList?: (l: any[]) => R[];
  /** The watch list; for a store that has only `list` (it is the watch list), this is given `list`. */
  mapWatch?: (l: any[]) => W[];
  create: (s: S, nickname: string, opts: any) => Promise<unknown>;
  join: (s: S, code: string, nickname: string) => Promise<unknown>;
  spectate?: (s: S, code: string, nickname: string) => Promise<boolean>;
}

export function roomEntryStore<S extends RoomSource, R extends BaseRoom = BaseRoom, W extends WatchRoom = WatchRoom>(src: SourceHook<S>, o: RoomEntryOpts<S, R, W>): EntryStoreHook<R, W> {
  const listOf = (s: S): any[] => s.list ?? s.matchList ?? [];
  const view = (s: S) => ({
    matchList: (o.mapList ? o.mapList(listOf(s)) : listOf(s).map(x => ({ ...x, status: x.status ?? o.listStatus ?? 'waiting' }))) as R[],
    watchList: (s.watchList ? (o.mapWatch ? o.mapWatch(s.watchList) : s.watchList) : o.mapWatch ? o.mapWatch(listOf(s)) : []) as W[],
    error: s.error, isLoading: !!(s.busy ?? s.isLoading),
  });
  const store = create<EntryStoreState<R, W>>(() => ({
    ...view(src.getState()),
    fetchList: () => src.getState().fetchList(),
    fetchWatchList: () => src.getState().fetchWatchList?.() ?? Promise.resolve(),
    createMatch: async (nick, opts) => { await o.create(src.getState(), nick, opts ?? {}); },
    joinMatch: async (code, nick) => { await o.join(src.getState(), code, nick); },
    spectateMatch: async (code, nick) => (o.spectate ? o.spectate(src.getState(), code, nick) : false),
    clearError: () => src.getState().clearError(),
  }));
  // Follow the game's store, only when what the entry shows has changed.
  src.subscribe((s, p) => { if (listOf(s) !== listOf(p) || s.watchList !== p.watchList || s.error !== p.error || s.busy !== p.busy || s.isLoading !== p.isLoading) store.setState(view(s)); });
  return store as unknown as EntryStoreHook<R, W>;
}
