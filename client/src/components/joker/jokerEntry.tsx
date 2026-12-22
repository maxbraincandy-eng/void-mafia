/**
 * ჯოკერი — the way in, on the shared table entry (components/ui/tableEntry). Match-family store mirrored by roomEntryStore.
 * The settings are the two `joker:create` takes (the structure and the ხიშტი price, the same list the server checks against).
 * Joker's private table is its own setting (`privateTable`, which the server's open-tables list leaves out), so the shared
 * private switch is carried into it here. The server has no spectating: no watch.
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { usePrivateDraft } from '@/lib/tablePrivacy';
import { useJokerStore } from '@/store/jokerStore';
import { KHISHTI_PENALTIES, type JokerSettings } from '@/types/joker';
import type { JokerMatchListItem } from '@/types/joker';

type Room = JokerMatchListItem & { hostName: string; maxPlayers: number; isPrivate?: boolean };

const useJokerEntry = roomEntryStore<ReturnType<typeof useJokerStore.getState>, Room, Room & { spectatorCount: number }>(useJokerStore as any, {
  mapList: l => (l as JokerMatchListItem[]).map(m => ({ ...m, hostName: m.playerNames[0] ?? '?', maxPlayers: 4 })),
  create: (s, nick, o: { mode?: JokerSettings['mode']; khishtiPenalty?: number }) => {
    const { on, set } = usePrivateDraft.getState();
    if (on) set(false);
    return s.createMatch(nick, { mode: o.mode, khishtiPenalty: o.khishtiPenalty, privateTable: on });
  },
  join: (s, code, nick) => s.joinMatch(code, nick),
});

export const jokerAdapter: TableEntryAdapter<Room, Room & { spectatorCount: number }> = {
  prefix: 'joker', name: 'ჯოკერი', accent: '#fbbf24', accent2: '#9b00ff',
  store: useJokerEntry,
  canWatch: false,
  status: { isLobby: s => s === 'waiting', isLive: s => s !== 'waiting' && s !== 'finished' },
  filters: ['waiting', 'full'],
  roomChips: r => [{ icon: 'repeat', label: r.mode === 'nines_only' ? '4×4 ცხრიანი' : 'კლასიკური 1→9→1' }],
  createFields: [
    { kind: 'segmented', key: 'mode', label: 'სტრუქტურა', icon: 'repeat', default: 'classic', options: [{ value: 'classic', label: 'კლასიკური 1→9→1' }, { value: 'nines_only', label: '4×4 ცხრიანი' }] },
    { kind: 'segmented', key: 'khishtiPenalty', label: 'ხიშტი — დარღვეული სიტყვის ფასი', icon: 'target', default: 200, options: KHISHTI_PENALTIES.map(v => ({ value: v, label: v === 0 ? '10/ხელი' : `−${v}` })) },
  ],
  codeLength: 7,
};

export function JokerEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={jokerAdapter} onDone={onDone} onRecord={onRecord} />;
}
