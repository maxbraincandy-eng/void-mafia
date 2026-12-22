/** «სასამართლო» — the way in, on the shared table entry (components/ui/tableEntry). */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useCourtStore } from '@/store/courtStore';
import type { CourtListItem, CourtWatchItem } from '@/types/court';
import { S } from './courtStrings';
import { ACCENT } from './courtUi';

export const courtAdapter = vgAdapter<CourtListItem, CourtWatchItem>({
  prefix: 'court', name: S.title, accent: ACCENT, accent2: '#8a5a1f', store: useCourtStore,
  roomChips: r => [{ icon: 'clock', label: `${S.rounds}: ${r.rounds}` }, ...((r.bots ?? 0) > 0 ? [{ icon: 'users' as const, label: `ბოტი: ${r.bots}` }] : [])],
});

export function OnlineHome({ onBack }: { onBack: () => void }) {
  return <VgEntryScreen adapter={courtAdapter} store={useCourtStore} onBack={onBack} sub={S.homeSub} />;
}
