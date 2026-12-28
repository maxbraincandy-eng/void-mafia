/** «გაშიფრე» — the way in, on the shared table entry (the host sets everything up in the lobby). */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useDecodeStore } from '@/store/decodeStore';
import type { DeListItem, DeWatchItem } from '@/types/decode';
import { ACCENT } from './decodeUi';

export const decodeAdapter = vgAdapter<DeListItem, DeWatchItem>({
  prefix: 'decode', name: 'გაშიფრე', accent: ACCENT, accent2: '#b35c00', store: useDecodeStore, roomChips: () => [],
});

export function OnlineHome({ onBack }: { onBack: () => void }) {
  return <VgEntryScreen adapter={decodeAdapter} store={useDecodeStore} onBack={onBack} sub="2–12 მოთამაშე · ხმით ან წერით" />;
}
