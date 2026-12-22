/**
 * UNO — the way in, on the shared table entry (components/ui/tableEntry). UNO's store is match-family (`matchList`,
 * `createMatch(nickname, maxPlayers)`), mirrored by roomEntryStore. The server has no watch list, so the watch browser is
 * the running games of the list (their audience size is not known: 0) and `uno:spectate` takes the code.
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useUnoStore } from '@/store/unoStore';
import type { UnoListItem } from '@/types/uno';

type Room = UnoListItem & { hostName: string; isPrivate?: boolean };
type Watch = Room & { spectatorCount: number };

const withHost = (l: UnoListItem[]): Room[] => l.map(m => ({ ...m, hostName: m.playerNicknames[0] ?? '?' }));

const useUnoEntry = roomEntryStore<ReturnType<typeof useUnoStore.getState>, Room, Watch>(useUnoStore as any, {
  mapList: l => withHost(l),
  mapWatch: l => withHost(l).map(m => ({ ...m, spectatorCount: 0 })),
  create: (s, nick, o: { maxPlayers?: number }) => s.createMatch(nick, o.maxPlayers),
  join: (s, code, nick) => s.joinMatch(code, nick),
  spectate: async (s, code) => { await s.spectateMatch(code); const n = useUnoStore.getState(); return !!n.match && !n.error; },
});

export const unoAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'uno', name: 'UNO', accent: '#fb923c', accent2: '#e3243b',
  store: useUnoEntry,
  status: { isLobby: s => s === 'waiting', isLive: s => s === 'active' || s === 'color_choice' },
  roomChips: () => [],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: [2, 3, 4, 6, 8, 10], default: 4 },
  ],
  codeLength: 7,
};

export function UnoEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={unoAdapter} onDone={onDone} onRecord={onRecord} />;
}
