import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useAucStore } from '@/store/aucStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { OnlineHome } from './AucOnline';
import { RoomScreen } from './AucRoom';
import { BoardScreen } from './AucBoard';
import { C, AucIcon, PAGE_BG, Coins } from './aucUi';

/**
 * მაფიის აუქციონი: the whole game, as one full-screen overlay. Two to twelve people, a quarter of the seats captains, each
 * with twenty coins, buying their teams one player at a time at auction; then five rounds of the reaction test decide it.
 */

type Screen = 'home' | 'rooms' | 'board' | 'how' | 'owner';

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="მაფიის აუქციონი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>ჯერ სიტყვიერად</Label>
            {line('მეგობრები ხმით აჯიბრებენ, ვინ არის უკეთესი მოთამაშე — მაფიაში, ბრძოლაში, რაც გინდა. ყველას 20 ქოინი აქვს.')}
          </Card>
          <Card><Label>აუქციონი</Label>
            {line('ოთხიდან ერთი კაპიტანია. დანარჩენ მოთამაშეებს (ლოტებს) შემთხვევით იძახიან, და კაპიტნები ბიდავენ. დაწყება — 1 ქოინით, ყოველი ბიდი მეტია ბოლოზე. დრო ემატება ყოველ ბიდზე, სანამ არავინ არ გაჩერდება.')}
            {line('თითო კაპიტანს 3 წევრი უნდა ჰყავდეს. ქოინები გონივრულად უნდა დაიხარჯოს: ყოველ ადგილზე მინიმუმ 1 ქოინი უნდა დარჩეს, რომ ბოლოს ვერ დარჩე ცარიელი. ვისაც არ ყიდულობენ, უფასოდ ნაწილდება.')}
          </Card>
          <Card><Label>ქულები</Label>
            {line('5 რაუნდი „ახლა!“-ს ტესტი. ყველა გუნდი ამ დროს ქულებს აგროვებს: ყველაზე სწრაფი ოთხი იღებს 4, 3, 2, 1. ადრე დაჭერა ჯარიმაა. სიძლიერე დრო-კომპენსაციაა — ძლიერ მოთამაშეს ცოტა წამი ეკლება.')}
            {line('ქულები დამალულია და ბოლოს ჩნდება. გამარჯვებულია გუნდი, რომელსაც ყველაზე მეტი აქვს (კაპიტანი + მისი სამი წევრი).')}
          </Card>
          <Card><Label>ოთახი</Label>
            {line('2-დან 12 მოთამაშემდე. ბოტები ავსებენ ცარიელ ადგილებს, რომ გუნდები სრული იყოს (მინ. 8 ადგილი). მაყურებელიც შეიძლება, და ხმოვანი ჩატია ჩართული — ზუსტად ის, რაც მეგობრებს უყვართ.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

function OwnerImport({ onBack }: { onBack: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true); setMsg(null);
    const r = await useAucStore.getState().importStrengths(text);
    setBusy(false);
    if (r) { setMsg(`შენახულია: ${r.saved} · განმეორებული: ${r.duplicates} · ვერ წაკითხულია: ${r.skipped} · სულ ბაზაში: ${r.total}`); setText(''); }
    else setMsg(useAucStore.getState().error ?? 'ვერ შეინახა');
  };
  return (
    <Shell title="სიძლიერის სია" sub="მხოლოდ ოუნერისთვის" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><p className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: 0 }}>ჩააკოპირე სია, სადაც თითო სტრიქონია „სახელი - ნომერი“ (1–10). ნუმერაცია წინ არ აწუხებს. ნომრები ბაზაში ინახება და ოთახში არავის არ ეჩვენება.</p></Card>
          <textarea value={text} onChange={e => setText(e.target.value)} rows={12} data-testid="auc-owner-text" placeholder={'სახელი - 7\nსახელი - 4'}
            style={{ fontSize: 14, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 14, padding: 12, resize: 'vertical', outline: 'none' }} />
          <BigButton tone="sun" onClick={() => { void run(); }} disabled={busy || !text.trim()}>{busy ? 'ინახება…' : '💾 ბაზაში შენახვა'}</BigButton>
          {msg && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }} data-testid="auc-owner-msg">{msg}</p>}
        </div>
      </div>
    </Shell>
  );
}

export function AucGame({ onClose }: { onClose: () => void }) {
  const profile = useAuthStore(s => s.profile);
  const room = useAucStore(s => s.room);
  const minimized = useGameDock(s => s.minimized);
  const hidden = minimized && !!room;
  useFullscreenOverlay(!hidden);
  const [screen, setScreen] = useState<Screen>('home');
  const nickname = profile?.username ?? 'Player';

  useEffect(() => { if (!room && minimized) useGameDock.getState().setMinimized(false); }, [room, minimized]);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; window.setTimeout(() => { if (!alive.current) void useAucStore.getState().leaveRoom(); }, 0); };
  }, []);
  const toHome = useCallback(() => { setScreen('home'); }, []);

  let body;
  if (room) body = <RoomScreen hidden={hidden} onLeft={toHome} />;
  else if (screen === 'rooms') body = <OnlineHome nickname={nickname} onBack={toHome} />;
  else if (screen === 'board') body = <BoardScreen onBack={toHome} />;
  else if (screen === 'how') body = <HowTo onBack={toHome} />;
  else if (screen === 'owner') body = <OwnerImport onBack={toHome} />;
  else body = (
    <Shell title="მაფიის აუქციონი" sub="იყიდე მოთამაშეები · ააშენე გუნდი · მოიგე" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <AucIcon size={84} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '6px 0 2px', color: '#fff' }}>ვინ რას იყიდის? 💰</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>20 ქოინი, სამი მოთამაშე და ბრძოლა ქულებისთვის. 2–12 მოთამაშე.</p>
            <div className="flex items-center" style={{ gap: 6, marginTop: 6 }}><Coins n={20} size={16} /></div>
          </div>
          <BigButton tone="sun" onClick={() => setScreen('rooms')} sub="ოთახი 2–12 მოთამაშემდე · ხმით · ყურებაც შეიძლება">💰 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="გამარჯვებულები და ბოლო გუნდები">🥇 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('owner')} small>⚙️ სიძლიერის სია (ოუნერი)</BigButton>
        </div>
      </div>
    </Shell>
  );

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="მაფიის აუქციონი" className="fixed inset-0 z-[730] select-none" data-testid="auc-root"
      style={{ background: PAGE_BG, color: C.ink, display: hidden ? 'none' : undefined }}>
      {body}
    </div>,
    document.body,
  );
}
