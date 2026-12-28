import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useDecodeStore } from '@/store/decodeStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { OnlineHome } from './decodeEntry';
import { RoomScreen } from './DecodeRoom';
import { DecodeEditor } from './DecodeEditor';
import { ACCENT, INK, MUTE, PAGE_BG, RULE_LINE, DecodeIcon } from './decodeUi';

/** «გაშიფრე»: the whole game as one full-screen overlay. */
type Screen = 'home' | 'rooms' | 'how' | 'editor';

function HowTo({ onBack }: { onBack: () => void }) {
  const card = (title: string, text: string) => <Card><Label>{title}</Label><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: INK, margin: 0 }}>{text}</p></Card>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="გაშიფრე" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {card('თავსატეხი', 'კითხვა და ოთხი სურათი, რომლებიც სათითაოდ იხსნება. პირველი სწორი პასუხი იღებს ქულას: 1 სურათზე 100, ორზე 75, სამზე 50, ოთხზე 25.')}
          {card('წამყვანით', 'ერთი მოთამაშე ხედავს პასუხს: ხსნის სურათებს, ნახავს დაწერილ ვარიანტებს (✓ ან ✗) და შეუძლია ქულა მისცეს მას, ვინც ხმით თქვა. წამყვანი არ ეჯიბრება.')}
          {card('წამყვანის გარეშე', 'პასუხს ამოწმებს აპი — ქართულად ან ლათინურად, პატარა შეცდომასაც აპატიებს. თუ უარგყო და ფიქრობ, რომ მართალი იყავი, პასუხის გამოჩენის შემდეგ დააჭირე «სწორი იყო» — ოთახი მისცემს ხმას.')}
          {card('გუნდები', 'შეგიძლიათ ითამაშოთ ცალ-ცალკე ან ორ გუნდად — გუნდის ქულები ერთად ითვლება.')}
        </div>
      </div>
    </Shell>
  );
}

export function DecodeGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useDecodeStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';
  const owner = profile?.moderatorLevel === 'owner';
  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useDecodeStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => setScreen('home'), []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} nickname={nickname} />;
  else if (screen === 'rooms') body = <OnlineHome onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else if (screen === 'editor' && owner) body = <DecodeEditor onBack={toHome} />;
  else body = (
    <Shell title="გაშიფრე" sub="4 სურათი · 1 პასუხი" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 14px 20px', gap: 12 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '18px 0 6px' }}>
            <DecodeIcon size={104} />
            <p className="font-display font-black" style={{ fontSize: 26, margin: '12px 0 6px', color: '#fff' }}>გა<span style={{ color: ACCENT }}>შიფრე</span></p>
            <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, color: MUTE, margin: 0, maxWidth: 340 }}>{RULE_LINE}</p>
          </div>
          <BigButton tone="sun" onClick={() => setScreen('rooms')} sub="წამყვანით ან მის გარეშე">🧩 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
          {owner && <BigButton tone="ghost" onClick={() => setScreen('editor')} small>🛠 თავსატეხების რედაქტორი</BigButton>}
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="გაშიფრე" className="fixed inset-0 z-[730] select-none" data-testid="decode-root"
      style={{ background: PAGE_BG, color: INK, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
