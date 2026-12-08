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
 * მაფიის აუქციონი: the whole game, as one full-screen overlay. Two to twelve people, every one a captain with twenty coins,
 * buying three players from the owner's list one at a time at auction; the hidden strengths of the three decide it.
 */

type Screen = 'home' | 'rooms' | 'board' | 'how' | 'owner';
type AucPoolEntry = { name: string; strength: number };

function HowTo({ onBack }: { onBack: () => void }) {
  const line = (t: React.ReactNode) => <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.55, color: C.ink, margin: '0 0 8px' }}>{t}</p>;
  return (
    <Shell title="როგორ ვთამაშობთ" sub="მაფიის აუქციონი" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          <Card><Label>ოთახი</Label>
            {line('2-დან 12 მოთამაშემდე, და ყველა კაპიტანია. თითოს 20 ქოინი აქვს. ხმოვანი ჩატი ჩართულია — აჯიბრეთ, ვინ ვის ყიდულობს 😄 მაყურებლადაც შეიძლება შესვლა.')}
          </Card>
          <Card><Label>აუქციონი</Label>
            {line('სიიდან მოთამაშეებს შემთხვევით გამოიძახებენ, თითო ლოტად. ფასი 1 ქოინიდან იწყება და ყოველი ბიდი წინაზე მეტია. ბიდი დროს უმატებს. ვინც ბოლოს ყველაზე მეტს გადაიხდის, მოთამაშე იმის გუნდშია.')}
            {line('„✋ პასი“ — ამ ლოტზე არ ბიდავ. როცა ყველა დაპასავს, ლოტი მაშინვე იხურება: ლიდერს რჩება, ან, თუ არავის უბიდავია, გვერდზე გადადის.')}
            {line('თითო კაპიტანს 3 მოთამაშე უნდა ჰყავდეს. ყოველ ცარიელ ადგილზე 1 ქოინი უნდა დაიტოვო, ამიტომ ერთ ლოტზე ყველაფერს ვერ დახარჯავ. თუ ლოტები ამოიწურა და ვინმეს ადგილი დარჩა, გვერდზე გადადებულებს უფასოდ მიიღებს.')}
          </Card>
          <Card><Label>ჰოსტის პარამეტრები</Label>
            {line('🎲 მწირი ბაზარი: სიიდან გამოდის მხოლოდ იმდენი, რამდენიც გუნდებს სჭირდება, და რამდენიმე ზედმეტი. ვერ იცი, ვინ მოვა შემდეგ, ამიტომ ყოველი პასი რისკია.')}
            {line('🎁 საიდუმლო ყუთები: ზოგი ლოტი სახელის გარეშე გამოდის და ყიდვის მერე ჩანს, ვინ იყო.')}
            {line('✉️ კონვერტი: ყველა ერთხელ და ფარულად დებს ფასს. ერთად იხსნება, ყველაზე მაღალი იგებს და თავის ფასს იხდის (თანაბარზე იგებს, ვინც პირველი ჩადო).')}
            {line('ასევე: ქოინები (10/20/30), გუნდის ზომა (2–5), ლოტის დრო და რა ჩანს ბოლოს (მხოლოდ ადგილები, გამარჯვებულის ჯამი ან ყველა ჯამი).')}
          </Card>
          <Card><Label>ტვისტები (ჰოსტი რთავს)</Label>
            {line('🦹 ქურდობა — ერთხელ: სხვისი ნაყიდი მოთამაშე წაართვი მისი ფასი + 3 ქოინად. იმ კაპიტანს თანხა უბრუნდება.')}
            {line('🚫 ვეტო — ერთხელ: ლოტს მოხსნი და ვერავინ იყიდის.')}
            {line('💰 ნაშთი ითვლება — ყოველი 5 დაუხარჯავი ქოინი +1 ძალაა.')}
            {line('🎰 ბოლო ბედი — ფინალამდე ყოველ გუნდში ერთ შემთხვევით მოთამაშეს ძალა ±1 ეცვლება.')}
          </Card>
          <Card><Label>ვინ იგებს</Label>
            {line('ყველა მოთამაშეს სიაში ფარული ძალა აქვს (1–10). ბოლოს თითო გუნდის სამეულის ძალა იკრიბება და ვისიც მეტია, ის იგებს. ფრეზე — ვინც ნაკლები დახარჯა.')}
            {line('ძალა არავის ჩანს — არც თამაშისას, არც ბოლოს. ჩანს მხოლოდ ადგილები. ასე რომ, ენდე ალღოს და იცოდე, ვინ რას ღირს 😉')}
          </Card>
          <Card><Label>რეიტინგი</Label>
            {line('ლიდერბორდზე ითვლება გამარჯვებები და რამდენ გუნდს აჯობე. „ბოლოებში“ ჩანს ბოლო მატჩების გუნდები და ყველაზე ძვირი ყიდვა.')}
          </Card>
        </div>
      </div>
    </Shell>
  );
}

