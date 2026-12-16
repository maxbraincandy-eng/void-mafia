import { useEffect, useState, useCallback } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useUpdateState, fmtLeft } from '@/components/ui/UpdateBanner';

interface Res<T> { ok: boolean; data: T; error?: string }
const BORDER = 'rgba(155,0,255,0.25)', MUTED = 'rgba(255,255,255,0.5)', ACCENT = '#ffc800', DANGER = '#ff3060', GREEN = '#00e676', CYAN = '#00f5ff';
const card: React.CSSProperties = { border: `1px solid ${BORDER}`, borderRadius: 12, padding: 12, marginBottom: 12, background: 'rgba(255,255,255,0.03)' };
const input: React.CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '9px 10px', borderRadius: 8, border: `1px solid ${BORDER}`, background: 'rgba(0,0,0,0.35)', color: '#fff', fontSize: 14 };
const h: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: ACCENT, marginBottom: 8 };
function B({ label, onClick, color = ACCENT, disabled }: { label: string; onClick: () => void; color?: string; disabled?: boolean }) {
  return <button onClick={onClick} disabled={disabled} style={{ padding: '8px 12px', minHeight: 36, borderRadius: 8, fontSize: 12, fontWeight: 700, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1, background: `${color}22`, border: `1px solid ${color}77`, color }}>{label}</button>;
}

const PRESETS = ['5 წუთში სერვერს ვანახლებთ', 'განახლება დასრულდა — გადატვირთეთ გვერდი', 'ტექნიკური სამუშაოები', 'ახალი თამაში დაემატა 🎉'];
const AUD: [string, string][] = [['all', 'ყველა ონლაინ'], ['tables', 'სათამაშო მაგიდებზე'], ['mafia', 'კლასიკურ მაფიაში'], ['community', 'მხოლოდ საზოგადოება']];
const SEVS: [string, string, string][] = [['info', 'ინფო', CYAN], ['warn', 'გაფრთხილება', '#ffb84d'], ['danger', 'საშიში', DANGER]];

