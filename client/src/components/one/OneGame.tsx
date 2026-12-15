import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useOneStore } from '@/store/oneStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { OnlineHome } from './OneOnline';
import { RoomScreen } from './OneRoom';
import { S, ROLE, ROLE_ORDER, GUIDE } from './oneStrings';
import { C, MOON, OneIcon, PAGE_BG, KEYFRAMES, Moon, Stars } from './oneUi';

/** ერთი ღამე: the whole game, as one full-screen overlay. One night, one day, one vote — and the final card decides. */

type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  return (
    <Shell title={GUIDE.title} sub={S.how} onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {GUIDE.cards.map((c, i) => <Card key={i}><p className="font-display font-bold" style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0, color: C.ink }}>{c.icon} {c.text}</p></Card>)}
          <Card><Label>{S.rolesInGame}</Label>
            {ROLE_ORDER.map(r => <p key={r} className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: '0 0 6px', color: C.ink }}><b style={{ color: ROLE[r].color }}>{ROLE[r].emoji} {ROLE[r].name}</b> — {ROLE[r].long}</p>)}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

export function OneGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useOneStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useOneStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title={S.title} sub="🌙" onClose={onClose}>
      <div className="relative flex-1 min-h-0 overflow-y-auto">
        <Stars />
        <div className="relative mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '6px 0 4px', gap: 4 }}>
            <Moon size={86} />
            <p className="font-display font-black" style={{ fontSize: 22, margin: '6px 0 2px', color: MOON }}>{S.title}</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330, lineHeight: 1.5 }}>{S.tagline}</p>
          </div>
          <BigButton tone="aqua" onClick={() => setScreen('rooms')} sub={S.playSub}>{S.play}</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>{S.how}</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={S.title} className="fixed inset-0 z-[730] select-none" data-testid="one-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      <style>{KEYFRAMES}</style>
      {body}
    </div>,
    document.body,
  );
}
export { OneIcon };
