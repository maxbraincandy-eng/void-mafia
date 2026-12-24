import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import './liveTables.css';

interface Person { name: string; connected: boolean; host?: boolean }
interface Table {
  prefix: string; game: string; id: string; title: string; emoji: string; code: string | null; name: string | null; host: string | null;
  players: Person[]; watchers: string[]; private: boolean; state: 'lobby' | 'playing' | 'over'; since: number | null; watchable: boolean;
}
interface Other { kind: string; id: string; title: string; name: string | null; people: string[]; closable: boolean; since: number | null }
interface View { playing: number; waiting: number; watching: number; safe: boolean; tables: Table[]; others: Other[]; at: number }
type Ack<T> = { ok: boolean; error?: string; data?: T };

const STATE = { playing: 'თამაშობენ', lobby: 'ლობი', over: 'დასრულდა' } as const;
const REFRESH_MS = 5000;

function ago(since: number | null, now: number): string {
  if (!since) return '';
  const min = Math.max(0, Math.floor((now - since) / 60000));
  if (min < 1) return 'ახლახან';
  return min < 60 ? `${min} წთ` : `${Math.floor(min / 60)} სთ ${min % 60} წთ`;
}

/** The list itself, over the whole screen. It asks again every few seconds, and not while the phone is elsewhere. */
function LiveTablesScreen({ onClose, onEntered }: { onClose: () => void; onEntered: () => void }) {
  const [view, setView] = useState<View | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await emitWithAck<object, Ack<View>>('owner:tables', {});
      if (r?.ok && r.data) setView(r.data);
      else setError(r?.error ?? 'ვერ ჩაიტვირთა');
    } catch { /* the next pass tries again */ }
  }, []);
  useEffect(() => {
    let timer: number | null = null;
    const run = () => {
      if (timer) window.clearInterval(timer);
      timer = null;
      if (document.hidden) return;
      void load();
      timer = window.setInterval(() => { void load(); }, REFRESH_MS);
    };
    run();
    document.addEventListener('visibilitychange', run);
    return () => { if (timer) window.clearInterval(timer); document.removeEventListener('visibilitychange', run); };
  }, [load]);

  const watch = async (t: Table) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const pass = await emitWithAck<object, Ack<{ game: string; code: string }>>('owner:table_watch', { prefix: t.prefix, id: t.id });
      if (!pass.ok || !pass.data) throw new Error(pass.error ?? 'ვერ მოხერხდა');
      // Loaded on demand: it reaches into every game's store.
      const { openAsWatcher } = await import('@/lib/openAsWatcher');
      if (!(await openAsWatcher(pass.data.game, pass.data.code))) throw new Error('ყურება ვერ მოხერხდა');
      onEntered();
      return;
    } catch (e: any) { setError(e?.message ?? 'ვერ მოხერხდა'); }
    setBusy(false);
  };

  const close = async (prefix: string, id: string) => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const r = await emitWithAck<object, Ack<null>>('owner:table_close', { prefix, id });
      if (!r.ok) setError(r.error ?? 'ვერ დაიხურა');
    } catch { setError('ვერ დაიხურა'); }
    setAsking(null); setBusy(false);
    await load();
  };

  /** Closing takes two taps: the first one only asks. */
  const closer = (key: string, prefix: string, id: string) => asking === key ? (
    <>
      <span className="lt-ask">ნამდვილად დავხურო? ყველა გავა.</span>
      <button type="button" className="lt-btn" data-v="danger" disabled={busy} data-testid="lt-close-yes" onClick={() => void close(prefix, id)}>კი, დახურე</button>
      <button type="button" className="lt-btn" onClick={() => setAsking(null)}>არა</button>
    </>
  ) : <button type="button" className="lt-btn" data-v="danger" data-testid="lt-close" onClick={() => setAsking(key)}>დახურვა</button>;

  const now = view?.at ?? Date.now();
  const atTables = view ? view.tables.length : 0;
  const elsewhere = view ? view.others.reduce((n, o) => n + o.people.length, 0) : 0;

  return createPortal(
    <div className="lt" role="dialog" aria-modal="true" aria-label="აქტიური მაგიდები" data-testid="live-tables">
      <header className="lt-head">
        <h2>აქტიური მაგიდები</h2>
        <button type="button" className="lt-x" aria-label="დახურვა" data-testid="lt-exit" onClick={onClose}>✕</button>
      </header>
      <div className="lt-body">
        {!view && !error && <p className="lt-muted">იტვირთება…</p>}
        {view && (
          <div className="lt-banner" data-safe={view.safe} data-testid="lt-banner">
            <strong>{view.safe ? '✅ დეპლოი უსაფრთხოა' : '⛔ თამაშობენ — დეპლოი არ ღირს'}</strong>
            <span data-testid="lt-total">ახლა თამაშობს {view.playing} კაცი</span>
            <small>
              მაგიდა: {atTables} · ლობიში/შედეგებზე: {view.waiting} · უყურებს: {view.watching}
              {elsewhere > 0 ? ` · სხვა ოთახებში: ${elsewhere}` : ''}
            </small>
          </div>
        )}
        {error && <p role="alert" className="lt-error">{error}</p>}
        {view && view.tables.length === 0 && <p className="lt-muted">ახლა არც ერთი მაგიდა არ არის.</p>}

        {view?.tables.map(t => {
          const key = `${t.prefix}:${t.id}`;
          return (
            <article key={key} className="lt-card" data-testid="lt-table" data-game={t.prefix}>
              <div className="lt-title">
                <span aria-hidden>{t.emoji}</span>
                <b>{t.title}</b>
                <span className="lt-state" data-state={t.state}>{STATE[t.state]}</span>
              </div>
              <p className="lt-meta">
                {t.private && <span title="პირადი ოთახი">🔒 პირადი · </span>}
                {t.name ? `${t.name} · ` : ''}{t.code ? `კოდი ${t.code} · ` : ''}ჰოსტი: {t.host ?? '—'}{t.since ? ` · ${ago(t.since, now)}` : ''}
              </p>
              <ul className="lt-people" aria-label={`მოთამაშეები: ${t.players.length}`}>
                {t.players.map((p, i) => <li key={i} data-off={!p.connected}>{p.host ? '👑 ' : ''}{p.name}{p.connected ? '' : ' (გათიშული)'}</li>)}
                {t.watchers.map((w, i) => <li key={`w${i}`} data-watch="true">👁 {w}</li>)}
              </ul>
              <div className="lt-actions">
                {t.watchable
                  ? <button type="button" className="lt-btn" disabled={busy} data-testid="lt-watch" onClick={() => void watch(t)}>უხილავად ყურება</button>
                  : <span className="lt-ask">ყურება არ აქვს</span>}
                {closer(key, t.prefix, t.id)}
              </div>
            </article>
          );
        })}

        {view && view.others.length > 0 && <h3 className="lt-h3">სხვა ცოცხალი ოთახები</h3>}
        {view?.others.map(o => {
          const key = `${o.kind}:${o.id}`;
          return (
            <article key={key} className="lt-card" data-testid="lt-other">
              <div className="lt-title"><b>{o.title}</b></div>
              <p className="lt-meta">{o.name ?? ''}{o.since ? ` · ${ago(o.since, now)}` : ''}</p>
              <ul className="lt-people">{o.people.map((p, i) => <li key={i}>{p}</li>)}</ul>
              {o.closable && <div className="lt-actions">{closer(key, o.kind, o.id)}</div>}
            </article>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}

/** The owner's way in: on their profile page and in the admin console. The server refuses everybody else. */
export function OwnerLiveTables({ onEntered }: { onEntered?: () => void }) {
  const isOwner = useAuthStore(s => s.profile?.moderatorLevel === 'owner');
  const [open, setOpen] = useState(false);
  if (!isOwner) return null;
  return (
    <>
      <button type="button" className="lt-open" data-testid="open-live-tables" onClick={() => setOpen(true)}>
        <span aria-hidden>🎲</span>
        <span className="lt-open-text"><b>აქტიური მაგიდები</b><small>ვინ თამაშობს ახლა · დეპლოი უსაფრთხოა?</small></span>
        <span aria-hidden>›</span>
      </button>
      {open && <LiveTablesScreen onClose={() => setOpen(false)} onEntered={() => { setOpen(false); onEntered?.(); }} />}
    </>
  );
}
