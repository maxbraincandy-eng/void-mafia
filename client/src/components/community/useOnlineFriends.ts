import { useState, useEffect, useCallback } from 'react';
import { usePaneActive } from '@/components/community/paneActive';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useGameStore } from '@/store/gameStore';
import { useSocialStore } from '@/store/socialStore';
import type { Friend, Res } from '@/types/index';

const ONLINE = ['online', 'in_game', 'in_lounge', 'spectating'];

/** Online friends, refreshed live. */
export function useOnlineFriends(): Friend[] {
  const [friends, setFriends] = useState<Friend[]>([]);
  const refresh = useCallback(() => {
    emitWithAck<void, Res<Friend[]>>('friend:list')
      .then(res => { if (res.ok) setFriends((res.data ?? []).filter(f => f.isOnline || ONLINE.includes(f.playerStatus ?? ''))); })
      .catch(() => {});
  }, []);
  const active = usePaneActive(); // no polling behind a hidden tab; asked again on the way back
  useEffect(() => {
    if (!active) return;
    refresh();
    const timer = setInterval(refresh, 12000);
    return () => clearInterval(timer);
  }, [refresh, active]);
  return friends;
}

/** Into the lounge or room the friend is in. */
export function joinFriend(f: Friend) {
  const p = f.presence;
  if (!p) return;
  if (p.kind === 'lounge') useSocialStore.getState().requestJoinLounge(p.code);
  else {
    const name = useAuthStore.getState().profile?.username ?? 'Player';
    useGameStore.getState().joinRoom(p.code, name).catch(() => {});
  }
}

export const statusColor = (f: Friend) =>
  f.playerStatus === 'in_game' ? '#00f5ff'
  : f.playerStatus === 'in_lounge' ? '#c084fc'
  : f.playerStatus === 'spectating' ? '#facc15'
  : '#00ff88';
