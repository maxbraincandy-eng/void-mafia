import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useIceStore } from '@/store/iceStore';
import { useGameDock } from '@/store/gameDockStore';
import { HomeScreen, HowToScreen } from './IceScreens';
import { OnlineHome, RoomScreen } from './IceRoom';
import { useIceSound, C } from './iceUi';

/**
 * ყინულის ბიძგი: the whole game, as one full-screen overlay.
 *
 * Four riders — სენსეი on his Mercedes, ყაველა on the blue star, მაზანა in her pan, თოკო on a herring — on one round
 * floe of ice, ramming each other into the sea. Rooms of two to four on their own phones with a voice (everybody for
 * themself, or two teams), computer players to fill a seat or to practise against, and watchers. Five rounds won, or a
 * team's five, take the match.
 */

type Screen = 'home' | 'rooms' | 'how';

export function IceGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useIceStore(s => s.room);
  // Put aside: still in the room and on its voice, but the screen is the app's. The game gives the page back
  // (scrolling, swiping) and draws nothing but the strip across the top, which the room itself draws.
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const sound = useIceSound();
  const [screen, setScreen] = useState<Screen>('home');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const error = useIceStore(s => s.error);
  const nickname = profile?.username ?? 'Player';

  // The room is gone while it was put aside (it closed, or this phone was dropped from it): nothing to come back to.
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  // Whatever way this closes, a room is not left behind with somebody's name in it.
  // (Deferred a moment: a development build pretends to unmount and mount every component once, and that is not the
  // game closing — it must not walk somebody out of a room they have just been brought into by an invitation.)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useIceStore.getState().leaveRoom(); }, 0); };
  }, []);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3600); return () => clearTimeout(t); }, [note]);

  const toHome = useCallback(() => { setScreen('home'); }, []);

  /** Practice: a room of one with three computer players, started at once. */
  const practice = useCallback(async () => {
    setBusy(true);
    const st = useIceStore.getState();
    try {
      st.clearError();
      if (!(await st.createRoom(nickname, 'solo'))) return;
      for (let i = 0; i < 3; i++) await useIceStore.getState().act('add_bot');
      if (!(await useIceStore.getState().start())) setNote('ვარჯიში ვერ დაიწყო');
    } finally { setBusy(false); }
  }, [nickname]);

  let body;
  if (room) body = <RoomScreen hidden={hidden} sound={sound} onLeft={() => { setScreen('home'); }} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'how') body = <HowToScreen onBack={toHome} />;
  else body = <HomeScreen sound={sound} busy={busy} error={error} onOnline={() => setScreen('rooms')} onPractice={() => { sound.unlock(); void practice(); }} onHow={() => setScreen('how')} onClose={onClose} />;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ყინულის ბიძგი" className="fixed inset-0 z-[730] select-none" data-testid="ice-root"
      onPointerDown={() => sound.unlock()}
      style={{ background: `radial-gradient(900px 520px at 80% -10%, #1d6fb8 0, transparent 60%), ${C.bg}`, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
      {note && (
        <div role="status" className="absolute left-0 right-0 flex justify-center pointer-events-none" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 56px)', zIndex: 60 }}>
          <p className="font-display font-bold" style={{ fontSize: 13, margin: 0, padding: '8px 16px', borderRadius: 999, background: 'rgba(6,28,70,0.96)', border: `1px solid ${C.line}`, color: C.ink }}>{note}</p>
        </div>
      )}
    </div>,
    document.body,
  );
}
