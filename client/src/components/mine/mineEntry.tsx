/** «ნაღმი» — the way in, on the shared table entry (the host sets the board and the «სასჯელი» in the lobby). */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useMineStore } from '@/store/mineStore';
import type { MineListItem, MineWatchItem } from '@/types/mine';
import { ACCENT } from './mineUi';

export const mineAdapter = vgAdapter<MineListItem, MineWatchItem>({
  prefix: 'mine', name: 'ნაღმი', accent: ACCENT, accent2: '#8a1f1f', store: useMineStore, roomChips: () => [],
});

export function OnlineHome({ onBack }: { onBack: () => void }) {
  return <VgEntryScreen adapter={mineAdapter} store={useMineStore} onBack={onBack} sub="2–16 მოთამაშე · ხმით" />;
}
