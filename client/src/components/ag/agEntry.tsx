/** «არისტოკრატები და გლეხები» — the way in, on the shared table entry (components/ui/tableEntry). */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useAgStore } from '@/store/agStore';
import type { AgListItem, AgWatchItem } from '@/types/ag';
import { S } from './agStrings';
import { ACCENT } from './agUi';

export const agAdapter = vgAdapter<AgListItem, AgWatchItem>({
  prefix: 'ag', name: S.title, accent: ACCENT, accent2: '#8a5a1f', store: useAgStore,
  roomChips: r => [{ icon: 'clock', label: `სეზონები: ${r.seasons}` }, ...((r.bots ?? 0) > 0 ? [{ icon: 'users' as const, label: `ბოტი: ${r.bots}` }] : [])],
});

export function OnlineHome({ onBack }: { onBack: () => void }) {
  return <VgEntryScreen adapter={agAdapter} store={useAgStore} onBack={onBack} sub={S.homeSub} />;
}
