import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAgStore } from '@/store/agStore';
import { useAuthStore } from '@/store/authStore';
import { useGameDock } from '@/store/gameDockStore';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './agEntry';
import { RoomScreen } from './AgRoom';
import { AgRecorder } from './AgRecorder';
import { AgRanks } from './AgRanks';
import { S, GUIDE } from './agStrings';
import { AgIcon, Village } from './agArt';
import { unlockAudio, loadClips } from './agAudio';
import { C, PAGE_BG, KEYFRAMES, Panel, Btn } from './agUi';

/** «არისტოკრატები და გლეხები»: the whole game, as one full-screen overlay. */
export function AgGame({ onClose }: { onClose: () => void }) {
  const room = useAgStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const owner = useAuthStore(s => s.profile?.moderatorLevel === 'owner');
  const [screen, setScreen] = useState<'home' | 'rooms' | 'how' | 'record' | 'ranks'>('home');
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  useEffect(() => { void loadClips(); }, []);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useAgStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => setScreen('home'), []);

  const body = room ? <RoomScreen hidden={hidden} onLeft={toHome} />
    : screen === 'rooms' ? <OnlineHome onBack={toHome} />
      : screen === 'ranks' ? <AgRanks onBack={toHome} />
      : screen === 'record' && owner ? <AgRecorder onBack={toHome} />
        : screen === 'how' ? (
          <Shell title={GUIDE.title} sub={S.how} onClose={toHome} back>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
                {GUIDE.cards.map((c, i) => <Panel key={i}><p className="font-display" style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>{c.icon} {c.text}</p></Panel>)}
              </div>
            </div>
          </Shell>
        ) : (
          <Shell title={S.title} sub="🌾" onClose={onClose}>
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="mx-auto w-full flex flex-col text-center" style={{ maxWidth: 460, padding: '12px 16px 24px', gap: 12 }}>
                <Village height={132} />
                <div className="flex justify-center" style={{ marginTop: -44, position: 'relative' }}><AgIcon size={84} /></div>
                <p className="font-display font-black" style={{ fontSize: 26, lineHeight: 1.25, margin: 0, color: C.gold }}>{S.title}</p>
                <p style={{ fontSize: 13.5, lineHeight: 1.65, color: C.ink, margin: '0 0 4px' }}>{S.tagline}</p>
                <Btn tone="gold" testId="ag-play-online" onClick={() => setScreen('rooms')} style={{ width: '100%', minHeight: 58, fontSize: 17 }}>{S.play}</Btn>
                <Btn testId="ag-ranks" onClick={() => setScreen('ranks')} style={{ width: '100%' }}>🏆 სოფლის რეიტინგი</Btn>
                <Btn onClick={() => setScreen('how')} style={{ width: '100%' }}>{S.how}</Btn>
                {owner && <Btn testId="ag-record" onClick={() => setScreen('record')} style={{ width: '100%' }}>{S.record}</Btn>}
              </div>
            </div>
          </Shell>
        );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={S.title} data-ag="1" className="fixed inset-0 z-[730] select-none" data-testid="ag-root" onPointerDownCapture={unlockAudio}
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      <style>{KEYFRAMES}</style>
      {body}
    </div>,
    document.body,
  );
}
