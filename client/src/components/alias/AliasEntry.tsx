/**
 * ალიასი — the way in. The flow itself is the shared table entry (components/ui/tableEntry); this file is Alias's adapter:
 * its accent, what its list item carries, and the settings its engine takes (aliasService.createMatch clamps to the same ranges).
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { useAliasStore } from '@/store/aliasStore';
import type { AliasListItem, AliasWatchItem } from '@/types/alias';
import { CREATE_OPTIONS, notVor } from './aliasRooms';

export const aliasAdapter: TableEntryAdapter<AliasListItem, AliasWatchItem> = {
  prefix: 'alias', name: 'Alias', accent: '#4d9fff', accent2: '#7c3aed',
  store: useAliasStore as unknown as TableEntryAdapter<AliasListItem, AliasWatchItem>['store'],
  accept: notVor,
  roomChips: r => [
    ...(r.targetScore != null ? [{ icon: 'target' as const, label: `${r.targetScore} ქულა`, detail: `მიზანი: ${r.targetScore} ქულა` }] : []),
    ...(r.roundSeconds != null ? [{ icon: 'clock' as const, label: `${r.roundSeconds}წმ`, detail: `რაუნდი: ${r.roundSeconds}წმ` }] : []),
  ],
  createFields: [
    { kind: 'choice', key: 'maxPlayers', testKey: 'max', label: 'მოთამაშეების მაქსიმუმი', icon: 'users', values: CREATE_OPTIONS.maxPlayers, default: CREATE_OPTIONS.defaults.maxPlayers },
    { kind: 'choice', key: 'targetScore', testKey: 'target', label: 'მიზნის ქულა', icon: 'target', values: CREATE_OPTIONS.targetScore, default: CREATE_OPTIONS.defaults.targetScore },
    { kind: 'choice', key: 'roundSeconds', testKey: 'round', label: 'რაუნდის დრო (წმ)', icon: 'clock', values: CREATE_OPTIONS.roundSeconds, default: CREATE_OPTIONS.defaults.roundSeconds },
  ],
};

export function AliasEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={aliasAdapter} onDone={onDone} onRecord={onRecord} />;
}
