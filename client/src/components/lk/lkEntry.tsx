/**
 * ლუდო — the way in, on the shared table entry (components/ui/tableEntry). Ludo's adapter: its accent and no create settings
 * (turn time, rules and bots are the host's choices in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useLkStore } from '@/store/lkStore';
import type { LkListItem, LkWatchItem } from '@/types/lk';
import { ACCENT } from './lkUi';

export const lkAdapter = vgAdapter<LkListItem, LkWatchItem>({
  prefix: 'lk', name: 'ლუდო', accent: ACCENT, accent2: '#1fae8a', store: useLkStore, roomChips: () => [],
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={lkAdapter} store={useLkStore} onBack={onBack} sub="2–4 მოთამაშე · ბოტები · ხმით" />;
}