export function BroadcastTab() {
  const [msg, setMsg] = useState(''); const [aud, setAud] = useState('all'); const [sev, setSev] = useState('info'); const [hide, setHide] = useState('0');
  const [count, setCount] = useState<number | null>(null); const [note, setNote] = useState(''); const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState('');
  const { state, left } = useUpdateState();
  useEffect(() => { let on = true; setCount(null); emitWithAck<any, Res<{ count: number }>>('adm:broadcast_preview', { audience: aud }).then(r => on && r.ok && setCount(r.data.count)).catch(() => {}); return () => { on = false; }; }, [aud]);
  const send = async () => {
    setBusy(true); setNote('');
    try { const r = await emitWithAck<any, Res<{ count: number }>>('adm:broadcast_send', { message: msg, audience: aud, severity: sev, autoHideSec: Number(hide) });
      setNote(r.ok ? `✓ გაიგზავნა: ${r.data.count} ადამიანი` : r.error ?? 'შეცდომა'); if (r.ok) setMsg('');
    } catch (e: any) { setNote(e.message); } finally { setBusy(false); }
  };
  const upd = async (ev: string, d?: any) => { try { const r = await emitWithAck<any, Res<any>>(ev, d); if (!r.ok) setNote(r.error ?? 'შეცდომა'); } catch (e: any) { setNote(e.message); } };
  const chip = (on: boolean, c = ACCENT): React.CSSProperties => ({ padding: '7px 10px', borderRadius: 999, fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? c : BORDER}`, background: on ? `${c}25` : 'transparent', color: on ? '#fff' : MUTED });
  const active = state && state.phase !== 'idle';
  return (
    <div>
      <div style={card}>
        <div style={h}>📣 შეტყობინება ეკრანის ზემოთ</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>{PRESETS.map(p => <button key={p} onClick={() => setMsg(p)} style={chip(msg === p)}>{p}</button>)}</div>
        <textarea value={msg} maxLength={200} rows={3} onChange={e => setMsg(e.target.value)} placeholder="ტექსტი (მაქს. 200)" style={{ ...input, resize: 'vertical' }} />
        <div style={{ fontSize: 11, color: MUTED, textAlign: 'right' }}>{msg.length}/200</div>
        <div style={{ ...h, marginTop: 6 }}>ვის?</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>{AUD.map(([k, l]) => <button key={k} onClick={() => setAud(k)} style={chip(aud === k)}>{l}</button>)}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>{SEVS.map(([k, l, c]) => <button key={k} onClick={() => setSev(k)} style={chip(sev === k, c)}>{l}</button>)}
          <select value={hide} onChange={e => setHide(e.target.value)} style={{ ...input, width: 'auto', padding: '6px 8px' }}>
            <option value="0">არ დაიმალოს</option><option value="10">10 წმ-ში</option><option value="30">30 წმ-ში</option><option value="60">1 წთ-ში</option></select></div>
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <B label={busy ? '…' : '📣 გაგზავნა'} onClick={send} disabled={busy || !msg.trim()} />
          <span style={{ fontSize: 12, color: MUTED }}>{count == null ? '…' : `${count} ადამიანი დაინახავს`}</span>
        </div>
        {note && <div style={{ marginTop: 8, fontSize: 12, color: note.startsWith('✓') ? GREEN : DANGER }}>{note}</div>}
      </div>
      <div style={card}>
        <div style={h}>🔧 განახლება მოდის</div>
        {active ? (
          <div>
            <div style={{ fontSize: 14, color: '#fff', marginBottom: 8 }}>{state!.phase === 'updating' || left <= 0 ? 'ახლა განახლდება… (სერვერის გადატვირთვამდე)' : `დარჩა ${fmtLeft(left)} · ${state!.phase === 'blocking' ? 'ახალი მაგიდები დაბლოკილია' : 'მიმდინარეობს უკუთვლა'}`}
              {state!.startedBy ? <span style={{ color: MUTED }}> · {state!.startedBy}</span> : null}</div>
            <B label="გაუქმება" color={DANGER} onClick={() => upd('ops:update_cancel')} />
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {[1, 2, 5, 10].map(m => <B key={m} label={`${m} წთ`} onClick={() => upd('ops:update_start', { minutes: m })} />)}
            <input value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, '').slice(0, 2))} inputMode="numeric" placeholder="1–30" style={{ ...input, width: 70 }} />
            <B label="დაწყება" disabled={!custom} onClick={() => upd('ops:update_start', { minutes: Number(custom) })} />
          </div>
        )}
        <div style={{ fontSize: 11, color: MUTED, marginTop: 8 }}>ბოლო 60 წამში ახალი მაგიდა/ოთახი/თამაშის დაწყება დაიბლოკება; მიმდინარე თამაშები გრძელდება.</div>
      </div>
    </div>
  );
}

const METHOD: Record<string, string> = { email: 'ელფოსტა + პაროლი', oauth: 'Google / OAuth', guest: 'სტუმარი', unknown: 'უცნობი' };
const d8 = (t: number | null) => t ? new Date(t).toLocaleDateString('ka-GE') : '—';

export function AccountTab({ myModLevel }: { myModLevel: string }) {
  const [q, setQ] = useState(''); const [cards, setCards] = useState<any[] | null>(null); const [note, setNote] = useState('');
  const [codes, setCodes] = useState<Record<string, string>>({});
  const search = useCallback(async () => {
    setNote(''); setCodes({});
    try { const r = await emitWithAck<any, Res<{ cards: any[] }>>('adm:account_search', { q }); if (r.ok) setCards(r.data.cards); else setNote(r.error ?? 'შეცდომა'); } catch (e: any) { setNote(e.message); }
  }, [q]);
  const recover = async (c: any) => {
    if (!confirm(`კოდის გენერაცია ${c.username}-ისთვის? წინა კოდი გაუქმდება.`)) return;
    const r = await emitWithAck<any, Res<{ code: string }>>('adm:account_recovery', { id: c.id }).catch((e: any) => ({ ok: false, error: e.message } as any));
    if (r.ok) { setCodes(x => ({ ...x, [c.id]: r.data.code })); setCards(cs => cs?.map(k => k.id === c.id ? { ...k, hasRecovery: true, recoveryIssuedAt: Date.now() } : k) ?? null); } else setNote(r.error ?? 'შეცდომა');
  };
  const signout = async (c: any) => {
    if (!confirm(`${c.username}: გასვლა ყველა მოწყობილობიდან?`)) return;
    const r = await emitWithAck<any, Res<any>>('adm:account_signout_all', { id: c.id }).catch((e: any) => ({ ok: false, error: e.message } as any));
    setNote(r.ok ? `✓ ${c.username}: ყველა სესია დასრულდა` : r.error ?? 'შეცდომა');
  };
  const flag = (l: string, c: string) => <span key={l} style={{ fontSize: 10, padding: '2px 7px', borderRadius: 999, border: `1px solid ${c}66`, color: c, background: `${c}18` }}>{l}</span>;
  return (
    <div>
      <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
        <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && q.trim().length > 1 && search()} placeholder="ელფოსტა / სახელი / #ID / პროფილის ID" style={input} />
        <B label="ძიება" onClick={search} disabled={q.trim().length < 2} />
      </div>
      {note && <div style={{ fontSize: 12, marginBottom: 8, color: note.startsWith('✓') ? GREEN : DANGER }}>{note}</div>}
      {cards && cards.length === 0 && <div style={{ color: MUTED, textAlign: 'center', padding: 20 }}>ვერაფერი მოიძებნა</div>}
      {cards?.map(c => (
        <div key={c.id} style={card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <b style={{ color: '#fff', fontSize: 15 }}>{c.username}</b><span style={{ color: MUTED, fontSize: 12 }}>#{c.publicId ?? '—'} · {METHOD[c.method]}</span>
          </div>
          <div style={{ fontSize: 11, color: MUTED, wordBreak: 'break-all', margin: '4px 0' }}>{c.id}</div>
          <div style={{ fontSize: 12, color: '#ddd', lineHeight: 1.7 }}>
            ელფოსტა: {c.email ?? '—'}<br />შექმნა: {d8(c.createdAt)} · ბოლოს: {d8(c.lastSeenAt)}<br />
            თამაში: {c.gamesPlayed} · დონე: {c.level}{c.modLevel ? ` · ${c.modLevel}` : ''}{c.verifiedTier ? ` · ✔ ${c.verifiedTier}` : ''}<br />
            რეპორტი: {c.reports} · ჩანაწერი: {c.notes} · აღდგენის კოდი: {c.hasRecovery ? `აქტიურია (${d8(c.recoveryIssuedAt)})` : 'არ არის'}
          </div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '6px 0' }}>
            {c.banned && flag('ბანი', DANGER)}{c.muted && flag('მუტი', '#ffb84d')}{c.frozen && flag('გაყინული', CYAN)}
          </div>
          {c.hints.map((t: string) => <div key={t} style={{ fontSize: 12, color: '#ffb84d', marginBottom: 2 }}>⚠ {t}</div>)}
          {codes[c.id] && <div style={{ margin: '8px 0', padding: 10, borderRadius: 8, background: 'rgba(0,230,118,0.1)', border: `1px solid ${GREEN}66`, textAlign: 'center' }}>
            <div style={{ fontFamily: 'monospace', fontSize: 22, letterSpacing: 2, color: GREEN, userSelect: 'all' }}>{codes[c.id]}</div>
            <div style={{ fontSize: 11, color: MUTED }}>ჩანს მხოლოდ ახლა — გადაეცი მოთამაშეს (ელფოსტა + კოდი + ახალი პაროლი)</div></div>}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            <B label="🔑 აღდგენის კოდი" color={GREEN} onClick={() => recover(c)} disabled={c.method === 'guest'} />
            {myModLevel === 'owner' && <B label="🚪 გასვლა ყველგან" color={DANGER} onClick={() => signout(c)} />}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── 🎙 ხმა: which voice rooms travel how (owner only; server/src/voiceRoomMode.ts) ───────────────────────────────
interface VoiceRoomRow {
  room: string; transport: 'cfsfu' | 'p2p' | 'livekit'; epoch: number; sinceSec: number; reason: string;
  cf: number; p2p: number; publishers: number; listeners: number;
  trouble: Array<{ kind: string; ageSec: number; publisher: boolean }>; troubleCount: number;
}
interface VoiceOverviewData {
  at: number; globalMode: 'cfsfu' | 'p2p' | 'livekit'; p2pPrefixes: string[];
  breaker: { open: boolean; remainingSec: number; openedAgoSec: number | null; trips: number; windowSamples: number; windowFailures: number; rules: string };
  cfApi: { samples: number; ok: number; failed: number; successRatePct: number | null };
  cfRecentFailures: Array<{ status: number; op: string; ageSec: number }>;
  demotionsToday: number; demotions24h: number;
  recentDemotions: Array<{ ageSec: number; room: string; reason: string }>;
  rooms: VoiceRoomRow[];
}
const ago = (sec: number) => (sec < 90 ? `${sec} წმ` : sec < 5400 ? `${Math.round(sec / 60)} წთ` : `${Math.round(sec / 3600)} სთ`);
const TRANSPORT: Record<string, [string, string]> = { cfsfu: ['SFU', GREEN], p2p: ['პირდაპირი', CYAN], livekit: ['LiveKit', ACCENT] };
const WHY: Record<string, string> = { default: 'ჩვეულებრივი', prefix: 'პრეფიქსი', breaker: 'Cloudflare ვარდნა', camera: 'კამერა', unsupported: 'ბრაუზერი ვერ იტანს', 'legacy-p2p-join': 'ძველი ვერსია', global: 'სერვერის რეჟიმი' };
const whyLabel = (r: string) => WHY[r] ?? r.replace(/^(trouble|client|multi|flood):?/, m => ({ 'trouble:': 'პრობლემა: ', 'client:': 'ტელეფონმა: ', 'multi:': 'რამდენიმე: ', 'flood:': 'ბევრი: ' } as Record<string, string>)[m] ?? m);

export function VoiceRoomsTab() {
  const [d, setD] = useState<VoiceOverviewData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const r = await emitWithAck<undefined, Res<VoiceOverviewData>>('owner:voice_overview');
      if (r?.ok) { setD(r.data); setErr(null); } else setErr(r?.error ?? 'ვერ ჩაიტვირთა');
    } catch { setErr('კავშირი არ არის'); }
    finally { setBusy(false); }
  }, []);
  useEffect(() => { void load(); const t = setInterval(() => { void load(); }, 10_000); return () => clearInterval(t); }, [load]);
  const chip = (txt: string, c: string, key?: string) => <span key={key ?? txt} style={{ fontSize: 10.5, padding: '2px 7px', borderRadius: 999, border: `1px solid ${c}66`, color: c, background: `${c}18`, whiteSpace: 'nowrap' }}>{txt}</span>;
  return (
    <div data-testid="voice-rooms">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: MUTED }}>ყოველ 10 წამში განახლდება</span>
        <B label={busy ? '…' : '↻ განახლება'} onClick={() => { void load(); }} disabled={busy} />
      </div>
      {err && <div style={{ color: DANGER, fontSize: 12, marginBottom: 8 }}>{err}</div>}
      {!d && !err && <div style={{ color: MUTED, fontSize: 12 }}>იტვირთება…</div>}
      {d && (<>
        <div style={card}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
            {chip(`რეჟიმი: ${TRANSPORT[d.globalMode]?.[0] ?? d.globalMode}`, TRANSPORT[d.globalMode]?.[1] ?? MUTED)}
            {chip(d.breaker.open ? `🔌 Cloudflare გამორთულია ${ago(d.breaker.remainingSec)}-ით` : '🔌 Cloudflare ნორმაშია', d.breaker.open ? DANGER : GREEN)}
            {chip(`API: ${d.cfApi.successRatePct == null ? '—' : d.cfApi.successRatePct + '%'} (${d.cfApi.ok}/${d.cfApi.samples})`, d.cfApi.failed ? '#ffb84d' : GREEN)}
            {chip(`გადაყვანები დღეს: ${d.demotionsToday} · 24 სთ: ${d.demotions24h}`, d.demotionsToday ? '#ffb84d' : MUTED)}
            {d.p2pPrefixes.length > 0 && chip(`პრეფიქსები: ${d.p2pPrefixes.join(' ')}`, CYAN)}
          </div>
          {d.cfRecentFailures.length > 0 && <div style={{ fontSize: 11, color: MUTED, marginTop: 6 }}>ბოლო შეცდომები: {d.cfRecentFailures.map(f => `${f.op} ${f.status || 'ქსელი'} (${ago(f.ageSec)})`).join(' · ')}</div>}
        </div>
        <div style={h}>ახლა ხმაში: {d.rooms.length} ოთახი</div>
        {d.rooms.length === 0 && <div style={{ color: MUTED, textAlign: 'center', padding: 16, fontSize: 12 }}>ახლა არავინ არის ხმოვან ოთახში</div>}
        {d.rooms.map(r => {
          const [label, c] = TRANSPORT[r.transport] ?? [r.transport, MUTED];
          return (
            <div key={r.room} style={card} data-testid="voice-room-row" data-transport={r.transport}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <b style={{ fontFamily: 'monospace', fontSize: 12, color: '#fff', wordBreak: 'break-all' }}>{r.room}</b>
                {chip(`${label} · #${r.epoch}`, c)}
              </div>
              <div style={{ fontSize: 11.5, color: '#ddd', margin: '5px 0', lineHeight: 1.6 }}>
                ხალხი: SFU {r.cf} · პირდაპირი {r.p2p} · მოლაპარაკე {r.publishers} · მსმენელი {r.listeners}<br />
                {r.sinceSec ? <>ამ რეჟიმშია {ago(r.sinceSec)} · </> : null}მიზეზი: {whyLabel(r.reason)}
              </div>
              {r.trouble.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                  {r.trouble.map((t, i) => chip(`${t.kind}${t.publisher ? '' : ' (მსმენელი)'} · ${ago(t.ageSec)}`, '#ffb84d', `${t.kind}${i}`))}
                  {r.troubleCount > r.trouble.length && chip(`+${r.troubleCount - r.trouble.length}`, MUTED)}
                </div>
              )}
            </div>
          );
        })}
        {d.recentDemotions.length > 0 && (<>
          <div style={{ ...h, marginTop: 8 }}>ბოლო გადაყვანები პირდაპირზე</div>
          {d.recentDemotions.map((x, i) => <div key={i} style={{ fontSize: 11.5, color: '#ddd', marginBottom: 3 }}><span style={{ color: MUTED }}>{ago(x.ageSec)} წინ</span> · <span style={{ fontFamily: 'monospace' }}>{x.room}</span> · {whyLabel(x.reason)}</div>)}
        </>)}
      </>)}
    </div>
  );
}
