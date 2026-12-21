import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useTrustStore } from '@/store/trustStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './TrustOnline';
import { RoomScreen } from './TrustRoom';
import { BoardScreen } from './TrustBoard';
import { C, ACCENT, RED, TrustIcon, PAGE_BG } from './trustUi';

/** ნდობა თუ ღალატი: the whole game, as one full-screen overlay. Pairs, a pot, a talk, and a secret: 🤝 or 🗡. */

type Screen = 'home' | 'rooms' | 'board' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="ნდობა თუ ღალატი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>რაუნდი</Label>
            {line('ყოველ რაუნდში წყვილდებით (ყველა ყველას შეხვდება) და გაქვთ ქოთანი. ჯერ ხმით ილაპარაკეთ — დაარწმუნეთ, დაჰპირდით, დაემუქრეთ 😄')}
            {line('მერე ფარულად ირჩევ: 🤝 გაყოფა ან 🗡 მოპარვა. არავინ ხედავს, სანამ ორივე კონვერტი ერთად არ გაიხსნება. სანამ გაიხსნება, არჩევანის შეცვლა შეიძლება.')}
          </Card>
          <Card><Label>ვინ რას იღებს</Label>
            {line(<>🤝 + 🤝 — ქოთანი შუაზე იყოფა.</>)}
            {line(<>🗡 + 🤝 — მპარავი იღებს <b style={{ color: RED }}>მთელ ქოთანს</b>, მენდობელი — არაფერს.</>)}
            {line(<>🗡 + 🗡 — ორივე ცარიელზე რჩება.</>)}
            {line('ქოთანი ყოველ რაუნდში იზრდება (4, 6, 8…), ბოლო რაუნდი ორმაგია. ბოლოს ვისაც მეტი ქულა აქვს — იგებს; ფრეზე — ვინც მეტად ენდობოდა.')}
          </Card>
          <Card><Label>ნდობის %</Label>
            {line('ყველას ჩანს, რამდენად ხშირად ენდობოდა (ჰოსტს შეუძლია დამალოს). ბოლოს ჯილდოები: 😇 ყველაზე სანდო, 🐍 იუდა, 💔 ყველაზე მოტყუებული.')}
          </Card>
          <Card><Label>ოთახი</Label>
            {line('2-დან 12 მოთამაშემდე. კენტზე ერთი რიგრიგობით ისვენებს. ჰოსტი ირჩევს რაუნდებს (5/7/10) და საუბრის დროს. მაყურებლადაც შეიძლება შესვლა.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

export function TrustGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useTrustStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useTrustStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="ნდობა თუ ღალატი" sub="🤝 გაყოფა თუ 🗡 მოპარვა?" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <TrustIcon size={84} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '6px 0 2px', color: '#fff' }}>ვის ენდობი? <span style={{ color: ACCENT }}>🤝</span> <span style={{ color: RED }}>🗡</span></p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>წყვილებში ლაპარაკობთ, მერე ფარულად ირჩევთ — გაყოფთ ქოთანს თუ მოიპარავთ. 2–12 მოთამაშე.</p>
          </div>
          <BigButton tone="aqua" onClick={() => setScreen('rooms')} sub="ოთახი 2–12 მოთამაშემდე · ხმით · ყურებაც შეიძლება">🤝 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="გამარჯვებულები, სანდოები და მოღალატეები">🥇 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="ნდობა თუ ღალატი" className="fixed inset-0 z-[730] select-none" data-testid="trust-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
