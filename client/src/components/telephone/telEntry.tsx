/**
 * გატეხილი ტელეფონი — the way in, on the shared table entry (components/ui/tableEntry). Telephone's adapter: its accent, the
 * steps a room has, and no create settings (the engine takes none: the host chooses in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useTelStore } from '@/store/telStore';
import type { TelListItem, TelWatchItem } from '@/types/tel';
import { ACCENT } from './telUi';

export const telAdapter = vgAdapter<TelListItem, TelWatchItem>({
  prefix: 'tel', name: 'გატეხილი ტელეფონი', accent: ACCENT, accent2: '#c026a3', store: useTelStore,
  roomChips: r => [{ icon: 'repeat', label: `${r.steps} ნაბიჯი` }],
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={telAdapter} store={useTelStore} onBack={onBack} sub="4–12 მოთამაშე · ხმით" />;
}
