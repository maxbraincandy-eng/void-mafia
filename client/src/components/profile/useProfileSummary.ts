import { useCallback, useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import type { Res, UserGift } from '@/types/index';

export interface KingStanding { points: number; rank: number; games: number; wins: number; byGame: Record<string, number> }
export interface ProfileSummary {
  profileId: string;
  xp: number; level: number; xpIntoLevel: number; xpForLevel: number; xpToNextLevel: number; atMaxLevel: boolean;
  aura: { tier: string; label: string; color: string } | null;
  king: { all: KingStanding | null; season: KingStanding | null; seasonKey: string; daysLeft: number };
  favorites: UserGift[];
  together: { total: number; games: Array<{ game: string; count: number }>; since: number } | null;
  daily: { claimed: boolean; amount: number; resetsAt: number } | null;
}

/** Level, XP and ranking of one player as the server has them now. `null` while loading (or if it could not be). */
export function useProfileSummary(profileId: string | null | undefined): { summary: ProfileSummary | null; reload: () => void } {
  const [summary, setSummary] = useState<ProfileSummary | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!profileId) { setSummary(null); return; }
    let alive = true;
    emitWithAck<{ profileId: string }, Res<ProfileSummary>>('profile:summary', { profileId })
      .then(r => { if (alive && r.ok) setSummary(r.data); })
      .catch(() => { /* the card shows what the public profile already has */ });
    return () => { alive = false; };
  }, [profileId, n]);
  const reload = useCallback(() => setN(x => x + 1), []);
  return { summary: summary && summary.profileId === profileId ? summary : null, reload };
}
