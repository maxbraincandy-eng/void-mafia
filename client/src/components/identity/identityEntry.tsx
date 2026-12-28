/** IDENTITY — the way in, on the shared table entry (the host chooses mode and time in the lobby). */
import { vgAdapter, VgEntryScreen } from '@/components/voicegames/vgEntry';
import { useIdentityStore } from '@/store/identityStore';
import type { IdListItem, IdWatchItem } from '@/types/identity';
import { ACCENT } from './identityUi';

export const identityAdapter = vgAdapter<IdListItem, IdWatchItem>({
  prefix: 'identity', name: 'ვინ ვარ მე?', accent: ACCENT, accent2: '#1e40af', store: useIdentityStore, roomChips: () => [],
});

export function OnlineHome({ onBack }: { onBack: () => void }) {
  return <VgEntryScreen adapter={identityAdapter} store={useIdentityStore} onBack={onBack} sub="2–12 მოთამაშე · ხმით" />;
}
