/**
 * დახაზე და გამოიცანი — the way in, on the shared table entry (components/ui/tableEntry). Draw's adapter: its accent, what its
 * list item carries, and the settings its engine takes (drawService.createMatch: 2-12 players, 1-8 rounds, 30-120 s of drawing).
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { useDrawStore } from '@/store/drawStore';
import type { DrawListItem, DrawWatchItem } from '@/types/draw';

export const DRAW_ACCENT = '#ff8c26';
export const DRAW_ACCENT2 = '#ff5d6c';

export const drawAdapter: TableEntryAdapter<DrawListItem, DrawWatchItem> = {
  prefix: 'draw', name: 'დახაზე და გამოიცანი', accent: DRAW_ACCENT, accent2: DRAW_ACCENT2,
  store: useDrawStore as unknown as TableEntryAdapter<DrawListItem, DrawWatchItem>['store'],
  roomChips: r => [
    ...(r.rounds != null ? [{ icon: 'repeat' as const, label: `${r.rounds} რაუნდი` }] : []),
    ...(r.drawSeconds != null ? [{ icon: 'clock' as const, label: `${r.drawSeconds}წმ`, detail: `ხატვის დრო: ${r.drawSeconds}წმ` }] : []),
  ],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: [2, 4, 6, 8, 10, 12], default: 8 },
    { kind: 'choice', key: 'rounds', testKey: 'rounds', label: 'რაუნდების რაოდენობა', icon: 'repeat', values: [1, 2, 3, 5, 8], default: 3 },
    { kind: 'choice', key: 'drawSeconds', testKey: 'draw', label: 'ხატვის დრო (წმ)', icon: 'clock', values: [30, 45, 70, 90, 120], default: 70 },
  ],
};

export function DrawEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={drawAdapter} onDone={onDone} onRecord={onRecord} />;
}
