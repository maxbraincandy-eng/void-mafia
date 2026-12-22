/**
 * Codenames — the way in, on the shared table entry (components/ui/tableEntry). Its adapter: the accent, and the one setting
 * its engine takes (codenamesService.createMatch: 4-16 players; the two teams are made in the lobby).
 * `prefix` is 'codenames' (the invite id and the test ids); the socket events are the store's own `cn:*`.
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { useCodenamesStore } from '@/store/codenamesStore';
import type { CnListItem, CnWatchItem } from '@/types/codenames';

export const CN_ACCENT = '#c084fc';
export const CN_ACCENT2 = '#4d9fff';

export const codenamesAdapter: TableEntryAdapter<CnListItem, CnWatchItem> = {
  prefix: 'codenames', name: 'Codenames', accent: CN_ACCENT, accent2: CN_ACCENT2,
  store: useCodenamesStore as unknown as TableEntryAdapter<CnListItem, CnWatchItem>['store'],
  roomChips: () => [{ icon: 'users', label: '2 გუნდი', detail: 'ორი გუნდი: სპაიმასტერი და აგენტები' }],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: [4, 6, 8, 10, 12, 16], default: 8 },
  ],
};

export function CodenamesEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={codenamesAdapter} onDone={onDone} onRecord={onRecord} />;
}
