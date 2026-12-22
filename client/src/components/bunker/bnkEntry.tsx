/**
 * ბუნკერი — the way in, on the shared table entry (components/ui/tableEntry). Bunker's adapter: its accent, the bots a room
 * has, and no create settings (rounds, timers and the catastrophe are the host's choices in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useBnkStore } from '@/store/bnkStore';
import type { BnkListItem, BnkWatchItem } from '@/types/bnk';
import { S } from './bnkStrings';
import { ACCENT } from './bnkUi';

export const bnkAdapter = vgAdapter<BnkListItem, BnkWatchItem>({
  prefix: 'bnk', name: S.title, accent: ACCENT, accent2: '#7a5d00', store: useBnkStore,
  roomChips: r => ((r.bots ?? 0) > 0 ? [{ icon: 'users', label: `ბოტი: ${r.bots}` }] : []),
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={bnkAdapter} store={useBnkStore} onBack={onBack} sub={S.homeSub} />;
}
