import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useGspStore } from '@/store/gspStore';
import { useGameDock } from '@/store/gameDockStore';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './GspOnline';
import { RoomScreen } from './GspRoom';
import { S, ROLE, GUIDE } from './gspStrings';
import { C, GspIcon, PAGE_BG, KEYFRAMES, Panel, Btn, Village, Sun, SmallLabel } from './gspUi';

/** ჭორიანი სოფელი: the whole game, as one full-screen overlay. Somebody in the village spreads a rumor every night; find who. */

type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  return (
    <Shell title={GUIDE.title} sub={S.how} onClose={onBack} back>
      <div className="relative flex-1 min-h-0 overflow-y-auto">
        <div className="relative mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {GUIDE.cards.map((c, i) => <Panel key={i}><p className="font-display font-bold" style={{ fontSize: 13.5, lineHeight: 1.55, margin: 0 }}>{c.icon} {c.text}</p></Panel>)}
          <Panel><SmallLabel>{S.guideRoles}</SmallLabel>
            {(['gossiper', 'villager'] as const).map(r => <p key={r} className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: '0 0 8px' }}><b style={{ color: ROLE[r].color }}>{ROLE[r].emoji} {ROLE[r].name}</b> — {ROLE[r].long}</p>)}
          </Panel>
        </div>
      </div>
    </Shell>
  );
}

export function GspGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useGspStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useGspStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title={S.title} sub="🗣" onClose={onClose}>
      <div className="relative flex-1 min-h-0 overflow-y-auto">
        <div className="relative mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px', gap: 6 }}>
            <div className="flex items-end" style={{ gap: 6 }}><GspIcon size={92} /><Sun size={44} /></div>
            <p className="font-display font-black" style={{ fontSize: 30, margin: '6px 0 2px', color: '#fff', textShadow: '0 3px 0 rgba(0,0,0,.25)' }}>{S.title}</p>
            <p className="font-display font-bold" style={{ fontSize: 13, color: '#fff', margin: 0, maxWidth: 340, lineHeight: 1.6, textShadow: '0 1px 3px rgba(0,0,0,.4)' }}>{S.tagline}</p>
          </div>
          <Btn onClick={() => setScreen('rooms')} sub={S.playSub} testId="gsp-play-online" style={{ width: '100%', minHeight: 58 }}>{S.play}</Btn>
          <Btn tone="ghost" onClick={() => setScreen('how')} style={{ width: '100%' }}>{S.how}</Btn>
          <div style={{ marginTop: 8 }}><Village night={false} /></div>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={S.title} data-gsp="1" className="fixed inset-0 z-[730] select-none" data-testid="gsp-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      <style>{KEYFRAMES}</style>
      {body}
    </div>,
    document.body,
  );
}
export { GspIcon };
