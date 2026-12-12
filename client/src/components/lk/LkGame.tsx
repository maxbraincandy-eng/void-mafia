import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useLkStore } from '@/store/lkStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { OnlineHome } from './LkOnline';
import { RoomScreen } from './LkRoom';
import { LeadersScreen } from './LkLeaders';
import { C, ACCENT, LkIcon, PAGE_BG, LK_CSS } from './lkUi';

/** ლუდო: the whole game, as one full-screen overlay (the dock draws it). Rooms of two to four, bots, spectators, voice. */

type Screen = 'home' | 'rooms' | 'how' | 'board';

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ლუდო" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>მიზანი</Label>
            {line('ოთხივე ფიგურა შეიყვანე ცენტრში, სახლში. ვინც პირველი შეიყვანს — 🥇. თამაში გრძელდება, სანამ ერთი მოთამაშე არ დარჩება.')}
          </Card>
          <Card><Label>სვლა</Label>
            {line('გააგორე კამათელი და აირჩიე ფიგურა. ფიგურის გასაყვანად 6 უნდა მოგივიდეს (ჰოსტს შეუძლია გამორთოს).')}
            {line('6 — კიდევ ერთი გაგორება. სამი 6 ზედიზედ — სვლა იკარგება.')}
            {line('სახლში ზუსტი რიცხვით შედიხარ. თუ სვლა არ გაქვს, რიგი გადადის.')}
          </Card>
          <Card><Label>დაჭერა</Label>
            {line('თუ მოწინააღმდეგის ერთ ფიგურას დააჯდები, ის თავის ბუდეში ბრუნდება — შენ კი კიდევ ერთხელ აგორებ. დაცულია ⭐ და ფერადი სტარტის უჯრები, ასევე ორი ერთნაირი ფერის ფიგურა ერთ უჯრაზე (ბლოკი).')}
          </Card>
          <Card><Label>ოთახი</Label>
            {line('2-დან 4 მოთამაშემდე, ბოტებიც შეიძლება. თუ დაიგვიანე, სერვერი შენ მაგივრად გააგორებს და ითამაშებს; სამჯერ ზედიზედ — ავტოპილოტი ირთვება (ღილაკით დაბრუნდები). მაყურებლადაც შეიძლება შესვლა.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

export function LkGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useLkStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useLkStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else if (screen === 'board') body = <LeadersScreen onBack={toHome} />;
  else body = (
    <Shell title="ლუდო" sub="🎲 კლასიკური ლუდო მეგობრებთან" onClose={onClose}>
      <style>{LK_CSS}</style>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <LkIcon size={96} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '8px 0 2px', color: '#fff' }}>გააგორე და მოიგე <span style={{ color: ACCENT }}>🎲</span></p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>ოთხი ფერი, ოთხი ფიგურა — პირველმა შეიყვანე სახლში. 2–4 მოთამაშე, ბოტები, ხმა, მაყურებლები.</p>
          </div>
          <BigButton tone="green" onClick={() => setScreen('rooms')} sub="ოთახი 2–4 მოთამაშემდე · ბოტებით · ხმით · ყურებაც შეიძლება">🎲 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="ვინ იგებს ყველაზე ხშირად">🏆 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ლუდო" className="fixed inset-0 z-[730] select-none" data-testid="lk-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