/** The owner's own screen: the list, with its numbers (the only place they are ever shown), and the paste to change it. */
function OwnerPool({ onBack }: { onBack: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<AucPoolEntry[] | null>(null);
  const [denied, setDenied] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const load = useCallback(async () => {
    const l = await useAucStore.getState().poolList();
    if (l) { setList(l); setDenied(null); } else setDenied(useAucStore.getState().error ?? 'ვერ ჩაიტვირთა');
  }, []);
  useEffect(() => { void load(); }, [load]);
  const run = async (mode: 'merge' | 'replace') => {
    if (mode === 'replace' && !window.confirm('სია მთლიანად ჩანაცვლდება ამ ტექსტით — ვინც აქ არ წერია, სიიდან ამოვა. გავაგრძელო?')) return;
    setBusy(true); setMsg(null);
    const r = await useAucStore.getState().importPool(text, mode);
    setBusy(false);
    if (r) {
      const extra = [r.duplicates.length ? `განმეორებული: ${r.duplicates.join(', ')}` : '', r.skipped.length ? `ვერ წავიკითხე: ${r.skipped.join(' | ')}` : ''].filter(Boolean).join(' · ');
      setMsg(`➕ ${r.added} · ✏️ ${r.updated} · ➖ ${r.removed} · სულ ${r.total}${extra ? ` — ${extra}` : ''}`);
      setText('');
      void load();
    } else setMsg(useAucStore.getState().error ?? 'ვერ შეინახა');
  };
  const remove = async (name: string) => {
    if (!window.confirm(`ამოვიღო „${name}“ სიიდან?`)) return;
    const n = await useAucStore.getState().poolRemove(name);
    if (n !== null) void load();
  };
  const shown = (list ?? []).filter(e => !filter.trim() || e.name.toLowerCase().includes(filter.trim().toLowerCase()));
  return (
    <Shell title="მოთამაშეების სია" sub="მხოლოდ ოუნერისთვის" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 24px', gap: 10 }}>
          {denied ? <Card><p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: C.red }} data-testid="auc-owner-denied">{denied}</p></Card> : (<>
            <Card><p className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: 0 }}>თითო სტრიქონზე „სახელი - ძალა“ (1–10). ნუმერაცია წინ და სიტყვა ციფრის მერე არ უშლის. სახელი ზუსტად ისე ინახება, როგორც წერია. ძალა მხოლოდ აქ ჩანს — თამაშში არავის.</p></Card>
            <textarea value={text} onChange={e => setText(e.target.value)} rows={8} data-testid="auc-owner-text" placeholder={'სახელი - 7\nსახელი - 4'}
              style={{ fontSize: 14, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 14, padding: 12, resize: 'vertical', outline: 'none' }} />
            <BigButton tone="sun" onClick={() => { void run('merge'); }} disabled={busy || !text.trim()} small>➕ დამატება / შესწორება</BigButton>
            <BigButton tone="ghost" onClick={() => { void run('replace'); }} disabled={busy || !text.trim()} small>♻️ მთლიანად ჩანაცვლება</BigButton>
            {msg && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0, wordBreak: 'break-word' }} data-testid="auc-owner-msg">{msg}</p>}
            <Label>{`სიაში ${list?.length ?? '…'}`}</Label>
            <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="🔎 ძებნა" style={{ fontSize: 14, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 12, padding: '8px 12px', outline: 'none' }} />
            <div className="flex flex-col" style={{ gap: 4 }} data-testid="auc-owner-list">
              {shown.map(e => (
                <div key={e.name} className="flex items-center" style={{ gap: 8, padding: '6px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.06)' }}>
                  <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 13.5 }}>{e.name}</span>
                  <span className="font-display font-black" style={{ fontSize: 15, color: C.gold, width: 26, textAlign: 'right' }}>{e.strength}</span>
                  <button onClick={() => { void remove(e.name); }} aria-label={`ამოღება ${e.name}`} style={{ fontSize: 14, width: 28, height: 28, borderRadius: 8, color: C.red }}>✕</button>
                </div>
              ))}
            </div>
          </>)}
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
  const isOwnerish = profile?.moderatorLevel === 'owner';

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
  else if (screen === 'owner') body = <OwnerPool onBack={toHome} />;
  else body = (
    <Shell title="მაფიის აუქციონი" sub="იყიდე მოთამაშეები · ააშენე გუნდი · მოიგე" onClose={onClose}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 12px 16px', gap: 10 }}>
          <div className="flex flex-col items-center text-center" style={{ padding: '10px 0 4px' }}>
            <AucIcon size={84} />
            <p className="font-display font-black" style={{ fontSize: 19, margin: '6px 0 2px', color: '#fff' }}>ვინ რას იყიდის? 💰</p>
            <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0, maxWidth: 330 }}>20 ქოინი, სამი მოთამაშე სიიდან და ფარული ძალა. ვისი სამეულიც უფრო ძლიერია, ის იგებს. 2–12 კაპიტანი.</p>
            <div className="flex items-center" style={{ gap: 6, marginTop: 6 }}><Coins n={20} size={16} /></div>
          </div>
          <BigButton tone="sun" onClick={() => setScreen('rooms')} sub="ოთახი 2–12 მოთამაშემდე · ხმით · ყურებაც შეიძლება">💰 თამაში ონლაინ</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('board')} sub="გამარჯვებულები და ბოლო გუნდები">🥇 ლიდერბორდი</BigButton>
          <BigButton tone="ghost" onClick={() => setScreen('how')} small>📖 როგორ ვთამაშობთ</BigButton>
          {isOwnerish && <BigButton tone="ghost" onClick={() => setScreen('owner')} small>⚙️ მოთამაშეების სია (ოუნერი)</BigButton>}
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
