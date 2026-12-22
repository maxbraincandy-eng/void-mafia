import { MfnEntry } from './mfnEntry';

/** The rooms page: the shared table entry (mfnEntry.tsx), inside the game's own frame. */
export function OnlineHome({ onBack }: { nickname?: string; onBack: () => void }) {
  return <MfnEntry onBack={onBack} />;
}
