/** Voidgram's and the 3D space's door to a profile: the same sheet as everywhere else. */
import { PlayerSheet } from '@/components/profile/player/PlayerSheet';
import { useAuthStore } from '@/store/authStore';

export function ProfileModalV2({ profileId, onClose, onOpenFullProfile }: { profileId: string; onClose: () => void; onOpenFullProfile?: () => void }) {
  const mine = useAuthStore(s => s.profile?.id) === profileId;
  return <PlayerSheet profileId={profileId} onClose={onClose} onOpenOwnPage={mine ? onOpenFullProfile : undefined} />;
}
