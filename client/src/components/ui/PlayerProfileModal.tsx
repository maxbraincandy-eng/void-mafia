/** The door to somebody's profile used by the app-wide popup and every game table. The view itself is PlayerSheet. */
import { AnimatePresence } from 'framer-motion';
import { PlayerSheet } from '@/components/profile/player/PlayerSheet';

export function PlayerProfileModal({ playerId, onClose }: { playerId: string | null; onClose: () => void }) {
  return <AnimatePresence>{playerId && <PlayerSheet profileId={playerId} onClose={onClose} />}</AnimatePresence>;
}
