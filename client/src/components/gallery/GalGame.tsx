import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useGalStore } from '@/store/galStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { OnlineHome } from './GalOnline';
import { RoomScreen } from './GalRoom';
import { BoardScreen } from './GalBoard';
import { C, GalIcon, PAGE_BG } from './galUi';
import { TIPS } from './galTips';

/**
 * გალერეა: the whole game, as one full-screen overlay. Everybody in a room is given the same silly thing to draw and the
 * same time to draw it; the drawings are shown without names and everybody votes for the ones they like; then the names,
 * the points, the next round. Three to sixteen play, anybody else may watch, and the best drawings go to the hall of fame.
 */

type Screen = 'home' | 'rooms' | 'board' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="გალერეა" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>თამაში</Label>
            {line('ყველა ერთსა და იმავე სასაცილო თემას ხატავს ერთი და იგივე დროში (მაგ. „სენსეი ხინკალზე მიქრის“). ყველაფერი თითით ან მაუსით იხატება.')}
            {line('მერე ყველა ნახატი სახელების გარეშე გამოჩნდება და თითოეული 3-მდე საყვარელს ირჩევს (საკუთარს ვერა). ბოლოს სახელებიც ჩანს, ვისი რა იყო.')}
          </Card>
          <Card><Label>ქულები</Label>
            {line('თითო ხმა — 1 ქულა. რაუნდში ყველაზე მეტი ხმის მქონე ნახატი +3 ბონუსს იღებს. ვინც რამე დახატა, +1 ქულას იღებს, ამიტომ ცარიელი ფურცელი არ ღირს!')}
            {line('ბოლოს ვინც ყველაზე მეტ ქულას დააგროვებს, ჩემპიონია. რაუნდების საუკეთესო ნახატები „გალერეაში“ ჩანს და უკეთესი ნახატები ლიდერბორდის „დიდების“ ჩანართში ინახება.')}
          </Card>
          <Card><Label>ცელქი რაუნდები 🎲</Label>
            {line('ჰოსტმა შეიძლება ჩართოს. მეორე რაუნდიდან ზოგჯერ დავალებას გარიგება ემატება: ☝️ ერთი ხაზით (კალამი ვეღარ აიღება), 🙈 დახუჭული თვალით (ხაზები არ ჩანს სანამ დრო არ გავა), ⚫ მხოლოდ შავი ფერი, ⚡ ნახევარი დრო.')}
          </Card>
          <Card><Label>რჩევები</Label>
            {TIPS.map(t => <Fragment key={t}>{line(`• ${t}`)}</Fragment>)}
          </Card>
          <Card><Label>ოთახი</Label>
            {line('3-დან 16 მოთამაშემდე. ჰოსტი ირჩევს რაუნდების რაოდენობას (3, 5, 8), ხატვის დროს (30–90 წმ) და ცელქ რაუნდებს. შეგიძლია მაყურებლადაც შეხვიდე და ხმის მიცემასაც უყურო; ოთახში ხმოვანი ჩატია — ვინც ხატავს, ერთმანეთს ეცინება.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

export function GalGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useGalStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';

  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useGalStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="გალერეა" sub="ხატე · ხმა მიეცი · გაიცინე" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <GalIcon size={84} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '6px 0 2px', color: '#fff' }}>ვინ ხატავს უარესად? 🎨</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 320 }}>ყველა ერთსა და იმავეს ხატავს. მერე ყველა ხმას აძლევს ყველაზე სახალისოს. 3–16 მოთამაშე.</p>
          </div>
          <BigButton tone="sun" onClick={() => setScreen('rooms')} sub="ოთახი 3–16 მოთამაშემდე · ხმით · ყურებაც შეიძლება">🎨 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="გამარჯვებულები და დიდების დარბაზი">🥇 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="გალერეა" className="fixed inset-0 z-[730] select-none" data-testid="gal-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
