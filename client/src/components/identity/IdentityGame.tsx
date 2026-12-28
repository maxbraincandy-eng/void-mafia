import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useIdentityStore } from '@/store/identityStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './identityEntry';
import { RoomScreen } from './IdentityRoom';
import { ACCENT, INK, MUTE, PAGE_BG, SECRET_LINE, IdentityIcon } from './identityUi';

/** «IDENTITY — ვინ ვარ მე?»: the whole game as one full-screen overlay. */
type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const card = (title: string, text: string) => <Card><Label>{title}</Label><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: INK, margin: 0 }}>{text}</p></Card>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ვინ ვარ მე?" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {card('საიდუმლო', 'ყველას ერგება VOID-ის ცნობილი სახელი. შენსას ყველა ხედავს, შენ გარდა.')}
          {card('სვლა', 'შენს სვლაზე დასვი ერთი კითხვა (აირჩიე ან თავად დაწერე). ვინც იცის, პასუხობს: დიახ, არა, ნაწილობრივ ან არ ვიცი. მერე შეგიძლია სცადო «გამოცნობა». არასწორი პასუხი სვლას ასრულებს.')}
          {card('რეჟიმები', 'დუელი (2): ვინც პირველი იპოვის თავისას. წვეულება (3–12): ქულებით, სანამ დრო არ გავა ან ყველა არ გამოიცნობს. გუნდური ბრძოლა (4–12, თანაბარი გუნდები): თანაგუნდელების ვინაობას ვერ ხედავ, ერთად მსჯელობთ ხმით; პასუხობს მოწინააღმდეგე.')}
          {card('ქულები', '1-ლი ცდა 100, მე-2 80, მე-3 60, მე-4 და შემდეგ 40. +20 მინიშნების გარეშე. +10, თუ თამაშის დროის პირველ ნახევარში იპოვე. ფრეზე: ნაკლები ცდა, მერე სისწრაფე.')}
        </div>
      </div>
    </Shell>
  );
}

export function IdentityGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useIdentityStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useIdentityStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => setScreen('home'), []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} nickname={nickname} />;
  else if (screen === 'rooms') body = <OnlineHome onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="IDENTITY" sub="ვინ ვარ მე?" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 14px 20px', gap: 12 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '18px 0 6px' }}>
            <IdentityIcon size={104} />
            <p className="font-display font-black" style={{ fontSize: 24, margin: '12px 0 6px', color: '#fff', letterSpacing: '.06em' }}>ვინ <span style={{ color: ACCENT }}>ვარ</span> მე?</p>
            <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, color: MUTE, margin: 0, maxWidth: 340 }}>{SECRET_LINE}</p>
          </div>
          <BigButton tone="aqua" onClick={() => setScreen('rooms')} sub="დუელი · წვეულება · გუნდური ბრძოლა">🪪 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ვინ ვარ მე?" className="fixed inset-0 z-[730] select-none" data-testid="identity-root"
      style={{ background: PAGE_BG, color: INK, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
