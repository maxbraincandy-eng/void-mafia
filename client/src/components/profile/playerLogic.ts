/** The pure parts of another player's profile (player/PlayerSheet.tsx). */
import { dateKa, medals, type Medal, type MedalInput } from './logic.ts';

export type FriendState = 'none' | 'sent' | 'received' | 'friends';
/** The server says friends / request_sent / request_received; older types said accepted / pending_*. */
export function friendState(raw: string | null | undefined): FriendState {
  if (raw === 'friends' || raw === 'accepted') return 'friends';
  if (raw === 'request_sent' || raw === 'pending_sent') return 'sent';
  if (raw === 'request_received' || raw === 'pending_received') return 'received';
  return 'none';
}

const STATUS_KA: Record<string, string> = { in_game: 'ახლა თამაშშია', spectating: 'თამაშს უყურებს', in_lounge: 'ლაუნჯშია', online: 'ონლაინ' };

/**
 * The line under the name. The server has already applied stealth (offline and no last-seen for somebody who is to
 * appear offline); then there is nothing to say, and nothing is said.
 */
export function presence(p: { isOnline?: boolean; playerStatus?: string | null; lastSeenAt?: number | null }, now = Date.now()): { online: boolean; text: string } | null {
  if (p.isOnline) return { online: true, text: STATUS_KA[p.playerStatus ?? 'online'] ?? 'ონლაინ' };
  if (p.lastSeenAt && p.lastSeenAt > 0) return { online: false, text: `ბოლოს ონლაინ: ${dateKa(p.lastSeenAt, now)}` };
  return null;
}

/** Somebody else's card shows only what they have earned: no progress bars, no empty slots. */
export const earnedMedals = (i: MedalInput): Medal[] => medals(i).filter(m => m.earned);

/** „მოთამაშეთა 90%-ზე უკეთესი“ for an IQ percentile. */
export const iqPercentileKa = (p: number): string => `მოთამაშეთა ${Math.max(0, Math.min(99, Math.round(p)))}%-ზე მაღალი`;
