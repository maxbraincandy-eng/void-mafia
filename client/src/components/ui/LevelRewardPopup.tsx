import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { socket } from '@/lib/socket';
import { overlayOpen } from '@/lib/overlayGuard';
import { mergeReward, type Reward } from '@/lib/levelReward';
import { useGameStore } from '@/store/gameStore';
import { LevelMilestoneOverlay } from './LevelMilestoneOverlay';

/**
 * A new level and its coins («ლეველი N! +100 ქოინი»). It never lies over a game's controls: while anything that is
 * played is on the screen it waits, and it is shown once the player is back on the app's own pages (or on a
 * finished mafia game).
 */
export function LevelRewardPopup() {
  const [reward, setReward] = useState<Reward | null>(null);
  const [clear, setClear] = useState(false);
  const room = useGameStore(s => s.room);

  useEffect(() => {
    const on = (r: { level?: number; coins?: number }) => {
      if (r?.level && r.coins) setReward(w => mergeReward(w, { level: r.level!, coins: r.coins! }));
    };
    socket.on('level:reward' as any, on);
    return () => { socket.off('level:reward' as any, on); };
  }, []);

  const phase = room?.phase ?? null;
  useEffect(() => {
    if (!reward) { setClear(false); return; }
    const look = () => setClear(!gameOnScreen(phase));
    look();
    const iv = window.setInterval(look, 500);
    return () => window.clearInterval(iv);
  }, [reward, phase]);

  const dismiss = useCallback(() => { setReward(null); setClear(false); }, []);
  const gain = useMemo(() => (reward ? { amount: 0, newXP: 0, newLevel: reward.level, leveledUp: true, challengeCompleted: false, challengeBonus: 0 } : null), [reward]);

  if (!reward || !clear) return null;
  return createPortal(
    <div data-level-reward><LevelMilestoneOverlay gain={gain} coins={reward.coins} onDismiss={dismiss} /></div>,
    document.body,
  );
}

/** Is anything that is being played (or any full-screen panel) in front of the player? */
function gameOnScreen(phase: string | null): boolean {
  if (phase) return phase !== 'lobby' && phase !== 'game_over';
  const root = document.documentElement;
  // The app's own game screens and held rooms in front (MainApp marks these), and panels that register themselves.
  if (root.hasAttribute('data-covered') || root.hasAttribute('data-immersive') || overlayOpen()) return true;
  // Anything else laid over the pages (a game drawn straight into the body) is caught by looking at the middle of the screen.
  const at = document.elementsFromPoint(window.innerWidth / 2, window.innerHeight / 2).find(el => !el.closest('[data-level-reward]'));
  return !!at && at !== document.body && at !== root && !at.closest('.vm-app-frame');
}
