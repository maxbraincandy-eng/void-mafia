import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useGuessStore } from '@/store/guessStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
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
          <Card><Label>სვლა</Label>
            {line('მთხრობელი ხედავს ქომუნითის მოთამაშის სახელს (მხოლოდ ის!) და გუნდელებს უხსნის. ისინი წერენ, ვინ ჰგონიათ — ორი ასოს მერე სიიდან ჩამოიშლება სახელები, ემოჯიანი სახელის აკრეფა არ გჭირდება.')}
            {line('✍️ 2 სიტყვა: 1-ლი მინიშნებით 3 ქულა, მე-2-ით 2, მე-3-ით 1. სახელის ან მისი ნაწილის დაწერა არ შეიძლება. ასევე: 🤐 1 სიტყვა და 😀 მხოლოდ ემოჯი.')}
            {line('🎙 ხმით: თავისუფლად ლაპარაკობ, თითო სახელი 1 ქულა. თუ სახელი თქვი, მოწინააღმდეგე დააჭერს „🚨 თქვა!“ — −1.')}
          </Card>
          <Card><Label>🕵️ მოპარვა</Label>
            {line('თუ მთხრობელმა სახელი გამოტოვა (ან მესამე მინიშნების მერე 3-ჯერ შეცდნენ), მეორე გუნდს 12 წამი აქვს: თითოს ერთი ცდა. ვინც მიხვდება — მოპარული 1 ქულა.')}
          </Card>
          <Card><Label>მოგება</Label>
            {line('ვინც პირველი მიაღწევს ქულას (15/20/30) — იგებს. ჯილდოები: 🎤 საუკეთესო მთხრობელი, 🎯 გამომცნობი, 🕵️ ქურდი. ლიდერბორდზე — „ყველაზე ცნობადები“ და „უცნობი ჯარისკაცები“.')}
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
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>აუხსენი გუნდელებს ქომუნითის მოთამაშე 2 სიტყვით ან ხმით — და გამოაცნობინე. 4–12 მოთამაშე.</p>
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
