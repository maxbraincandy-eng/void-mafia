/**
 * Blackout — the way in, on the shared table entry (components/ui/tableEntry). Match-family store, mirrored by
 * roomEntryStore. `blackout:create` takes the seat count (4-12, 8 by default); the server has no spectating, so no watch.
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useBlackoutStore } from '@/store/blackoutStore';
import type { BlackoutListItem } from '@/types/blackout';

type Room = BlackoutListItem & { isPrivate?: boolean };

const useBlackoutEntry = roomEntryStore<ReturnType<typeof useBlackoutStore.getState>, Room, Room & { spectatorCount: number }>(useBlackoutStore as any, {
  create: (s, nick, o: { maxPlayers?: number }) => s.createMatch(nick, o.maxPlayers),
  join: (s, code, nick) => s.joinMatch(code, nick),
});

export const blackoutAdapter: TableEntryAdapter<Room, Room & { spectatorCount: number }> = {
  prefix: 'blackout', name: 'Blackout', accent: '#ffd34d', accent2: '#e8a318',
  store: useBlackoutEntry,
  canWatch: false,
  status: { isLobby: s => s === 'waiting', isLive: s => s !== 'waiting' && s !== 'finished' },
  filters: ['waiting', 'full'],
  roomChips: () => [],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: [4, 6, 8, 10, 12], default: 8 },
  ],
};

export function BlackoutEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={blackoutAdapter} onDone={onDone} onRecord={onRecord} />;
}
