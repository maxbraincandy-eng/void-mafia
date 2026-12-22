/**
 * მაფიის აუქციონი — the way in, on the shared table entry (components/ui/tableEntry). Auction's adapter: its accent and no
 * create settings (coins, team size, twists... are the host's choices in the lobby, see AucRoom's SettingsPanel).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useAucStore } from '@/store/aucStore';
import type { AucListItem, AucWatchItem } from '@/types/auc';
import { ACCENT } from './aucUi';

export const aucAdapter = vgAdapter<AucListItem, AucWatchItem>({
  prefix: 'auc', name: 'მაფიის აუქციონი', accent: ACCENT, accent2: '#ff9f1c', store: useAucStore, roomChips: () => [],
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={aucAdapter} store={useAucStore} onBack={onBack} sub="2–12 მოთამაშე · ხმით" />;
}
