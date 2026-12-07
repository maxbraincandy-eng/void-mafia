import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useBxStore } from '@/store/bxStore';
import { useGameDock } from '@/store/gameDockStore';
import { HomeScreen, HowToScreen, type HomeChoice } from './BxScreens';
import { OnlineHome, RoomScreen } from './BxRoom';
import { BoardScreen } from './BxBoard';
import { LocalPlay, LocalSetup, Tournament, type LocalKind, type Plan } from './BxLocal';
import { useBxSound, PAGE_BG, C } from './bxUi';
import type { CharId } from './bxCore';

/**
 * ბალისტიქსი: the whole game, as one full-screen overlay.
 *
 * Four riders — სენსეი on a khinkali, ყაველა on the blue star, მაზანა in her pan, თოკო on a herring — guarding the four
 * sides of a neon arena and knocking balls into each other's goals. Rooms of two to four on their own phones with a voice
 * (everybody for themself, or two teams), the host choosing how far the match goes and in which arena, computer players
 * to fill a seat, watchers; and on the phone alone: against the computer, two on one phone, the tournament and practice.
 */

type Screen = 'home' | 'rooms' | 'how' | 'board' | { setup: LocalKind } | { play: Plan } | { tournament: CharId };

export function BxGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useBxStore(s => s.room);
  // Put aside: still in the room and on its voice, but the screen is the app's. The game gives the page back
  // (scrolling, swiping) and draws nothing but the strip across the top, which the room itself draws.
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const sound = useBxSound();
  const [screen, setScreen] = useState<Screen>('home');
  const error = useBxStore(s => s.error);
  const nickname = profile?.username ?? 'Player';

  // The room is gone while it was put aside (it closed, or this phone was dropped from it): nothing to come back to.
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  // Whatever way this closes, a room is not left behind with somebody's name in it.
  // (Deferred a moment: a development build pretends to unmount and mount every component once, and that is not the
  // game closing — it must not walk somebody out of a room they have just been brought into by an invitation.)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useBxStore.getState().leaveRoom(); }, 0); };
  }, []);

  const toHome = useCallback(() => { setScreen('home'); }, []);
  const choose = (c: HomeChoice) => {
    sound.unlock();
    if (c === 'online') setScreen('rooms');
    else if (c === 'how') setScreen('how');
    else if (c === 'board') setScreen('board');
    else setScreen({ setup: c });
  };

  let body;
  if (room) body = <RoomScreen hidden={hidden} sound={sound} onLeft={() => { setScreen('home'); }} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'how') body = <HowToScreen onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome} />;
  else if (typeof screen === 'object' && 'setup' in screen) {
    body = <LocalSetup kind={screen.setup} nickname={nickname} sound={sound} onBack={toHome} onStart={plan => setScreen({ play: plan })} onTournament={me => setScreen({ tournament: me })} />;
  } else if (typeof screen === 'object' && 'play' in screen) {
    const plan = screen.play;
    body = <LocalPlay key={plan.id} plan={plan} sound={sound} onDone={() => setScreen({ setup: plan.kind })} onExit={() => setScreen({ setup: plan.kind })} onAgain={() => setScreen({ play: { ...plan, id: plan.id + 1000 + Math.floor(Math.random() * 1e6) } })} />;
  } else if (typeof screen === 'object' && 'tournament' in screen) {
    body = <Tournament me={screen.tournament} nickname={nickname} sound={sound} onExit={() => setScreen({ setup: 'tournament' })} />;
  } else body = <HomeScreen sound={sound} error={error} onChoose={choose} onClose={onClose} />;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ბალისტიქსი" className="fixed inset-0 z-[730] select-none" data-testid="bx-root"
      onPointerDown={() => sound.unlock()}
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
