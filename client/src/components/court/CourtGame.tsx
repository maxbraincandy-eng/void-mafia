import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useCourtStore } from '@/store/courtStore';
import { useGameDock } from '@/store/gameDockStore';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './courtEntry';
import { RoomScreen } from './CourtRoom';
import { S, GUIDE, ROLE } from './courtStrings';
import { C, CourtIcon, PAGE_BG, KEYFRAMES, Panel, Btn, Label } from './courtUi';
import type { CourtRole } from '@/types/court';

/** «სასამართლო»: the whole game, as one full-screen overlay. */
export function CourtGame({ onClose }: { onClose: () => void }) {
  const room = useCourtStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<'home' | 'rooms' | 'how'>('home');
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useCourtStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => setScreen('home'), []);

  const body = room ? <RoomScreen hidden={hidden} onLeft={toHome} />
    : screen === 'rooms' ? <OnlineHome onBack={toHome} />
      : screen === 'how' ? (
        <Shell title={GUIDE.title} sub={S.how} onClose={toHome} back>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
              {GUIDE.cards.map((c, i) => <Panel key={i}><p className="font-display" style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>{c.icon} {c.text}</p></Panel>)}
              <Panel>{(Object.keys(ROLE) as CourtRole[]).map(r => <p key={r} style={{ fontSize: 12.5, lineHeight: 1.55, margin: '0 0 8px' }}><Label>{ROLE[r].emoji} {ROLE[r].name}</Label>{ROLE[r].long}</p>)}</Panel>
            </div>
          </div>
        </Shell>
      ) : (
        <Shell title={S.title} sub="⚖️" onClose={onClose}>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="mx-auto w-full flex flex-col text-center" style={{ maxWidth: 460, padding: '24px 16px', gap: 12 }}>
              <div className="flex justify-center"><CourtIcon size={120} /></div>
              <p className="font-display font-black" style={{ fontSize: 30, margin: 0, color: C.goldHi }}>{S.title}</p>
              <p style={{ fontSize: 13.5, lineHeight: 1.65, color: C.ink, margin: '0 0 8px' }}>{S.tagline}</p>
              <Btn testId="court-play-online" onClick={() => setScreen('rooms')} style={{ width: '100%', minHeight: 58 }}>{S.play}</Btn>
              <Btn tone="ghost" onClick={() => setScreen('how')} style={{ width: '100%' }}>{S.how}</Btn>
            </div>
          </div>
        </Shell>
      );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={S.title} data-court="1" className="fixed inset-0 z-[730] select-none" data-testid="court-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      <style>{KEYFRAMES}</style>
      {body}
    </div>,
    document.body,
  );
}
