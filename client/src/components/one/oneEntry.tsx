/**
 * აზაზელი — the way in, on the shared table entry (components/ui/tableEntry). Azazel's adapter: its accent, the bots a room
 * has, and no create settings (roles, timers and the exorcist are the host's choices in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useOneStore } from '@/store/oneStore';
import type { OneListItem, OneWatchItem } from '@/types/one';
import { S } from './oneStrings';
import { ACCENT } from './oneUi';

export const oneAdapter = vgAdapter<OneListItem, OneWatchItem>({
  prefix: 'one', name: S.title, accent: ACCENT, accent2: '#6e0f1d', store: useOneStore,
  roomChips: r => ((r.bots ?? 0) > 0 ? [{ icon: 'users', label: `ბოტი: ${r.bots}` }] : []),
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={oneAdapter} store={useOneStore} onBack={onBack} sub={S.homeSub} />;
}
