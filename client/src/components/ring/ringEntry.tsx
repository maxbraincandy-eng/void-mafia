/** «ბეჭედი» — the way in, on the shared table entry (the host chooses mode and length in the lobby). */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useRingStore } from '@/store/ringStore';
import type { RingListItem, RingWatchItem } from '@/types/ring';
import { ACCENT } from './ringUi';

export const ringAdapter = vgAdapter<RingListItem, RingWatchItem>({
  prefix: 'ring', name: 'ბეჭედი', accent: ACCENT, accent2: '#8a2a55', store: useRingStore, roomChips: () => [],
});

export function OnlineHome({ onBack }: { onBack: () => void }) {
  return <VgEntryScreen adapter={ringAdapter} store={useRingStore} onBack={onBack} sub="3–16 მოთამაშე · ხმით" />;
}
