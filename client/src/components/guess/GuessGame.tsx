import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useGuessStore } from '@/store/guessStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './GuessOnline';
import { RoomScreen } from './GuessRoom';
import { BoardScreen } from './GuessBoard';
import { C, ACCENT, GuessIcon, PAGE_BG } from './guessUi';

/** გამოიცანი მოთამაშე: the whole game, as one full-screen overlay. Two teams, a name from the community's list, and two words (or a voice) to get it said. */

type Screen = 'home' | 'rooms' | 'board' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="გამოიცანი მოთამაშე" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>გუნდები</Label>
            {line('4-დან 12 მოთამაშემდე, ორ გუნდად: 🔴 და 🔵. ყოველ სვლაზე ერთი გუნდი თამაშობს, მთხრობელი რიგრიგობით იცვლება.')}
          </Card>
          <Card><Label>სვლა (როგორც ალიასში)</Label>
            {line('მთხრობელი აჭერს „▶ დავიწყე“-ს და ხედავს ქომუნითის მოთამაშის სახელს (მხოლოდ ის!). ხმით უხსნის თავისიანებს — სახელს ვერ იტყვის. გუნდი ყვირის, ვინ ჰგონია.')}
            {line('მთხრობელი აჭერს: ✓ სწორი (+1) ან → გამოტოვება (−1, ჰოსტს შეუძლია გამორთოს). შემდეგი სახელი მაშინვე ჩნდება.')}
          </Card>
          <Card><Label>🏁 ბოლო სახელი</Label>
            {line('დრო რომ ამოიწურება, ბოლო სახელი ყველასთვისაა — ორივე გუნდს შეუძლია იყვიროს. მთხრობელი მონიშნავს, ვინ მიხვდა პირველი: ჩვენებმა, მეტოქეებმა თუ ვერავინ.')}
          </Card>
          <Card><Label>მოგება</Label>
            {line('ვინც პირველი მიაღწევს ქულას (15/20/30) — იგებს. ჯილდო: 🎤 საუკეთესო მთხრობელი. ლიდერბორდზე — „ყველაზე ცნობადები“ და „უცნობი ჯარისკაცები“.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

export function GuessGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useGuessStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useGuessStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="გამოიცანი მოთამაშე" sub="ქომუნითის სახელები · ორი გუნდი" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <GuessIcon size={84} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '6px 0 2px', color: '#fff' }}>ვინ არის? <span style={{ color: ACCENT }}>🕵️</span></p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>ალიასივით: აუხსენი ხმით ქომუნითის მოთამაშე და გამოაცნობინე გუნდს. 4–12 მოთამაშე.</p>
          </div>
          <BigButton tone="sun" onClick={() => setScreen('rooms')} sub="ორი გუნდი · 4–12 მოთამაშე · ხმით · ყურებაც შეიძლება">🕵️ თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="გამარჯვებულები და ყველაზე ცნობადი სახელები">🥇 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="გამოიცანი მოთამაშე" className="fixed inset-0 z-[730] select-none" data-testid="guess-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
