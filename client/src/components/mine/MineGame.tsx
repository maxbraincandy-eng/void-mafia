import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useMineStore } from '@/store/mineStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './mineEntry';
import { RoomScreen } from './MineRoom';
import { INK, MUTE, PAGE_BG, MINE_LINE, MineIcon } from './mineUi';

/** «ნაღმი»: the whole game as one full-screen overlay. */
type Screen = 'home' | 'rooms' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const card = (title: string, text: string) => <Card><Label>{title}</Label><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: INK, margin: 0 }}>{text}</p></Card>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ნაღმი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {card('თამაში', 'ყუთებს რიგრიგობით ხსნით. ზოგში ნაღმია, მაგრამ არავინ იცის, რომელში. დრო თუ გაგივიდა, ყუთი შემთხვევით გაიხსნება.')}
          {card('სასჯელი', 'ვინც ნაღმს გახსნის, ოთახის «სასჯელს» ასრულებს ხმით. დანარჩენები აჭერენ «შეასრულა» ან «არა». თამაშში ერთხელ შეგიძლია «უარი» თქვა, ოღონდ ქულებს დაკარგავ.')}
          {card('სპეციალური ყუთები', '🛡️ ფარი ერთ ნაღმს შთანთქავს · ⏭️ შემდეგი სვლას ტოვებს · 🔄 რიგი ტრიალდება · ✌️ შემდეგი ორ ყუთს ხსნის · 📡 ერთი რიგის ნაღმებს მხოლოდ შენ ხედავ · 👉 ირჩევ, ვინ გახსნის შემდეგ. ჰოსტი თითოეულს რთავს ან თიშავს.')}
          {card('ფორმატი', '«ერთი რაუნდი»: სანამ ყველა ნაღმი არ აფეთქდება. «სერია»: რამდენიმე რაუნდი. «ბოლო გადარჩენილი»: აფეთქებული თამაშიდან გადის. მაყურებლები და გასულები ვარაუდობენ, ვინ აფეთქდება შემდეგ.')}
        </div>
      </div>
    </Shell>
  );
}

export function MineGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useMineStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useMineStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => setScreen('home'), []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} nickname={nickname} />;
  else if (screen === 'rooms') body = <OnlineHome onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="ნაღმი" sub="2–16 მოთამაშე" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 14px 20px', gap: 12 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '18px 0 6px' }}>
            <MineIcon size={104} />
            <p className="font-display font-black" style={{ fontSize: 26, margin: '12px 0 6px', color: '#fff', letterSpacing: '.04em' }}>ნაღმი</p>
            <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, color: MUTE, margin: 0, maxWidth: 340 }}>{MINE_LINE}</p>
          </div>
          <BigButton tone="aqua" onClick={() => setScreen('rooms')} sub="ყუთები · ნაღმები · სასჯელი">💣 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ნაღმი" className="fixed inset-0 z-[730] select-none" data-testid="mine-root"
      style={{ background: PAGE_BG, color: INK, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
