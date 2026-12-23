import { useCallback, useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import type { CommunityPostV2, CommunityProfileV2, PublicProfileFull, Res, UserGift } from '@/types/index';
import type { IQPublicProfile } from '@/types/iq';

export interface PlayerData {
  /** null while loading; false when there is no such player. */
  full: PublicProfileFull | null | false;
  v2: CommunityProfileV2 | null;
  posts: CommunityPostV2[];
  gifts: UserGift[];
  giftTotal: number;
  iq: IQPublicProfile | null;
  setFull: (f: (d: PublicProfileFull) => PublicProfileFull) => void;
  setV2: (f: (d: CommunityProfileV2) => CommunityProfileV2) => void;
}

/** Everything a profile shows, asked for side by side; each part appears as it arrives. */
export function usePlayerData(id: string): PlayerData {
  const [full, setFullState] = useState<PublicProfileFull | null | false>(null);
  const [v2, setV2State] = useState<CommunityProfileV2 | null>(null);
  const [posts, setPosts] = useState<CommunityPostV2[]>([]);
  const [gifts, setGifts] = useState<{ gifts: UserGift[]; total: number }>({ gifts: [], total: 0 });
  const [iq, setIq] = useState<IQPublicProfile | null>(null);
  useEffect(() => {
    let alive = true;
    const ok = <T,>(p: Promise<Res<T>>, use: (d: T) => void, fail?: () => void) =>
      p.then(r => { if (!alive) return; if (r.ok) use(r.data); else fail?.(); }).catch(() => { if (alive) fail?.(); });
    ok<PublicProfileFull>(emitWithAck('player:public_profile', { profileId: id }), setFullState, () => setFullState(false));
    ok<CommunityProfileV2 | null>(emitWithAck('community:profile', { profileId: id }), setV2State);
    ok<CommunityPostV2[]>(emitWithAck('community:user_posts', { authorId: id }), setPosts);
    ok<{ gifts: UserGift[]; total: number }>(emitWithAck('gifts:of', { profileId: id }), setGifts);
    import('@/store/iqStore').then(({ fetchIQProfile }) => fetchIQProfile(id)).then(r => { if (alive) setIq(r); }).catch(() => {});
    return () => { alive = false; };
  }, [id]);
  const setFull = useCallback((f: (d: PublicProfileFull) => PublicProfileFull) => setFullState(d => (d ? f(d) : d)), []);
  const setV2 = useCallback((f: (d: CommunityProfileV2) => CommunityProfileV2) => setV2State(d => (d ? f(d) : d)), []);
  return { full, v2, posts, gifts: gifts.gifts, giftTotal: gifts.total, iq, setFull, setV2 };
}
