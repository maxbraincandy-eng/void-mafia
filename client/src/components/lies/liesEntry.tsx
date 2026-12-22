/**
 * ტყუილების ოსტატი — the way in, on the shared table entry (components/ui/tableEntry). Lies's adapter: its accent,
 * what its list item carries, and the two settings its engine takes (liesService.createMatch: 3-12 players, 1-12 rounds).
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { useLiesStore } from '@/store/liesStore';
import type { LiesListItem, LiesWatchItem } from '@/types/lies';

export const liesAdapter: TableEntryAdapter<LiesListItem, LiesWatchItem> = {
  prefix: 'lies', name: 'ტყუილების ოსტატი', accent: '#a855f7', accent2: '#6d28d9',
  store: useLiesStore as unknown as TableEntryAdapter<LiesListItem, LiesWatchItem>['store'],
  roomChips: r => [
    ...(r.rounds != null ? [{ icon: 'repeat' as const, label: `${r.rounds} რაუნდი` }] : []),
    ...((r.bots ?? 0) > 0 ? [{ icon: 'users' as const, label: `ბოტი: ${r.bots}` }] : []),
  ],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: [3, 4, 6, 8, 10, 12], default: 8 },
    { kind: 'choice', key: 'rounds', testKey: 'rounds', label: 'რაუნდების რაოდენობა', icon: 'repeat', values: [3, 5, 7, 10], default: 5 },
  ],
};

export function LiesEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={liesAdapter} onDone={onDone} onRecord={onRecord} />;
}
