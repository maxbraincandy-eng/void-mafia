/**
 * Moderator quick-actions panel: new reports, suspicious online accounts, the latest moderation actions, a player
 * search and "who is in my room" on one bottom sheet — reachable from a floating shield (also over games), the top bar
 * of the community / games pages and the More menu. The server (modQuick.ts) is the authority on who may do what;
 * the buttons here only hide what the viewer cannot do.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { socket, emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useModQuickStore, readFloatY, writeFloatY, type ModQuickTab, type ModQuickCounts } from '@/store/modQuickStore';
import { ModPanel } from '@/pages/ModDashboardPage';

// ── protocol ─────────────────────────────────────────────────────────
interface Person {
  id: string; username: string; publicId: number | null; avatar: string; avatarUrl: string | null; level: number;
  modLevel: string | null; online: boolean; muted: boolean; frozen: boolean; banned: boolean;
  openReports24h: number; totalReports: number; warnMute7d: number; notes?: number; actable: boolean;
  score?: number; joinedAt?: number; reportsDistinct24h?: number; tag?: string | null;
}
interface QReport {
  id: string; reporterName: string; targetId: string; targetName: string; reason: string; details: string;
  createdAt: number; status: string; assignedToId: string | null; assignedToName: string | null;
  inRoom: boolean; autoFlag: string | null; targetOnline: boolean; targetActable: boolean;
  targetModLevel: string | null; targetMuted: boolean; targetBanned: boolean;
}
interface QLog { id: string; action: string; by: string; targetId: string; targetName: string; reason: string; duration: number | null; at: number }
interface Overview { me: { id: string; level: string | null; rank: number }; counts: ModQuickCounts; reports: QReport[]; suspicious: Person[]; recent: QLog[] }
interface RoomInfo { room: { kind: string; label: string } | null; people: Person[] }
interface LiveGame { prefix: string; title: string; emoji: string; people: number; tables: number }
interface LiveInfo { games: LiveGame[]; people: number; tables: number }
interface Restriction { kind: 'mute' | 'ban' | 'freeze'; id: string; targetId: string; targetName: string; by: string; reason: string; issuedAt: number; expiresAt: number | null; canLift: boolean }
interface NoteItem { id: string; by: string; text: string; at: number }
interface NotesInfo { total: number; notes: NoteItem[] }
const NOTE_MAX = 300;
type Res<T> = { ok: true; data: T } | { ok: false; error: string };

// ── labels ───────────────────────────────────────────────────────────
const REASON: Record<string, string> = {
  cheating: 'ხრიკი', offensive_language: 'შეურაცხყოფა', voice_abuse: 'ხმით შეურაცხყოფა', spamming: 'სპამი',
  inappropriate_nickname: 'შეუფერებელი სახელი', harassment: 'შევიწროება', game_sabotage: 'თამაშის ჩაშლა',
  bug_abuse: 'ბაგით სარგებლობა', other: 'სხვა', hate_speech: 'სიძულვილის ენა',
  inappropriate_chat: 'შეუფერებელი ჩატი', toxic_behavior: 'ტოქსიკურობა',
};
const ACTION_LOG: Record<string, { icon: string; text: string }> = {
  warn: { icon: '⚠️', text: 'გააფრთხილა' }, mute: { icon: '🔇', text: 'დაამუტა' }, unmute: { icon: '🔊', text: 'მუტი მოხსნა' },
  ban: { icon: '🔨', text: 'დაბანა' }, unban: { icon: '🕊', text: 'ბანი მოხსნა' }, kick: { icon: '👢', text: 'გააგდო' },
  freeze: { icon: '🧊', text: 'გაყინა' }, unfreeze: { icon: '☀️', text: 'გაუყინა' }, rename: { icon: '✏️', text: 'სახელი შეუცვალა' },
  report_resolve: { icon: '✅', text: 'ჩივილი მოაგვარა' }, report_reject: { icon: '🚫', text: 'ჩივილი უარყო' },
  note_add: { icon: '📝', text: 'ჩანაწერი დაუტოვა' }, appeal_granted: { icon: '🕊', text: 'გასაჩივრება დააკმაყოფილა' },
  appeal_denied: { icon: '🚫', text: 'გასაჩივრება უარყო' },
};
const REASON_CHIPS = ['შეურაცხყოფა', 'სპამი', 'ტროლინგი', 'ხრიკი/ჩიტი', 'სხვა'];
const BAN_PRESETS: Array<{ label: string; mins: number }> = [
  { label: '1 სთ', mins: 60 }, { label: '6 სთ', mins: 360 }, { label: '24 სთ', mins: 1440 },
  { label: '7 დღე', mins: 10080 }, { label: '30 დღე', mins: 43200 },
];
const maxBanMins = (rank: number) => (rank >= 3 ? 525600 : rank >= 2 ? 10080 : rank >= 1 ? 1440 : 0);

/** The service stores "[category] reason" and an English reason for the manual lifts; show them plainly. */
function niceReason(r: string): string {
  const t = r.replace(/^\[[a-z_]+\]\s*/, '');
  return t === 'Manual unmute' || t === 'Manual unban' ? '' : t;
}

