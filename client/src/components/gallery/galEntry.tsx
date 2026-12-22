/**
 * გალერეა — the way in, on the shared table entry (components/ui/tableEntry). This is Gallery's adapter: its accent, what its
 * list item carries (the rounds) and that the engine takes no create settings (the host sets rounds / time / twists in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useGalStore } from '@/store/galStore';
import type { GalListItem, GalWatchItem } from '@/types/gal';
import { ACCENT } from './galUi';

export const galAdapter = vgAdapter<GalListItem, GalWatchItem>({
  prefix: 'gal', name: 'გალერეა', accent: ACCENT, accent2: '#c2410c', store: useGalStore,
  roomChips: r => [{ icon: 'repeat', label: `${r.rounds} რაუნდი` }],
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={galAdapter} store={useGalStore} onBack={onBack} sub="3–16 მოთამაშე · ხმით" />;
}
