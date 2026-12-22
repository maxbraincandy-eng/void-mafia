/**
 * ჯაშუში — the way in, on the shared table entry (components/ui/tableEntry). Spyfall's adapter: its accent, what its
 * list item carries, and the settings its engine takes (spyfallService.createMatch: 3-10 players, 1-10 rounds, 120-600 s of talk).
 * `prefix` is 'spyfall' (the invite id and the test ids); the socket events are the store's own `spy:*`.
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { useSpyfallStore } from '@/store/spyfallStore';
import type { SpyfallListItem, SpyfallWatchItem } from '@/types/spyfall';

export const SPYFALL_ACCENT = '#ff5d6c';
export const SPYFALL_ACCENT2 = '#7c3aed';

export const spyfallAdapter: TableEntryAdapter<SpyfallListItem, SpyfallWatchItem> = {
  prefix: 'spyfall', name: 'ჯაშუში', accent: SPYFALL_ACCENT, accent2: SPYFALL_ACCENT2,
  store: useSpyfallStore as unknown as TableEntryAdapter<SpyfallListItem, SpyfallWatchItem>['store'],
  roomChips: r => [
    ...(r.rounds != null ? [{ icon: 'repeat' as const, label: `${r.rounds} რაუნდი` }] : []),
    ...(r.discussSeconds != null ? [{ icon: 'clock' as const, label: `${Math.round(r.discussSeconds / 60)} წთ`, detail: `განხილვა: ${Math.round(r.discussSeconds / 60)} წთ` }] : []),
  ],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: [3, 4, 5, 6, 8, 10], default: 8 },
    { kind: 'choice', key: 'rounds', testKey: 'rounds', label: 'რაუნდების რაოდენობა', icon: 'repeat', values: [1, 2, 3, 5, 7, 10], default: 3 },
    { kind: 'choice', key: 'discussSeconds', testKey: 'discuss', label: 'განხილვის დრო (წმ)', icon: 'clock', values: [120, 180, 300, 420, 600], default: 300 },
  ],
};

export function SpyfallEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={spyfallAdapter} onDone={onDone} onRecord={onRecord} />;
}