function ago(ms: number): string {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 45) return 'ახლახან';
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} წთ წინ`;
  if (s < 86400) return `${Math.round(s / 3600)} სთ წინ`;
  return `${Math.round(s / 86400)} დღის წინ`;
}
const fmtDur = (sec: number | null) => (sec == null ? '' : sec < 3600 ? `${Math.round(sec / 60)} წთ` : sec < 86400 ? `${Math.round(sec / 3600)} სთ` : `${Math.round(sec / 86400)} დღე`);

/** "დარჩა 23 წთ" / "სამუდამოდ" for a restriction's expiry. */
function timeLeft(exp: number | null): string {
  if (exp == null) return 'სამუდამოდ';
  const s = Math.max(0, Math.floor((exp - Date.now()) / 1000));
  if (s < 60) return 'დარჩა <1 წთ';
  if (s < 3600) return `დარჩა ${Math.round(s / 60)} წთ`;
  if (s < 86400) { const h = Math.floor(s / 3600); const m = Math.round((s % 3600) / 60); return `დარჩა ${h} სთ${m && h < 6 ? ` ${m} წთ` : ''}`; }
  const d = Math.floor(s / 86400); const h = Math.round((s % 86400) / 3600);
  return `დარჩა ${d} დღე${h && d < 4 ? ` ${h} სთ` : ''}`;
}
const KIND: Record<Restriction['kind'], { icon: string; label: string; color: string; bg: string; lift: string; done: string }> = {
  ban: { icon: '🔨', label: 'ბანი', color: '#ff4d6d', bg: 'rgba(255,77,109,0.16)', lift: 'ბანის მოხსნა', done: 'ბანი მოხსნილია' },
  mute: { icon: '🔇', label: 'მუტი', color: '#f0abfc', bg: 'rgba(240,171,252,0.14)', lift: 'მუტის მოხსნა', done: 'მუტი მოხსნილია' },
  freeze: { icon: '🧊', label: 'გაყინული', color: '#7dd3fc', bg: 'rgba(125,211,252,0.14)', lift: 'გალღობა', done: 'ანგარიში გალღობილია' },
};

const Z_BTN = 4900;
const Z_SHEET = 5000;
const INK = 'rgba(255,255,255,0.88)';
const DIM = 'rgba(255,255,255,0.5)';
const LINE = 'rgba(255,255,255,0.09)';
const RED = '#ff4d6d';

// ── what is pending confirmation ─────────────────────────────────────
interface Pending { key: string; action: 'warn' | 'mute' | 'kick' | 'ban' | 'resolve'; targetId?: string; reportId?: string; name: string; minutes?: number }

// ── hook: all data + actions ─────────────────────────────────────────
function useModQuick(active: boolean) {
  const [data, setData] = useState<Overview | null>(null);
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const setCounts = useModQuickStore(s => s.setCounts);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, rp] = await Promise.all([
        emitWithAck<undefined, Res<Overview>>('modq:overview'),
        emitWithAck<undefined, Res<RoomInfo>>('modq:room_people').catch(() => null),
      ]);
      if (!alive.current) return;
      if (ov.ok) { setData(ov.data); setCounts(ov.data.counts); setError(null); } else setError(ov.error);
      setRoom(rp && rp.ok ? rp.data : null);
    } catch (e: any) { if (alive.current) setError(e?.message ?? 'კავშირის შეცდომა'); }
    finally { if (alive.current) setLoading(false); }
  }, [setCounts]);

  useEffect(() => {
    if (!active) return;
    void refresh();
    const t = setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 20_000);
    return () => clearInterval(t);
  }, [active, refresh]);

  return { data, room, loading, error, refresh };
}

// ── small pieces ─────────────────────────────────────────────────────
function Avatar({ p, size = 34 }: { p: { username: string; avatarUrl: string | null }; size?: number }) {
  return p.avatarUrl ? (
    <img src={p.avatarUrl} alt="" width={size} height={size} style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
  ) : (
    <div style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.08)', color: INK, fontSize: 14, fontWeight: 700 }}>
      {(p.username || '?').slice(0, 1).toUpperCase()}
    </div>
  );
}

function Chip({ children, color = DIM, bg = 'rgba(255,255,255,0.07)' }: { children: React.ReactNode; color?: string; bg?: string }) {
  return <span style={{ fontSize: 11, lineHeight: '16px', padding: '1px 7px', borderRadius: 999, color, background: bg, whiteSpace: 'nowrap' }}>{children}</span>;
}

function Btn({ children, onClick, tone = 'neutral', disabled, title }: { children: React.ReactNode; onClick: () => void; tone?: 'neutral' | 'warn' | 'danger' | 'good'; disabled?: boolean; title?: string }) {
  const c = tone === 'danger' ? { fg: RED, bd: 'rgba(255,77,109,0.4)', bg: 'rgba(255,77,109,0.1)' }
    : tone === 'warn' ? { fg: '#facc15', bd: 'rgba(250,204,21,0.35)', bg: 'rgba(250,204,21,0.08)' }
    : tone === 'good' ? { fg: '#34d399', bd: 'rgba(52,211,153,0.4)', bg: 'rgba(52,211,153,0.1)' }
    : { fg: INK, bd: LINE, bg: 'rgba(255,255,255,0.05)' };
  return (
    <button onClick={onClick} disabled={disabled} title={title}
      style={{ minHeight: 36, padding: '0 10px', borderRadius: 10, fontSize: 12, fontWeight: 600, color: c.fg, background: c.bg, border: `1px solid ${c.bd}`, opacity: disabled ? 0.4 : 1, whiteSpace: 'nowrap', cursor: disabled ? 'default' : 'pointer' }}>
      {children}
    </button>
  );
}

function Skeleton() {
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      {[0, 1, 2].map(i => (
        <div key={i} className="animate-pulse" style={{ height: 78, borderRadius: 14, background: 'rgba(255,255,255,0.06)' }} />
      ))}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div style={{ padding: '34px 12px', textAlign: 'center', color: DIM, fontSize: 14 }}>{text}</div>;
}

// ── moderators' notes about one person ────────────────────────────────
function NotesBox({ targetId, say, onChanged }: { targetId: string; say: (t: string, bad?: boolean) => void; onChanged: () => void }) {
  const [info, setInfo] = useState<NotesInfo | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    emitWithAck<{ targetId: string }, Res<NotesInfo>>('modq:notes', { targetId })
      .then(r => { if (!alive.current) return; if (r.ok) setInfo(r.data); else say(r.error, true); })
      .catch(e => { if (alive.current) say(e?.message ?? 'შეცდომა', true); });
  }, [targetId, say]);
  const add = async () => {
    const t = text.trim(); if (!t || busy) return;
    setBusy(true);
    try {
      const r = await emitWithAck<{ targetId: string; text: string }, Res<NotesInfo>>('modq:note_add', { targetId, text: t });
      if (!alive.current) return;
      if (r.ok) { setInfo(r.data); setText(''); say('✓ ჩანაწერი დაემატა'); onChanged(); } else say(r.error, true);
    } catch (e: any) { say(e?.message ?? 'შეცდომა', true); }
    finally { if (alive.current) setBusy(false); }
  };
  return (
    <div data-testid="modq-notes" style={{ marginTop: 8, padding: 8, borderRadius: 12, background: 'rgba(0,0,0,0.25)', border: `1px solid ${LINE}` }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: INK, marginBottom: 6 }}>📝 მოდერატორების ჩანაწერები{info && info.total > 5 ? <span style={{ fontWeight: 500, color: DIM }}> · ბოლო 5 / {info.total}</span> : null}</div>
      {!info ? <div style={{ fontSize: 12, color: DIM }}>იტვირთება…</div>
        : info.notes.length === 0 ? <div style={{ fontSize: 12, color: DIM }}>ჩანაწერები ჯერ არ არის</div>
        : <div style={{ display: 'grid', gap: 6 }}>
            {info.notes.map(n => (
              <div key={n.id} style={{ padding: '6px 8px', borderRadius: 10, background: 'rgba(255,255,255,0.05)' }}>
                <div style={{ fontSize: 13, color: INK, overflowWrap: 'anywhere' }}>{n.text}</div>
                <div style={{ fontSize: 11, color: DIM, marginTop: 2 }}>{n.by} · {ago(n.at)}</div>
              </div>
            ))}
          </div>}
      <div style={{ display: 'flex', gap: 6, marginTop: 8, alignItems: 'stretch' }}>
        <input value={text} onChange={e => setText(e.target.value.slice(0, NOTE_MAX))} placeholder="ახალი ჩანაწერი…" maxLength={NOTE_MAX}
          onKeyDown={e => { if (e.key === 'Enter') void add(); }}
          style={{ flex: 1, minWidth: 0, boxSizing: 'border-box', minHeight: 38, padding: '0 10px', borderRadius: 10, fontSize: 14, color: INK, background: 'rgba(0,0,0,0.3)', border: `1px solid ${LINE}`, outline: 'none' }} />
        <Btn tone="good" disabled={busy || !text.trim()} onClick={() => void add()}>{busy ? '…' : 'დაამატე'}</Btn>
      </div>
      {text.length > NOTE_MAX - 40 && <div style={{ fontSize: 11, color: DIM, textAlign: 'right', marginTop: 2 }}>{text.length} / {NOTE_MAX}</div>}
    </div>
  );
}

// ── action buttons for one person ────────────────────────────────────
function PersonActions({ rid, name, id, actable, muted, online, rank, busy, pending, setPending, onUnmute, canKick, lead }: {
  rid: string; name: string; id: string; actable: boolean; muted: boolean; online: boolean; rank: number; busy: boolean;
  pending: Pending | null; setPending: (p: Pending | null) => void; onUnmute: () => void; canKick: boolean; lead?: React.ReactNode;
}) {
  void pending;
  if (!actable) return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>{lead}<span style={{ fontSize: 12, color: DIM }}>🔒 მოთამაშეზე მოქმედება შეუძლებელია</span></div>;
  const start = (a: Pending['action'], minutes?: number) => setPending({ key: rid, action: a, targetId: id, name, minutes });
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      {lead}
      <Btn tone="warn" disabled={busy} onClick={() => start('warn')}>⚠️ გაფრთხილება</Btn>
      {muted
        ? <Btn tone="good" disabled={busy} onClick={onUnmute}>🔊 მუტის მოხსნა</Btn>
        : <>
            <Btn disabled={busy} onClick={() => start('mute', 10)}>🔇 10 წთ</Btn>
            <Btn disabled={busy} onClick={() => start('mute', 60)}>🔇 1 სთ</Btn>
          </>}
      {canKick && online && <Btn disabled={busy} onClick={() => start('kick')}>👢 გაგდება</Btn>}
      {rank >= 1 && <Btn tone="danger" disabled={busy} onClick={() => start('ban', 60)}>🔨 ბანი…</Btn>}
    </div>
  );
}

function ConfirmBar({ pending, rank, busy, reason, setReason, onCancel, onConfirm, setMinutes }: {
  pending: Pending; rank: number; busy: boolean; reason: string; setReason: (s: string) => void;
  onCancel: () => void; onConfirm: (status?: 'resolved' | 'rejected') => void; setMinutes: (m: number) => void;
}) {
  const label = pending.action === 'warn' ? 'გაფრთხილება' : pending.action === 'mute' ? `მუტი ${pending.minutes} წთ` : pending.action === 'kick' ? 'გაგდება' : pending.action === 'ban' ? 'ბანი' : 'ჩივილის დახურვა';
  const tone: 'danger' | 'warn' | 'good' = pending.action === 'ban' || pending.action === 'kick' ? 'danger' : pending.action === 'resolve' ? 'good' : 'warn';
  return (
    <div style={{ marginTop: 8, padding: 10, borderRadius: 12, background: 'rgba(255,255,255,0.05)', border: `1px solid ${LINE}` }}>
      <div style={{ fontSize: 13, fontWeight: 700, color: INK, marginBottom: 6 }}>დარწმუნებული ხარ? <span style={{ fontWeight: 500, color: DIM }}>{label} · {pending.name}</span></div>
      {pending.action === 'ban' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {BAN_PRESETS.filter(p => p.mins <= maxBanMins(rank)).map(p => (
            <button key={p.mins} onClick={() => setMinutes(p.mins)}
              style={{ minHeight: 36, padding: '0 12px', borderRadius: 10, fontSize: 12, fontWeight: 700, color: pending.minutes === p.mins ? '#fff' : INK, background: pending.minutes === p.mins ? 'rgba(255,77,109,0.35)' : 'rgba(255,255,255,0.05)', border: `1px solid ${pending.minutes === p.mins ? RED : LINE}` }}>
              {p.label}
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {REASON_CHIPS.map(c => (
          <button key={c} onClick={() => setReason(reason === c ? '' : c)}
            style={{ minHeight: 32, padding: '0 10px', borderRadius: 999, fontSize: 12, color: reason === c ? '#fff' : DIM, background: reason === c ? 'rgba(0,229,255,0.22)' : 'rgba(255,255,255,0.05)', border: `1px solid ${reason === c ? 'rgba(0,229,255,0.5)' : LINE}` }}>
            {c}
          </button>
        ))}
      </div>
      <input value={reason} onChange={e => setReason(e.target.value.slice(0, 120))} placeholder="მიზეზი (არასავალდებულო)"
        style={{ width: '100%', boxSizing: 'border-box', minHeight: 36, padding: '0 10px', marginBottom: 8, borderRadius: 10, fontSize: 13, color: INK, background: 'rgba(0,0,0,0.3)', border: `1px solid ${LINE}`, outline: 'none' }} />
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {pending.action === 'resolve' ? (
          <>
            <Btn tone="good" disabled={busy} onClick={() => onConfirm('resolved')}>✅ მოგვარებულია</Btn>
            <Btn disabled={busy} onClick={() => onConfirm('rejected')}>🚫 უარყოფა</Btn>
          </>
        ) : (
          <Btn tone={tone} disabled={busy} onClick={() => onConfirm()}>{busy ? '…' : 'დადასტურება'}</Btn>
        )}
        <Btn disabled={busy} onClick={onCancel}>გაუქმება</Btn>
      </div>
    </div>
  );
}

// ── the sheet ────────────────────────────────────────────────────────
const TABS: Array<{ id: ModQuickTab; icon: string; label: string }> = [
  { id: 'reports', icon: '🚩', label: 'ჩივილები' },
  { id: 'susp', icon: '⚠️', label: 'ეჭვმიტ.' },
  { id: 'restr', icon: '🚫', label: 'მუტ/ბანი' },
  { id: 'live', icon: '🔴', label: 'ცოცხალია' },
  { id: 'recent', icon: '🕘', label: 'ბოლო' },
  { id: 'search', icon: '🔎', label: 'ძებნა' },
  { id: 'room', icon: '👥', label: 'ოთახი' },
];

function Sheet() {
  const { tab, setTab, close, setHidden, setFull } = useModQuickStore();
  const profile = useAuthStore(s => s.profile);
  const { data, room, loading, error, refresh } = useModQuick(true);
  // „წავიკითხე": a moderator who cannot close reports just puts the line away on this device; everyone else closes it with one tap.
  const [readIds, setReadIds] = useState<Set<string>>(() => { try { return new Set<string>(JSON.parse(localStorage.getItem('vm_modq_read') ?? '[]')); } catch { return new Set<string>(); } });
  const markReadLocal = (id: string) => setReadIds(prev => { const n = new Set(prev); n.add(id); try { localStorage.setItem('vm_modq_read', JSON.stringify([...n].slice(-300))); } catch { /* ignore */ } return n; });
  const rank = data?.me.rank ?? (profile?.moderatorLevel === 'owner' ? 3 : profile?.moderatorLevel === 'admin' ? 2 : profile?.moderatorLevel === 'senior_moderator' ? 1 : 0);

  const [pending, setPending] = useState<Pending | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ text: string; bad: boolean } | null>(null);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Person[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [openNotes, setOpenNotes] = useState<string | null>(null);
  const [live, setLive] = useState<LiveInfo | null>(null);
  const [liveErr, setLiveErr] = useState<string | null>(null);
  const [restr, setRestr] = useState<Restriction[] | null>(null);
  const [restrErr, setRestrErr] = useState<string | null>(null);
  const [, tick] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const tabBar = useRef<HTMLDivElement>(null);
  const pull = useRef<{ y: number; on: boolean }>({ y: 0, on: false });
  const flashT = useRef<ReturnType<typeof setTimeout> | null>(null);

  const say = useCallback((text: string, bad = false) => {
    setFlash({ text, bad });
    if (flashT.current) clearTimeout(flashT.current);
    flashT.current = setTimeout(() => setFlash(null), 2600);
  }, []);
  useEffect(() => () => { if (flashT.current) clearTimeout(flashT.current); }, []);

  // The room tab only exists inside a room; fall back if it vanished.
  useEffect(() => { if (tab === 'room' && !room?.room && data) setTab('reports'); }, [tab, room, data, setTab]);

  // Keep the active tab in view on the scrolling tab bar.
  useEffect(() => {
    const el = tabBar.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`);
    el?.scrollIntoView?.({ inline: 'center', block: 'nearest' });
  }, [tab]);

  // Search, debounced.
  useEffect(() => {
    if (tab !== 'search') return;
    const s = q.trim();
    if (s.length < 2 && !/^#?\d+$/.test(s)) { setResults(null); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try {
        const r = await emitWithAck<{ q: string }, Res<{ people: Person[] }>>('modq:search', { q: s });
        if (r.ok) setResults(r.data.people); else say(r.error, true);
      } catch (e: any) { say(e?.message ?? 'შეცდომა', true); }
      finally { setSearching(false); }
    }, 300);
    return () => clearTimeout(t);
  }, [q, tab, say]);

  // 🔴 alive now: every 10 s while the tab is open.
  useEffect(() => {
    if (tab !== 'live') return;
    let stop = false;
    const load = () => {
      if (document.visibilityState === 'hidden') return;
      emitWithAck<undefined, Res<LiveInfo>>('modq:live')
        .then(r => { if (stop) return; if (r.ok) { setLive(r.data); setLiveErr(null); } else setLiveErr(r.error); })
        .catch(e => { if (!stop) setLiveErr(e?.message ?? 'შეცდომა'); });
    };
    load();
    const t = setInterval(load, 10_000);
    return () => { stop = true; clearInterval(t); };
  }, [tab]);

  // 🚫 mutes and bans: loaded when the tab opens (and after every lift); the "time left" re-renders every 30 s.
  const loadRestr = useCallback(() => {
    emitWithAck<undefined, Res<{ items: Restriction[] }>>('modq:restrictions')
      .then(r => { if (r.ok) { setRestr(r.data.items); setRestrErr(null); } else setRestrErr(r.error); })
      .catch(e => setRestrErr(e?.message ?? 'შეცდომა'));
  }, []);
  useEffect(() => {
    if (tab !== 'restr') return;
    loadRestr();
    const t = setInterval(() => { tick(n => n + 1); }, 30_000);
    return () => clearInterval(t);
  }, [tab, loadRestr]);

  const act = useCallback(async (payload: Record<string, unknown>, okText: string) => {
    setBusy(true);
    try {
      const r = await emitWithAck<any, Res<any>>('modq:act', payload);
      if (r.ok) {
        say('✓ ' + okText);
        setPending(null); setReason('');
        void refresh();
        if (tab === 'restr') loadRestr();
        if (tab === 'search') {
          const s = q.trim();
          if (s) emitWithAck<{ q: string }, Res<{ people: Person[] }>>('modq:search', { q: s }).then(x => { if (x.ok) setResults(x.data.people); }).catch(() => {});
        }
      } else say(r.error, true);
    } catch (e: any) { say(e?.message ?? 'შეცდომა', true); }
    finally { setBusy(false); }
  }, [refresh, say, q, tab, loadRestr]);

  const confirm = (status?: 'resolved' | 'rejected') => {
    if (!pending) return;
    const base = { reason: reason.trim() || undefined };
    if (pending.action === 'resolve') return act({ action: 'resolve', reportId: pending.reportId, status, ...base }, status === 'rejected' ? 'ჩივილი უარყოფილია' : 'ჩივილი დახურულია');
    if (pending.action === 'warn') return act({ action: 'warn', targetId: pending.targetId, ...base }, `${pending.name} გაფრთხილებულია`);
    if (pending.action === 'mute') return act({ action: 'mute', targetId: pending.targetId, minutes: pending.minutes, ...base }, `${pending.name} დამუტულია (${pending.minutes} წთ)`);
    if (pending.action === 'kick') return act({ action: 'kick', targetId: pending.targetId, ...base }, `${pending.name} გაგდებულია`);
    return act({ action: 'ban', targetId: pending.targetId, minutes: pending.minutes, ...base }, `${pending.name} დაბანილია`);
  };

  const common = (rid: string) => ({
    rid, rank, busy, pending, setPending: (p: Pending | null) => { setPending(p); setReason(''); },
  });

  const confirmFor = (rid: string) => pending && pending.key === rid ? (
    <ConfirmBar pending={pending} rank={rank} busy={busy} reason={reason} setReason={setReason}
      onCancel={() => { setPending(null); setReason(''); }} onConfirm={confirm}
      setMinutes={m => setPending({ ...pending, minutes: m })} />
  ) : null;

  const personRow = (p: Person, ridPrefix: string, extra?: React.ReactNode, kick = true) => {
    const rid = `${ridPrefix}:${p.id}`;
    return (
      <div key={rid} style={{ padding: 10, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}` }}>
        <div role="button" tabIndex={0} aria-expanded={openNotes === rid} data-testid="modq-person" onClick={() => setOpenNotes(openNotes === rid ? null : rid)}
          onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setOpenNotes(openNotes === rid ? null : rid); } }}
          style={{ display: 'flex', gap: 10, alignItems: 'center', cursor: 'pointer', minHeight: 36 }}>
          <Avatar p={p} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: INK, overflowWrap: 'anywhere' }}>{p.username}</span>
              {p.online && <span title="ონლაინ" style={{ width: 7, height: 7, borderRadius: '50%', background: '#34d399' }} />}
              {p.score != null && <Chip color="#fff" bg="rgba(255,77,109,0.45)">ქულა {p.score}</Chip>}
              {p.tag && <Chip>{p.tag}</Chip>}
              {p.modLevel && <Chip color="#00e5ff" bg="rgba(0,229,255,0.12)">🛡 {p.modLevel === 'owner' ? 'ოუნერი' : p.modLevel === 'admin' ? 'ადმინი' : p.modLevel === 'senior_moderator' ? 'უფროსი მოდ.' : 'მოდ.'}</Chip>}
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', marginTop: 3 }}>
              {p.openReports24h > 0 && <Chip color="#ff9db0" bg="rgba(255,77,109,0.14)">🚩 {p.openReports24h} / 24სთ</Chip>}
              {p.warnMute7d > 0 && <Chip color="#facc15" bg="rgba(250,204,21,0.12)">⚠️ {p.warnMute7d} / 7დ</Chip>}
              {p.muted && <Chip color="#f0abfc" bg="rgba(240,171,252,0.14)">🔇 დამუტულია</Chip>}
              {p.frozen && <Chip color="#7dd3fc" bg="rgba(125,211,252,0.14)">🧊 გაყინულია</Chip>}
              {p.banned && <Chip color={RED} bg="rgba(255,77,109,0.16)">🔨 დაბანილია</Chip>}
              {p.joinedAt && Date.now() - p.joinedAt < 86_400_000 && <Chip color="#a5b4fc" bg="rgba(165,180,252,0.14)">🆕 ახალი ანგარიში</Chip>}
              {(p.reportsDistinct24h ?? 0) > 1 && <Chip>{p.reportsDistinct24h} მომჩივანი</Chip>}
              {p.totalReports > 0 && p.openReports24h === 0 && <Chip>სულ ჩივილი: {p.totalReports}</Chip>}
              {(p.notes ?? 0) > 0 && <Chip color="#fde68a" bg="rgba(253,230,138,0.12)">📝 {p.notes}</Chip>}
            </div>
          </div>
          <span aria-hidden style={{ color: DIM, fontSize: 12, transform: openNotes === rid ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>
        </div>
        {openNotes === rid && <NotesBox targetId={p.id} say={say} onChanged={() => { void refresh(); if (tab === 'search' && q.trim()) emitWithAck<{ q: string }, Res<{ people: Person[] }>>('modq:search', { q: q.trim() }).then(x => { if (x.ok) setResults(x.data.people); }).catch(() => {}); }} />}
        {extra}
        <div style={{ marginTop: 8 }}>
          <PersonActions {...common(rid)} id={p.id} name={p.username} actable={p.actable && !p.banned} muted={p.muted} online={p.online} canKick={kick}
            onUnmute={() => act({ action: 'unmute', targetId: p.id }, `${p.username}-ს მუტი მოეხსნა`)} />
        </div>
        {confirmFor(rid)}
      </div>
    );
  };

  const reportRow = (r: QReport) => {
    const rid = `r:${r.id}`;
    const mine = r.assignedToId && r.assignedToId === data?.me.id;
    return (
      <div key={rid} style={{ padding: 10, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: `1px solid ${r.status === 'open' ? 'rgba(255,77,109,0.3)' : LINE}` }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
          <Chip color="#fff" bg="rgba(255,77,109,0.4)">{REASON[r.reason] ?? r.reason}</Chip>
          {r.autoFlag && <Chip color="#fb923c" bg="rgba(251,146,60,0.14)">🤖 ავტო</Chip>}
          {r.status === 'open' ? <Chip color="#34d399" bg="rgba(52,211,153,0.12)">ახალი</Chip> : <Chip color="#7dd3fc" bg="rgba(125,211,252,0.14)">👤 {mine ? 'შენთან' : r.assignedToName ?? 'განიხილება'}</Chip>}
          <span style={{ marginLeft: 'auto', fontSize: 11, color: DIM }}>{ago(r.createdAt)}</span>
        </div>
        <div style={{ fontSize: 14, color: INK, overflowWrap: 'anywhere' }}>
          <b>{r.targetName}</b>{r.targetOnline && <span title="ონლაინ" style={{ display: 'inline-block', width: 7, height: 7, borderRadius: '50%', background: '#34d399', marginLeft: 6 }} />}
          <span style={{ color: DIM, fontSize: 12 }}> ← {r.reporterName}</span>
        </div>
        {r.details && <div style={{ fontSize: 12, color: DIM, marginTop: 3, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.details}</div>}
        {confirmFor(rid + ':res')}
        <div style={{ marginTop: 8 }}>
          <PersonActions {...common(rid)} id={r.targetId} name={r.targetName} actable={r.targetActable && !r.targetBanned} muted={r.targetMuted} online={r.targetOnline} canKick
            lead={<>
              {!mine && <Btn disabled={busy} onClick={() => act({ action: 'assign', reportId: r.id }, 'ჩივილი შენზეა')}>🙋 ჩემზე</Btn>}
              <Btn tone="good" disabled={busy} onClick={() => { if (rank >= 1) void act({ action: 'resolve', reportId: r.id, status: 'resolved', reason: 'წაკითხულია' }, 'წაკითხულია ✓'); else markReadLocal(r.id); }}>👁 წავიკითხე</Btn>
              {rank >= 1 && <Btn tone="good" disabled={busy} onClick={() => { setPending({ key: rid + ':res', action: 'resolve', reportId: r.id, name: r.targetName }); setReason(''); }}>✅ დახურვა</Btn>}
            </>}
            onUnmute={() => act({ action: 'unmute', targetId: r.targetId }, `${r.targetName}-ს მუტი მოეხსნა`)} />
        </div>
        {confirmFor(rid)}
      </div>
    );
  };

  const loadingFirst = !data && !error;
  const counts = data?.counts;
  const tabBadge = (id: ModQuickTab): number => id === 'reports' ? (counts?.openReports ?? 0) : id === 'susp' ? (counts?.suspiciousOnline ?? 0) : 0;
  const visibleTabs = TABS.filter(t => t.id !== 'room' || room?.room);

  let body: React.ReactNode = null;
  if (error && !data) body = <Empty text={`⚠️ ${error}`} />;
  else if (loadingFirst) body = <Skeleton />;
  else if (data) {
    if (tab === 'reports') body = data.reports.filter(r => rank >= 1 || !readIds.has(r.id)).length === 0 ? <Empty text="ახალი ჩივილები არ არის ✅" /> : <div style={{ display: 'grid', gap: 8 }}>{data.reports.filter(r => rank >= 1 || !readIds.has(r.id)).map(reportRow)}</div>;
    else if (tab === 'susp') body = data.suspicious.length === 0 ? <Empty text="ეჭვმიტანილი ონლაინ ანგარიშები არ არის 🙂" /> : (
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ fontSize: 11, color: DIM, lineHeight: 1.4 }}>ქულა: 3 / ახალი ჩივილი (24სთ) · +2 ყოველ დამატებით მომჩივანზე · 2 / გაფრთხილება ან მუტი (7დ) · +3 თუ ანგარიში 24სთ-ზე ახალია</div>
        {data.suspicious.map(p => personRow(p, 's'))}
      </div>
    );
    else if (tab === 'restr') body = restrErr && !restr ? <Empty text={`⚠️ ${restrErr}`} /> : !restr ? <Skeleton /> : restr.length === 0 ? <Empty text="აქტიური მუტები და ბანები არ არის ✅" /> : (
      <div style={{ display: 'grid', gap: 8 }}>
        {restr.map(r => {
          const k = KIND[r.kind];
          return (
            <div key={r.id} data-testid="modq-restr" style={{ padding: 10, borderRadius: 14, background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}` }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                <Chip color={k.color} bg={k.bg}>{k.icon} {k.label}</Chip>
                <span style={{ fontSize: 14, fontWeight: 700, color: INK, overflowWrap: 'anywhere' }}>{r.targetName}</span>
                <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 700, color: r.expiresAt == null ? '#7dd3fc' : INK, whiteSpace: 'nowrap' }}>{timeLeft(r.expiresAt)}</span>
              </div>
              <div style={{ fontSize: 12, color: DIM, marginTop: 4, overflowWrap: 'anywhere' }}>
                {r.by}{r.issuedAt ? ` · ${ago(r.issuedAt)}` : ''}{niceReason(r.reason) ? ` · ${niceReason(r.reason)}` : ''}
              </div>
              {r.canLift && <div style={{ marginTop: 8 }}><Btn tone="good" disabled={busy} onClick={() => act({ action: r.kind === 'ban' ? 'unban' : r.kind === 'mute' ? 'unmute' : 'unfreeze', targetId: r.targetId }, `${r.targetName}: ${k.done}`)}>✓ მოხსნა</Btn></div>}
            </div>
          );
        })}
      </div>
    );
    else if (tab === 'live') body = liveErr && !live ? <Empty text={`⚠️ ${liveErr}`} /> : !live ? <Skeleton /> : live.games.length === 0 ? <Empty text="ახლა არავინ თამაშობს 😴" /> : (
      <div style={{ display: 'grid', gap: 6 }}>
        <div style={{ fontSize: 12, color: DIM }}>ახლა თამაშობს {live.people} ადამიანი · {live.tables} მაგიდა · ახლდება 10 წამში ერთხელ</div>
        {live.games.map(g => (
          <div key={g.prefix} data-testid="modq-live-row" style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, padding: '6px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}` }}>
            <span style={{ fontSize: 20, width: 26, textAlign: 'center' }}>{g.emoji}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 700, color: INK, overflowWrap: 'anywhere' }}>{g.title}</span>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#34d399', whiteSpace: 'nowrap' }}>👤 {g.people}</span>
            <span style={{ fontSize: 12, color: DIM, whiteSpace: 'nowrap', minWidth: 52, textAlign: 'right' }}>🎴 {g.tables}</span>
          </div>
        ))}
      </div>
    );
    else if (tab === 'recent') body = data.recent.length === 0 ? <Empty text="ქმედებები ჯერ არ არის" /> : (
      <div style={{ display: 'grid', gap: 6 }}>
        {data.recent.map(l => {
          const a = ACTION_LOG[l.action] ?? { icon: '•', text: l.action };
          return (
            <div key={l.id} style={{ display: 'flex', gap: 8, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: `1px solid ${LINE}` }}>
              <span style={{ fontSize: 16, lineHeight: '20px' }}>{a.icon}</span>
              <div style={{ minWidth: 0, flex: 1, fontSize: 13, color: INK, overflowWrap: 'anywhere' }}>
                <b>{l.by}</b> <span style={{ color: DIM }}>{a.text}</span> <b>{l.targetName}</b>{l.duration ? <span style={{ color: DIM }}> · {fmtDur(l.duration)}</span> : null}
                {niceReason(l.reason) && <div style={{ fontSize: 12, color: DIM, marginTop: 1 }}>{niceReason(l.reason)}</div>}
              </div>
              <span style={{ fontSize: 11, color: DIM, whiteSpace: 'nowrap' }}>{ago(l.at)}</span>
            </div>
          );
        })}
      </div>
    );
    else if (tab === 'search') body = (
      <div style={{ display: 'grid', gap: 8 }}>
        <input value={q} onChange={e => setQ(e.target.value.slice(0, 40))} placeholder="სახელი ან #ID…" autoFocus
          style={{ width: '100%', boxSizing: 'border-box', minHeight: 42, padding: '0 12px', borderRadius: 12, fontSize: 15, color: INK, background: 'rgba(0,0,0,0.35)', border: `1px solid ${LINE}`, outline: 'none' }} />
        {searching && <div style={{ fontSize: 12, color: DIM }}>ვეძებ…</div>}
        {results && results.length === 0 && !searching && <Empty text="ვერაფერი მოიძებნა" />}
        {results?.map(p => personRow(p, 'q'))}
        {!results && !searching && <Empty text="ჩაწერე მინიმუმ 2 ასო ან ID" />}
      </div>
    );
    else if (tab === 'room') body = !room?.room ? <Empty text="ოთახში არ ხარ" /> : (
      <div style={{ display: 'grid', gap: 8 }}>
        <div style={{ fontSize: 12, color: DIM }}>{room.room.label} · {room.people.length} მოთამაშე</div>
        {room.people.length === 0 ? <Empty text="სხვა მოთამაშეები ჯერ არ არიან" /> : room.people.map(p => personRow(p, 'o', undefined, room.room!.kind === 'classic'))}
      </div>
    );
  }

  return (
    <>
      <motion.div key="bd" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={close}
        style={{ position: 'fixed', inset: 0, zIndex: Z_SHEET, background: 'rgba(0,0,0,0.55)' }} />
      <motion.div key="sheet" role="dialog" aria-label="მოდერატორის სწრაფი პანელი"
        initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 380, damping: 36 }}
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: Z_SHEET + 1, margin: '0 auto', width: '100%', maxWidth: 560, height: 'min(86dvh, 760px)', display: 'flex', flexDirection: 'column', boxSizing: 'border-box',
          background: 'rgba(10,6,24,0.99)', border: `1px solid ${LINE}`, borderBottom: 'none', borderRadius: '20px 20px 0 0', boxShadow: '0 -12px 50px rgba(0,0,0,0.6)', color: INK, overflow: 'hidden' }}>
        {/* header */}
        <div style={{ padding: '10px 12px 6px', display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 20 }}>🛡</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 15, fontWeight: 800, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>სწრაფი პანელი</div>
            <div style={{ fontSize: 11, color: DIM, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{loading ? 'ახლდება…' : data ? `განახლდა · ${data.counts.openReports} ღია ჩივილი` : ' '}</div>
          </div>
          <button onClick={() => void refresh()} aria-label="განახლება" style={{ width: 38, height: 38, borderRadius: 10, border: `1px solid ${LINE}`, background: 'rgba(255,255,255,0.05)', color: INK, fontSize: 16 }}>
            <span className={loading ? 'animate-spin' : ''} style={{ display: 'inline-block' }}>↻</span>
          </button>
          <button onClick={() => { setHidden(true); close(); }} title="დაპატარავება" style={{ minHeight: 38, padding: '0 10px', borderRadius: 10, border: `1px solid ${LINE}`, background: 'rgba(255,255,255,0.05)', color: DIM, fontSize: 12 }}>დაპატარავება</button>
          <button onClick={close} aria-label="დახურვა" style={{ width: 38, height: 38, borderRadius: 10, border: `1px solid ${LINE}`, background: 'rgba(255,255,255,0.05)', color: INK, fontSize: 16 }}>✕</button>
        </div>
        {/* tabs */}
        <div ref={tabBar} data-testid="modq-tabs" style={{ display: 'flex', gap: 4, padding: '0 8px 8px', overflowX: 'auto', overflowY: 'hidden', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch', flexShrink: 0 }}>
          {visibleTabs.map(t => {
            const on = tab === t.id; const n = tabBadge(t.id);
            return (
              <button key={t.id} data-tab={t.id} onClick={() => { setTab(t.id); setPending(null); setOpenNotes(null); }}
                style={{ position: 'relative', flex: '1 0 auto', minWidth: 62, minHeight: 46, padding: '4px 6px', borderRadius: 12, fontSize: 11, fontWeight: 700, color: on ? '#fff' : DIM, background: on ? 'rgba(255,77,109,0.22)' : 'rgba(255,255,255,0.04)', border: `1px solid ${on ? 'rgba(255,77,109,0.55)' : LINE}`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, overflow: 'hidden' }}>
                <span style={{ fontSize: 15, lineHeight: '18px' }}>{t.icon}</span>
                <span style={{ whiteSpace: 'nowrap' }}>{t.label}</span>
                {n > 0 && <span style={{ position: 'absolute', top: 2, right: 3, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8, background: RED, color: '#fff', fontSize: 10, lineHeight: '16px', textAlign: 'center' }}>{n > 99 ? '99+' : n}</span>}
              </button>
            );
          })}
        </div>
        {/* body */}
        <div ref={scroller}
          onTouchStart={e => { pull.current = { y: e.touches[0]!.clientY, on: (scroller.current?.scrollTop ?? 1) <= 0 }; }}
          onTouchEnd={e => { if (pull.current.on && e.changedTouches[0]!.clientY - pull.current.y > 80) void refresh(); pull.current.on = false; }}
          style={{ flex: 1, overflowY: 'auto', overscrollBehavior: 'contain', padding: '2px 10px 14px', WebkitOverflowScrolling: 'touch' }}>
          {body}
        </div>
        {/* footer */}
        <div style={{ padding: '8px 12px calc(8px + env(safe-area-inset-bottom, 0px))', borderTop: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', gap: 8 }}>
          <div style={{ flex: 1, minWidth: 0, fontSize: 11, color: DIM }}>დონე: {data?.me.level === 'owner' ? 'ოუნერი' : data?.me.level === 'admin' ? 'ადმინი' : data?.me.level === 'senior_moderator' ? 'უფროსი მოდერატორი' : 'მოდერატორი'}</div>
          <button onClick={() => { close(); setFull(true); }} style={{ minHeight: 38, padding: '0 14px', borderRadius: 10, border: '1px solid rgba(0,229,255,0.4)', background: 'rgba(0,229,255,0.1)', color: '#00e5ff', fontSize: 13, fontWeight: 700 }}>სრული პანელი ›</button>
        </div>
        {/* feedback */}
        <AnimatePresence>
          {flash && (
            <motion.div key={flash.text} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              style={{ position: 'absolute', left: 12, right: 12, bottom: 64, padding: '10px 12px', borderRadius: 12, fontSize: 13, fontWeight: 700, textAlign: 'center', pointerEvents: 'none',
                color: flash.bad ? '#ffb3c1' : '#6ee7b7', background: flash.bad ? 'rgba(80,10,30,0.97)' : 'rgba(6,50,36,0.97)', border: `1px solid ${flash.bad ? 'rgba(255,77,109,0.5)' : 'rgba(52,211,153,0.5)'}` }}>
              {flash.text}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </>
  );
}

// ── floating shield ──────────────────────────────────────────────────
function FloatingShield({ mini = false }: { mini?: boolean }) {
  const { counts, openPanel } = useModQuickStore();
  const [y, setY] = useState(readFloatY);
  const drag = useRef<{ startY: number; startPct: number; moved: boolean } | null>(null);
  const wasDrag = useRef(false);
  const n = counts?.openReports ?? 0;

  return (
    <button
      aria-label="მოდერატორის სწრაფი პანელი"
      data-testid="modq-float"
      // A new touch starts clean: after a drag the browser swallows the click, and the "was a drag" flag used to stay set and eat the NEXT real tap — which is why the shield sometimes did not open.
      onPointerDown={e => { wasDrag.current = false; drag.current = { startY: e.clientY, startPct: y, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerMove={e => {
        const d = drag.current; if (!d) return;
        const dy = e.clientY - d.startY;
        if (Math.abs(dy) > 12) d.moved = true; // a finger always wobbles a little: only a real drag counts
        if (d.moved) setY(Math.min(85, Math.max(12, d.startPct + (dy / window.innerHeight) * 100)));
      }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d?.moved) { writeFloatY(y); wasDrag.current = true; } }}
      onPointerCancel={() => { drag.current = null; }}
      // Open on `click`, not on pointerup: the click that follows a pointerup would land on the backdrop the sheet has just put under the finger and close it again.
      onClick={() => { if (wasDrag.current) { wasDrag.current = false; return; } openPanel(); }}
      style={{ position: 'fixed', left: 0, top: `${y}%`, zIndex: Z_BTN, width: mini ? 20 : 40, height: 54, opacity: mini ? 0.55 : 0.7, padding: 0, border: '1px solid rgba(255,77,109,0.5)', borderLeft: 'none', borderRadius: '0 14px 14px 0',
        background: 'linear-gradient(135deg, rgba(60,10,28,0.94), rgba(20,8,40,0.94))', color: '#fff', fontSize: 20, boxShadow: '0 4px 16px rgba(0,0,0,0.5)', touchAction: 'none', userSelect: 'none', cursor: 'pointer' }}>
      {mini ? <span style={{ fontSize: 11 }}>›</span> : '🛡'}
      {n > 0 && (
        <span style={{ position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, padding: '0 4px', boxSizing: 'border-box', borderRadius: 9, background: RED, color: '#fff', fontSize: 11, fontWeight: 800, lineHeight: '18px', border: '1.5px solid rgba(10,6,24,0.95)' }}>{n > 99 ? '99+' : n}</span>
      )}
    </button>
  );
}

/** Shield for page headers (community, games): same panel, always shown to moderators. */
export function ModQuickTopButton({ size = 32 }: { size?: number }) {
  const isMod = useAuthStore(s => s.profile?.isModerator ?? false);
  const { counts, openPanel } = useModQuickStore();
  if (!isMod) return null;
  const n = counts?.openReports ?? 0;
  return (
    <button onClick={() => openPanel()} aria-label="მოდერატორის სწრაფი პანელი" title="სწრაფი პანელი" data-testid="modq-top"
      style={{ position: 'relative', width: size, height: size, borderRadius: '50%', fontSize: 14, border: '1px solid rgba(255,77,109,0.5)', background: 'rgba(255,77,109,0.12)', color: '#fff', cursor: 'pointer', flexShrink: 0 }}>
      🛡
      {n > 0 && <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 16, height: 16, padding: '0 4px', boxSizing: 'border-box', borderRadius: 8, background: RED, color: '#fff', fontSize: 10, fontWeight: 800, lineHeight: '16px' }}>{n > 99 ? '99+' : n}</span>}
    </button>
  );
}

/** Mounted once in App. Renders nothing for anyone who is not a moderator. */
export function ModQuickPanel() {
  const isMod = useAuthStore(s => s.profile?.isModerator ?? false);
  const { open, hidden, setCounts, full, setFull } = useModQuickStore();

  // Badge: poll every 45 s while the panel is closed, plus the server's push when a report arrives.
  useEffect(() => {
    if (!isMod) { setCounts(null); return; }
    let stop = false;
    const pull = () => {
      if (stop || useModQuickStore.getState().open || document.visibilityState !== 'visible') return;
      emitWithAck<undefined, Res<ModQuickCounts>>('modq:counts').then(r => { if (!stop && r.ok) setCounts(r.data); }).catch(() => {});
    };
    pull();
    const t = setInterval(pull, 45_000);
    const onPush = (c: ModQuickCounts) => { if (!stop && c && typeof c.openReports === 'number') setCounts(c); };
    socket.on('modq:badge' as any, onPush);
    socket.on('connect', pull);
    return () => { stop = true; clearInterval(t); socket.off('modq:badge' as any, onPush); socket.off('connect', pull); };
  }, [isMod, setCounts]);

  const sheet = useMemo(() => (open ? <Sheet key="sheet" /> : null), [open]);
  if (!isMod) return null;
  return createPortal(
    <>
      {!open && <FloatingShield mini={hidden} />}
      <AnimatePresence>{sheet}</AnimatePresence>
      {/* The full dashboard sits at z-251, under every game; this wrapper makes it its own stacking context above them. */}
      {full && <div style={{ position: 'relative', zIndex: Z_SHEET + 2 }}><ModPanel open onClose={() => setFull(false)} /></div>}
    </>,
    document.body,
  );
}
