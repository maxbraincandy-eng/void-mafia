import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useTokoStore } from '@/store/tokoStore';
import { useGameDock } from '@/store/gameDockStore';
import type { TkBoardRow } from '@/types/toko';
import { HomeScreen, SoloScreen, BoardScreen, HowToScreen, challengeToDuel, type SoloConfig } from './DerbyScreens';
import { OnlineHome, RoomScreen } from './DerbyRoom';
import { useDerbySound, C } from './derbyUi';

/**
 * თოკო და ქაშაყუნები — ბადის დერბი: the whole game, as one full-screen overlay.
 *
 * Seventy-five seconds on a lake full of herrings; a tap throws a net that closes where it was thrown a moment later;
 * one catch after another is a combo that multiplies what comes next; the last fifteen seconds are worth double. Alone on
 * the day's lake (the same for everybody that day — so the board is fair), against a ghost (a bot, or the best round
 * of somebody on the board), or in a room of up to six on their own phones playing the very same lake, with voice.
 */

type Screen = 'home' | 'solo' | 'rooms' | 'board' | 'how';

export function TokoGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useTokoStore(s => s.room);
  // Put aside: still in the room and on its voice, but the screen is the app's. The game gives the page back
  // (scrolling, swiping) and draws nothing but the strip across the top, which the room itself draws.
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const sound = useDerbySound();
  const [screen, setScreen] = useState<Screen>('home');
  const [solo, setSolo] = useState<SoloConfig | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const nickname = profile?.username ?? 'Player';

  // The room is gone while it was put aside (it closed, or this phone was dropped from it): nothing to come back to.
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  useEffect(() => { void useTokoStore.getState().fetchMe(); }, []);
  // Whatever way this closes, a room is not left behind with somebody's name in it.
  // (Deferred a moment: a development build pretends to unmount and mount every component once, and that is not the
  // game closing — it must not walk somebody out of a room they have just been brought into by an invitation.)
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useTokoStore.getState().leaveRoom(); }, 0); };
  }, []);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3600); return () => clearTimeout(t); }, [note]);

  const toHome = useCallback(() => { setScreen('home'); setSolo(null); void useTokoStore.getState().fetchMe(); }, []);
  const startSolo = useCallback((c: SoloConfig) => { setSolo(c); setScreen('solo'); }, []);
  const duelWith = useCallback(async (row: Pick<TkBoardRow, 'userId'> | null) => {
    if (!row) { await useTokoStore.getState().createRoom(nickname, true); return; }
    const r = await challengeToDuel(row, nickname);
    setNote(r === 'sent' ? 'მოწვევა გაიგზავნა ⚔️' : r === 'push' ? 'მოწვევა შეტყობინებით გაიგზავნა' : 'მოწვევა ვერ გაიგზავნა');
  }, [nickname]);

  let body;
  if (room) body = <RoomScreen hidden={hidden} sound={sound} onLeft={() => { setSolo(null); setScreen('rooms'); }} />;
  else if (screen === 'solo' && solo) body = <SoloScreen config={solo} sound={sound} onMenu={toHome} onBoard={() => { setSolo(null); setScreen('board'); }} onDuel={() => { void duelWith(null); }} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome}
    onGhost={(row, kind) => startSolo({ mode: 'ghost', bot: null, target: row.userId, targetName: row.username, kind })}
    onDuel={row => { void duelWith(row); }} />;
  else if (screen === 'how') body = <HowToScreen onBack={toHome} />;
  else body = <HomeScreen sound={sound} onSolo={startSolo} onRooms={() => setScreen('rooms')} onBoard={() => setScreen('board')} onHow={() => setScreen('how')} onClose={onClose} />;

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="თოკო და ქაშაყუნები" className="fixed inset-0 z-[730] select-none" data-testid="toko-root"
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
