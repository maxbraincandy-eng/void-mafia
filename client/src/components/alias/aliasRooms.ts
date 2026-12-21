/**
 * Alias room browser — Alias's half. The rules are the shared table-entry ones (components/ui/tableEntry/entryLogic.ts);
 * this file only fixes what is Alias's: the vor pack is not Alias, and the settings its engine accepts.
 */
import type { AliasListItem, AliasWatchItem } from '@/types/alias';
import * as L from '../ui/tableEntry/entryLogic';

export type { RoomState, RoomFilter } from '../ui/tableEntry/entryLogic';
export { FILTERS, STATE_LABEL, capacityPct, roomState, isJoinable, NO_ROOM_MESSAGE, geError } from '../ui/tableEntry/entryLogic';

export type BrowseRoom = L.BrowseRoom<AliasListItem>;

export const notVor = (r: { pack?: string }): boolean => r.pack !== 'vor';

/** Joinable rooms plus the full ones (only the watch list knows them), one entry per room, alias pack only. */
export const mergeRooms = (joinable: AliasListItem[], watchable: AliasWatchItem[]): BrowseRoom[] => L.mergeRooms(joinable, watchable, { accept: notVor });
export const filterRooms = (rooms: BrowseRoom[], f: L.RoomFilter): BrowseRoom[] => L.filterRooms(rooms, f);
export const sortRooms = (rooms: BrowseRoom[]): BrowseRoom[] => L.sortRooms(rooms);
export const pickQuickJoin = (rooms: BrowseRoom[], opts: { excludeCode?: string | null } = {}): BrowseRoom | null => L.pickQuickJoin(rooms, opts);
export const liveToWatch = (watchable: AliasWatchItem[]): AliasWatchItem[] => L.liveToWatch(watchable, { accept: notVor, isLive: s => s === 'play' });

/** The settings the engine accepts (aliasService.createMatch clamps to the same ranges). */
export const CREATE_OPTIONS = {
  maxPlayers: [2, 4, 6, 8, 10, 12],
  targetScore: [20, 30, 50, 100],
  roundSeconds: [30, 45, 60, 90, 120],
  defaults: { maxPlayers: 8, targetScore: 30, roundSeconds: 60 },
} as const;
