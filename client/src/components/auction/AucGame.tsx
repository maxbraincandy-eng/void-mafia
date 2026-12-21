import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFullscreenOverlay } from '@/lib/overlayGuard';
import { useAuthStore } from '@/store/authStore';
import { useAucStore } from '@/store/aucStore';
import { useGameDock } from '@/store/gameDockStore';
import { BigButton, Card, Label } from '@/components/toko/derbyUi';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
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
            {line('🗳 „ხალხი გადაწყვეტს“ (ჰოსტი რთავს): ძალები საერთოდ არ ითვლება — ბოლოს მოთამაშეები ხმას აძლევენ, რომელმა გუნდმა მოიგო (45 წმ; თავისი გუნდისთვისაც შეიძლება). ფრეზე — ერთი გადამწყვეტი ტური (20 წმ), კვლავ ფრეზე — ფრეა.')}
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

/** One line of the owner's list: the name and a box with the strength — typing a new number (or − / +) saves it at once. */
function PoolRow({ entry, onSaved, onRemove }: { entry: AucPoolEntry; onSaved: (v: number) => void; onRemove: () => void }) {
  const [val, setVal] = useState(String(entry.strength));
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  useEffect(() => { setVal(String(entry.strength)); }, [entry.strength]);
  const save = async (raw: string) => {
    const n = Math.max(1, Math.min(10, Math.round(Number(raw.replace(',', '.')) * 10) / 10));
    if (!Number.isFinite(n) || n === entry.strength) { setVal(String(entry.strength)); return; }
    setVal(String(n)); setState('saving');
    const r = await useAucStore.getState().poolSet(entry.name, n);
    if (r === null) { setState('error'); setVal(String(entry.strength)); return; }
    onSaved(r); setState('saved');
    window.setTimeout(() => setState(s => (s === 'saved' ? 'idle' : s)), 1200);
  };
  const step = (d: number) => { void save(String(Math.round(((Number(val.replace(',', '.')) || entry.strength) + d) * 10) / 10)); };
  const btn: React.CSSProperties = { width: 28, height: 28, borderRadius: 8, fontSize: 16, fontWeight: 900, background: 'rgba(255,255,255,0.1)', color: '#fff' };
  return (
    <div className="flex items-center" style={{ gap: 6, padding: '6px 10px', borderRadius: 10, background: 'rgba(255,255,255,0.06)' }} data-testid="auc-pool-row">
      <span className="font-display font-bold flex-1 truncate" style={{ fontSize: 13.5 }}>{entry.name}</span>
      <span style={{ fontSize: 12, width: 16, textAlign: 'center', color: state === 'error' ? C.red : C.gold }}>{state === 'saving' ? '…' : state === 'saved' ? '✓' : state === 'error' ? '!' : ''}</span>
      <button onClick={() => step(-1)} aria-label="ნაკლები" style={btn}>−</button>
      <input value={val} inputMode="decimal" data-testid="auc-pool-strength" aria-label={`ძალა ${entry.name}`}
        onChange={e => setVal(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 4))}
        onBlur={() => { void save(val); }} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
        style={{ width: 50, height: 30, textAlign: 'center', fontWeight: 900, fontSize: 15, color: C.gold, background: 'rgba(0,0,0,0.3)', border: `1.5px solid ${C.line}`, borderRadius: 8, outline: 'none' }} />
      <button onClick={() => step(1)} aria-label="მეტი" style={btn}>+</button>
      <button onClick={onRemove} aria-label={`ამოღება ${entry.name}`} style={{ fontSize: 14, width: 28, height: 28, borderRadius: 8, color: C.red }}>✕</button>
    </div>
  );
}

