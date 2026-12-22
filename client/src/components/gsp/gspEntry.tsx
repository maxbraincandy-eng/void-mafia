/**
 * ჭორიანი სოფელი (Gossip) — the way in, on the shared table entry (components/ui/tableEntry). Gossip's adapter: its accent, the bots a
 * room has, and no create settings (roles and timers are the host's choices in the lobby). The page behind is light, so the
 * entry sits on a dark plate.
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useGspStore } from '@/store/gspStore';
import type { GspListItem, GspWatchItem } from '@/types/gsp';
import { S } from './gspStrings';
import { ACCENT } from './gspUi';

export const gspAdapter = vgAdapter<GspListItem, GspWatchItem>({
  prefix: 'gsp', name: S.title, accent: ACCENT, accent2: '#d97706', store: useGspStore,
  roomChips: r => ((r.bots ?? 0) > 0 ? [{ icon: 'users', label: `ბოტი: ${r.bots}` }] : []),
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={gspAdapter} store={useGspStore} onBack={onBack} sub={S.homeSub} plate />;
}
