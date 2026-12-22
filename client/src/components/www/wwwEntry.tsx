/**
 * რა? სად? როდის? — the way in, on the shared table entry (components/ui/tableEntry). WWW's adapter: its accent, what its
 * list item carries, and the settings its engine takes (wwwService.createMatch: 10 or 15 questions, 20-120 s of discussion,
 * whether the table may be watched). The two teams are picked in the lobby; the creator is the host, on no team.
 */
import { TableEntry, type TableEntryAdapter, type EntryHost } from '@/components/ui/tableEntry';
import { useWWWStore } from '@/store/wwwStore';
import type { WWWListItem, WWWWatchItem } from '@/types/www';

export const WWW_ACCENT = '#c084fc';
export const WWW_ACCENT2 = '#a855f7';

export const wwwAdapter: TableEntryAdapter<WWWListItem, WWWWatchItem> = {
  prefix: 'www', name: 'რა? სად? როდის?', accent: WWW_ACCENT, accent2: WWW_ACCENT2,
  store: useWWWStore as unknown as TableEntryAdapter<WWWListItem, WWWWatchItem>['store'],
  roomChips: r => [
    ...(r.questionsCount != null ? [{ icon: 'target' as const, label: `${r.questionsCount} კითხვა` }] : []),
    { icon: 'users' as const, label: '2 გუნდი', detail: 'ორი გუნდი, ჰოსტი წამყვანია' },
  ],
  createFields: [
    { kind: 'choice', key: 'questionsCount', testKey: 'questions', label: 'კითხვების რაოდენობა', icon: 'target', values: [10, 15], default: 10 },
    { kind: 'choice', key: 'discussionSeconds', testKey: 'discuss', label: 'განხილვის დრო (წმ)', icon: 'clock', values: [30, 60, 90, 120], default: 60 },
    { kind: 'toggle', key: 'spectatorsAllowed', label: 'მაყურებლები', hint: 'სხვებს შეეძლებათ თამაშის ყურება', default: true },
  ],
};

export function WWWEntry({ onDone, onRecord, host }: { onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  return <TableEntry host={host} adapter={wwwAdapter} onDone={onDone} onRecord={onRecord} />;
}
