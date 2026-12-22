/**
 * გამოიცანი მოთამაშე — the way in, on the shared table entry (components/ui/tableEntry). Guess's adapter: its accent and no
 * create settings (teams and the host's settings are chosen in the lobby).
 */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useGuessStore } from '@/store/guessStore';
import type { GuessListItem, GuessWatchItem } from '@/types/guess';
import { ACCENT } from './guessUi';

export const guessAdapter = vgAdapter<GuessListItem, GuessWatchItem>({
  prefix: 'guess', name: 'გამოიცანი მოთამაშე', accent: ACCENT, accent2: '#4c1d95', store: useGuessStore, roomChips: () => [],
});

/** The rooms step of the game's overlay. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <VgEntryScreen adapter={guessAdapter} store={useGuessStore} onBack={onBack} sub="4–12 მოთამაშე · ორი გუნდი · ხმით" />;
}
