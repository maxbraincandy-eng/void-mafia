import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useOneStore } from '@/store/oneStore';
import { useGameDock } from '@/store/gameDockStore';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './OneOnline';
import { RoomScreen } from './OneRoom';
import { S, ROLE, GUIDE } from './oneStrings';
import { C, BONE, GLOW, OneIcon, PAGE_BG, KEYFRAMES, Mist, Eyes, Panel as Card, RiteButton, SmallLabel as Label } from './oneUi';

/** აზაზელი: the whole game, as one full-screen overlay. The evil is in one of you; every night it moves; find it and cast it out. */

type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  return (
    <Shell title={GUIDE.title} sub={S.how} onClose={onBack} back>
      <div className="relative flex-1 min-h-0 overflow-y-auto">
        <Mist />
        <div className="relative mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {GUIDE.cards.map((c, i) => <Card key={i}><p className="font-display font-bold" style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0, color: C.ink }}>{c.icon} {c.text}</p></Card>)}
          <Card><Label>{S.rolesInGame}</Label>
            {(['azazel', 'exorcist', 'citizen'] as const).map(r => <p key={r} className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: '0 0 8px', color: C.ink }}><b style={{ color: ROLE[r].color }}>{ROLE[r].emoji} {ROLE[r].name}</b> — {ROLE[r].long}</p>)}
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
    <Shell title={S.title} sub="😈" onClose={onClose}>
      <div className="relative flex-1 min-h-0 overflow-y-auto">
        <Mist strong />
        <div className="relative mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '14px 0 8px', gap: 6 }}>
            <Eyes size={150} />
            <p className="font-display font-black" style={{ fontSize: 30, margin: '10px 0 2px', color: BONE, letterSpacing: 2, textShadow: `0 0 22px ${GLOW}`, animation: 'azGlitch 5s infinite' }}>{S.title}</p>
            <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: 0, maxWidth: 330, lineHeight: 1.6 }}>{S.tagline}</p>
          </div>
          <RiteButton onClick={() => setScreen('rooms')} sub={S.playSub} testId="one-play-online" style={{ width: '100%', minHeight: 58 }}>{S.play}</RiteButton>
          <RiteButton tone="ghost" onClick={() => setScreen('how')} style={{ width: '100%' }}>{S.how}</RiteButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={S.title} data-az="1" className="fixed inset-0 z-[730] select-none" data-testid="one-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      <style>{KEYFRAMES}</style>
      {body}
    </div>,
    document.body,
  );
}
export { OneIcon };
