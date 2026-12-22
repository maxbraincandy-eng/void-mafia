/**
 * ნდობა თუ ღალატი — the way in, on the shared table entry (components/ui/tableEntry). Trust's adapter: its accent and no
 * create settings (the host chooses rounds and talk time in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useTrustStore } from '@/store/trustStore';
import type { TrustListItem, TrustWatchItem } from '@/types/trust';
import { ACCENT } from './trustUi';

export const trustAdapter = vgAdapter<TrustListItem, TrustWatchItem>({
  prefix: 'trust', name: 'ნდობა თუ ღალატი', accent: ACCENT, accent2: '#0f766e', store: useTrustStore, roomChips: () => [],
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={trustAdapter} store={useTrustStore} onBack={onBack} sub="2–12 მოთამაშე · ხმით" />;
}