/** Adds one player to the list without pasting anything. */
function AddOne({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState('');
  const [strength, setStrength] = useState('5');
  const [msg, setMsg] = useState<string | null>(null);
  const add = async () => {
    if (!name.trim()) return;
    const r = await useAucStore.getState().poolAdd(name, Math.max(1, Math.min(10, Math.round((Number(strength.replace(',', '.')) || 5) * 10) / 10)));
    if (r) { setMsg(r.result === 'added' ? `➕ დაემატა · სულ ${r.total}` : '✏️ უკვე იყო — ძალა შეიცვალა'); setName(''); onAdded(); }
    else setMsg(useAucStore.getState().error ?? 'ვერ დაემატა');
  };
  return (
    <div className="flex flex-col" style={{ gap: 6, marginTop: 6 }} data-testid="auc-add-one">
      <Label>ერთი მოთამაშის დამატება</Label>
      <div className="flex items-center" style={{ gap: 6 }}>
        <input value={name} onChange={e => setName(e.target.value)} placeholder="სახელი" data-testid="auc-add-name" onKeyDown={e => { if (e.key === 'Enter') void add(); }}
          style={{ flex: 1, minWidth: 0, fontSize: 14, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 10, padding: '7px 10px', outline: 'none' }} />
        <input value={strength} inputMode="decimal" onChange={e => setStrength(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 4))} data-testid="auc-add-strength"
          style={{ width: 54, textAlign: 'center', fontWeight: 900, fontSize: 15, color: C.gold, background: 'rgba(0,0,0,0.3)', border: `1.5px solid ${C.line}`, borderRadius: 8, padding: '7px 0', outline: 'none' }} />
        <button onClick={() => { void add(); }} disabled={!name.trim()} data-testid="auc-add-go" style={{ padding: '7px 12px', borderRadius: 10, fontWeight: 900, background: 'rgba(255,200,0,0.25)', color: '#fff', opacity: name.trim() ? 1 : 0.5 }}>➕</button>
      </div>
      {msg && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{msg}</p>}
    </div>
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
            <Card><p className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: 0 }}>ძალის შესაცვლელად სიაში პირდაპირ ჩაწერე ახალი რიცხვი სახელის გვერდით (ან − / +) — ინახება მაშინვე. ბევრის ერთად შესაცვლელად ან დასამატებლად ჩასვი ტექსტი: თითო სტრიქონზე „სახელი - ძალა“ (1–10, მაგ. 7 ან 7,4). ნუმერაცია წინ და სიტყვა ციფრის მერე არ უშლის. სახელი ზუსტად ისე ინახება, როგორც წერია. ძალა მხოლოდ აქ ჩანს — თამაშში არავის.</p></Card>
            <textarea value={text} onChange={e => setText(e.target.value)} rows={8} data-testid="auc-owner-text" placeholder={'სახელი - 7\nსახელი - 4'}
              style={{ fontSize: 14, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 14, padding: 12, resize: 'vertical', outline: 'none' }} />
            <BigButton tone="sun" onClick={() => { void run('merge'); }} disabled={busy || !text.trim()} small>➕ დამატება / შესწორება</BigButton>
            <BigButton tone="ghost" onClick={() => { void run('replace'); }} disabled={busy || !text.trim()} small>♻️ მთლიანად ჩანაცვლება</BigButton>
            {msg && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0, wordBreak: 'break-word' }} data-testid="auc-owner-msg">{msg}</p>}
            <Label>{`სიაში ${list?.length ?? '…'}`}</Label>
            <input value={filter} onChange={e => setFilter(e.target.value)} placeholder="🔎 ძებნა" style={{ fontSize: 14, color: '#fff', background: 'rgba(255,255,255,0.08)', border: `1.5px solid ${C.line}`, borderRadius: 12, padding: '8px 12px', outline: 'none' }} />
            <div className="flex flex-col" style={{ gap: 4 }} data-testid="auc-owner-list">
              {shown.map(e => (
                <PoolRow key={e.name} entry={e} onSaved={v => setList(l => (l ?? []).map(x => x.name === e.name ? { ...x, strength: v } : x))} onRemove={() => { void remove(e.name); }} />
              ))}
            </div>
            <AddOne onAdded={() => { void load(); }} />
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
