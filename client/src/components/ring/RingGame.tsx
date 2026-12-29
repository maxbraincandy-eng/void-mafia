import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useRingStore } from '@/store/ringStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './ringEntry';
import { RoomScreen } from './RingRoom';
import { INK, MUTE, PAGE_BG, RING_LINE, RingIcon } from './ringUi';

/** «ბეჭედი»: the whole game as one full-screen overlay. */
type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const card = (title: string, text: string) => <Card><Label>{title}</Label><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: INK, margin: 0 }}>{text}</p></Card>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ბეჭედი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {card('წრე', 'ყველა წრეში ზის. ერთს ბეჭედი უჭირავს და ხედავს კითხვას: «გადაეცი ბეჭედი იმას, ვინც …». დააჭირე ვინმეს და გადაეცი. საკუთარ თავს ვერ გადასცემ, ვერც იმას, ვინც ახლახან მოგცა (თუ სამზე მეტი ხართ). კითხვის შეცვლა თამაშში ერთხელ შეგიძლია.')}
          {card('თავდაცვა', 'მიმღები ხმით იცავს თავს. დანარჩენები აჭერენ «დამსახურებულია» ან «არა!». მერე ბეჭედი მისია და ახალი კითხვა ხვდება.')}
          {card('რეჟიმები', '«ღია»: კითხვას ყველა ხედავს. «საიდუმლო»: კითხვას მხოლოდ ბეჭდის მფლობელი ხედავს; გადაცემის შემდეგ სამი კითხვიდან უნდა გამოიცნოთ, რომელი იყო. სწორი პასუხი 100 ქულაა.')}
          {card('ბოლოს', 'ვის ყველაზე ხშირად ხვდა ბეჭედი, ვინ რა ტიტული მიიღო და (საიდუმლოში) ვინ გამოიცნო საუკეთესოდ. თუ დრო გავიდა, ბეჭედი შემთხვევით გადადის.')}
        </div>
      </div>
    </Shell>
  );
}

export function RingGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useRingStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useRingStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => setScreen('home'), []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} nickname={nickname} />;
  else if (screen === 'rooms') body = <OnlineHome onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="ბეჭედი" sub="3–16 მოთამაშე" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 14px 20px', gap: 12 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '18px 0 6px' }}>
            <RingIcon size={104} />
            <p className="font-display font-black" style={{ fontSize: 26, margin: '12px 0 6px', color: '#fff', letterSpacing: '.04em' }}>ბეჭედი</p>
            <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, color: MUTE, margin: 0, maxWidth: 340 }}>{RING_LINE}</p>
          </div>
          <BigButton tone="aqua" onClick={() => setScreen('rooms')} sub="ღია · საიდუმლო">💍 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ბეჭედი" className="fixed inset-0 z-[730] select-none" data-testid="ring-root"
      style={{ background: PAGE_BG, color: INK, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
