import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useTelStore } from '@/store/telStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { OnlineHome } from './TelOnline';
import { RoomScreen } from './TelRoom';
import { BoardScreen } from './TelBoard';
import { C, TelIcon, PAGE_BG } from './telUi';

/**
 * გატეხილი ტელეფონი: the whole game, as one full-screen overlay. Everybody writes a phrase; each phrase is passed on — the
 * next one draws it, the one after describes that drawing in words, the next draws the words… — and at the end every chain
 * is shown from its first phrase to its last. Four to twelve play, anybody else may watch, and the funniest chains go to the
 * hall of fame.
 */

type Screen = 'home' | 'rooms' | 'board' | 'how';

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="გატეხილი ტელეფონი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>თამაში</Label>
            {line('ყველა წერს სასაცილო ფრაზას (მაგ. „სენსეი ხინკალზე მიქრის“). ფრაზები წრეზე გადადის: შემდეგი ადამიანი ხედავს მხოლოდ ფრაზას და ხატავს. მესამე ხედავს მხოლოდ ნახატს და სიტყვებით წერს, რას ხედავს. მეოთხე ისევ ხატავს ამ ახალ ფრაზას… ბოლოს რა დარჩა თავდაპირველიდან?')}
            {line('ბოლოს ყოველი ბმა თავიდან ბოლომდე ჩანს, ჩანაწერ-ჩანაწერ. ყველაზე სასაცილო ადგილზე დააჭირე 😂.')}
          </Card>
          <Card><Label>ქულები</Label>
            {line('შენი ნახატისა და წინადადებების თითო 😂 — 1 ქულაა (საკუთარზე ვერ გაიცინებ). ბოლოს ყველაზე მეტი სიცილის მქონე ჩემპიონია, ყველაზე სასაცილო ბმა კი დიდების დარბაზში ინახება.')}
          </Card>
          <Card><Label>რჩევები</Label>
            {line('• ნახატზე გაუგებარიც ხშირად უკეთესია — სწორედ აქედან იბადება სიცილი.')}
            {line('• ფრაზა რომ გაუგებრად აღწერო, ბმა უფრო სასაცილო გამოვა. ნუ ეცდები „სწორად“ გამოიცნო!')}
            {line('• ვერ მოასწარი? დრო რომ გავა, რაც გაქვს, თავისით გაიგზავნება.')}
          </Card>
          <Card><Label>ოთახი</Label>
            {line('4-დან 12 მოთამაშემდე. ჰოსტი ირჩევს, რამდენჯერ გადაიცემა თითო ბმა (4, 6 ან 8, მაგრამ მოთამაშეზე მეტი არა) და რამდენი ხანი ხატავენ. მაყურებლადაც შეიძლება შესვლა და ხმოვანი ჩატია ჩართული.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

export function TelGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useTelStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';

  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useTelStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else body = (
    <Shell title="გატეხილი ტელეფონი" sub="დაწერე · დახატე · აღწერე · გაიცინე" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <TelIcon size={84} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '6px 0 2px', color: '#fff' }}>რა დარჩა თავდაპირველისგან? 📞</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>ფრაზა ხატვად იქცევა, ნახატი ისევ ფრაზად, და ბოლოს არავინ იცნობს. 4–12 მოთამაშე.</p>
          </div>
          <BigButton tone="sun" onClick={() => setScreen('rooms')} sub="ოთახი 4–12 მოთამაშემდე · ხმით · ყურებაც შეიძლება">📞 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="გამარჯვებულები და ყველაზე სასაცილო ბმები">🥇 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="გატეხილი ტელეფონი" className="fixed inset-0 z-[730] select-none" data-testid="tel-root" style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
