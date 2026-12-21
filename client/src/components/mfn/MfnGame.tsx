import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useMfnStore } from '@/store/mfnStore';
import { useGameDock } from '@/store/gameDockStore';
import { OnlineHome } from './MfnOnline';
import { RoomScreen } from './MfnRoom';
import { S, GUIDE, ROLE, ROLE_ORDER } from './mfnStrings';
import { RoleCard, MfnIcon } from './mfnArt';
import { C, PAGE_BG, KEYFRAMES, Frame, Panel, Btn, SmallLabel } from './mfnUi';
import { RoleInfo } from './MfnRoles';
import type { MfnRole } from '@/types/mfn';

/** მაფიის ღამე: the whole game, as one full-screen overlay. */
type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const [info, setInfo] = useState<MfnRole | null>(null);
  return (
    <Frame title={GUIDE.title} sub={S.how} onBack={onBack}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {GUIDE.cards.map((c, i) => <Panel key={i}><p className="font-display font-bold" style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>{c.icon} {c.text}</p></Panel>)}
          <SmallLabel>{S.guideRoles}</SmallLabel>
          <div className="flex flex-wrap" style={{ gap: 10 }}>
            {ROLE_ORDER.map(r => <button key={r} onClick={() => setInfo(r)} aria-label={ROLE[r].name} className="active:scale-95 transition-transform" style={{ background: 'none' }}><RoleCard role={r} size={86} /></button>)}
          </div>
        </div>
      </div>
      {info && <RoleInfo role={info} onClose={() => setInfo(null)} />}
    </Frame>
  );
}

export function MfnGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useMfnStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useMfnStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Frame title={S.title} sub="🌙" onBack={onClose}>
      <div className="relative flex-1 min-h-0 overflow-y-auto">
        <div className="relative mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '14px 0 6px', gap: 8 }}>
            <MfnIcon size={104} />
            <p className="font-display font-black" style={{ fontSize: 30, margin: '6px 0 0', color: C.gold, textShadow: '0 3px 0 rgba(0,0,0,.5)' }}>{S.title}</p>
            <p className="font-display" style={{ fontSize: 13, color: C.ink, margin: 0, maxWidth: 340, lineHeight: 1.6, opacity: 0.85 }}>{S.tagline}</p>
          </div>
          <Btn onClick={() => setScreen('rooms')} sub={S.playSub} testId="mfn-play-online">{S.play}</Btn>
          <Btn tone="ghost" onClick={() => setScreen('how')} testId="mfn-how">{S.how}</Btn>
          <div className="flex justify-center" style={{ gap: 8, marginTop: 10 }}>
            {(['don', 'police', 'doctor', 'mafia'] as MfnRole[]).map((r, i) => <div key={r} style={{ transform: `rotate(${(i - 1.5) * 6}deg)` }}><RoleCard role={r} size={66} /></div>)}
          </div>
        </div>
      </div>
    </Frame>
  );
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={S.title} data-mfn="1" className="fixed inset-0 z-[730] select-none" data-testid="mfn-root" style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      <style>{KEYFRAMES}</style>
      {body}
    </div>,
    document.body,
  );
}
