/** The owner's «დღის სტატისტიკა» and «ქოინების კონტროლი»: two short rows that open full screens. Read-only; the server refuses everybody else. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useSocialStore } from '@/store/socialStore';
import './liveTables.css';
import './ownerReports.css';

type Ack<T> = { ok: boolean; error?: string; data?: T };
type Period = 'today' | 'yesterday' | 'week';
const PERIODS: Array<[Period, string]> = [['today', 'დღეს'], ['yesterday', 'გუშინ'], ['week', '7 დღე']];

interface PeriodStats {
  active: number | null; activeSince: number | null; registrations: number;
  games: Array<{ title: string; count: number }>; gamesTotal: number;
  reports: { total: number; players: number; posts: number; mars: number; auto: number };
  busiest: { hour: number; players: number } | null;
}
interface Stats {
  at: number; online: number; periods: Record<Period, PeriodStats>;
  returned: { came: number; of: number }; recording: { activeSince: number; gamesSince: number };
}
interface Who { playerId: string; name: string; avatar: string; avatarUrl: string | null }
interface Line { source: string; label: string; coins: number }
interface Coins {
  period: 'today' | 'week'; made: Line[]; madeTotal: number; spent: Line[]; spentTotal: number;
  transferred: number; returned: number; removed: number; circulation: number; ownersHold: number;
  top: Array<Who & { coins: number }>; flags: Array<Who & { reasons: string[] }>; more: boolean;
}
interface Ledger extends Who { balance: number; rows: Array<{ id: string; amount: number; balance: number; at: number; label: string; note: string }> }

const num = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const tbilisi = (at: number) => new Date(at + 4 * 3600_000).toISOString();
const date = (at: number) => `${tbilisi(at).slice(8, 10)}.${tbilisi(at).slice(5, 7)}`;
const when = (at: number) => `${date(at)} ${tbilisi(at).slice(11, 16)}`;

/** Asks once when opened (and when `data` changes); again only on ↻ or a pull down. */
function useAsk<T>(event: string, data: object) {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const key = JSON.stringify(data);
  const turn = useRef(0);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    setBusy(true); setError(null);
    try {
      const r = await emitWithAck<object, Ack<T>>(event, JSON.parse(key));
      if (mine !== turn.current) return;
      if (r?.ok && r.data) setValue(r.data); else setError(r?.error ?? 'ვერ ჩაიტვირთა');
    } catch { if (mine === turn.current) setError('ვერ ჩაიტვირთა'); }
    if (mine === turn.current) setBusy(false);
  }, [event, key]);
  useEffect(() => { setValue(null); void load(); }, [load]);
  return { value, error, busy, load };
}

function Screen({ title, testId, onClose, onReload, busy, children }: { title: string; testId: string; onClose: () => void; onReload: () => void; busy: boolean; children: ReactNode }) {
  const start = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  return createPortal(
    <div className="lt ow" role="dialog" aria-modal="true" aria-label={title} data-testid={testId}>
      <header className="lt-head">
        <button type="button" className="lt-x" aria-label="განახლება" data-testid="ow-reload" disabled={busy} onClick={onReload}>↻</button>
        <h2>{title}</h2>
        <button type="button" className="lt-x" aria-label="დახურვა" data-testid="ow-exit" onClick={onClose}>✕</button>
      </header>
      <div
        className="lt-body"
        onTouchStart={e => { start.current = e.currentTarget.scrollTop <= 0 ? e.touches[0]!.clientY : null; }}
        onTouchMove={e => { if (start.current != null) setPull(Math.max(0, e.touches[0]!.clientY - start.current)); }}
        onTouchEnd={() => { if (pull > 90 && !busy) onReload(); start.current = null; setPull(0); }}
      >
        {(pull > 20 || busy) && <p className="lt-muted ow-pull">{busy ? 'იტვირთება…' : pull > 90 ? 'აუშვი განსაახლებლად' : 'ჩამოწიე განსაახლებლად'}</p>}
        {children}
      </div>
    </div>,
    document.body,
  );
}

function Chips<T extends string>({ value, options, onPick }: { value: T; options: Array<[T, string]>; onPick: (v: T) => void }) {
  return (
    <div className="ow-chips">
      {options.map(([v, label]) => <button key={v} type="button" className="lt-btn" aria-pressed={value === v} data-testid={`ow-chip-${v}`} onClick={() => onPick(v)}>{label}</button>)}
    </div>
  );
}

function StatsScreen({ onClose }: { onClose: () => void }) {
  const { value: s, error, busy, load } = useAsk<Stats>('owner:stats', {});
  const [period, setPeriod] = useState<Period>('today');
  const row = (label: string, cell: (p: PeriodStats) => ReactNode, id: string) => (
    <tr data-testid={`ow-row-${id}`} data-row={id}><th scope="row">{label}</th>{PERIODS.map(([k]) => <td key={k}>{cell(s!.periods[k])}</td>)}</tr>
  );
  const p = s?.periods[period];
  const from = s ? { today: 0, yesterday: 1, week: 6 }[period] : 0;
  const gamesPartial = s && s.recording.gamesSince > Math.floor((s.at + 4 * 3600_000) / 86_400_000 - from) * 86_400_000 - 4 * 3600_000;
  return (
    <Screen title="დღის სტატისტიკა" testId="owner-stats" onClose={onClose} onReload={() => void load()} busy={busy}>
      {error && <p role="alert" className="lt-error">{error}</p>}
      {s && p && <>
        <div className="lt-card ow-now"><span>ახლა ონლაინ</span><b data-testid="ow-online">{num(s.online)}</b></div>
        <div className="lt-card">
          <table className="ow-table">
            <thead><tr><td />{PERIODS.map(([k, l]) => <th key={k} scope="col">{l}</th>)}</tr></thead>
            <tbody>
              {row('აქტიური მოთამაშე', x => x.active == null ? '—' : <>{num(x.active)}{x.activeSince ? '*' : ''}</>, 'active')}
              {row('ახალი რეგისტრაცია', x => num(x.registrations), 'new')}
              {row('ნათამაშები პარტია', x => num(x.gamesTotal), 'games')}
              {row('საჩივარი', x => num(x.reports.total), 'reports')}
              {row('დატვირთული საათი', x => x.busiest ? <>{String(x.busiest.hour).padStart(2, '0')}:00<small>{x.busiest.players} კაცი</small></> : '—', 'busy')}
            </tbody>
          </table>
          {(s.periods.yesterday.active == null || s.periods.week.activeSince) && <p className="lt-muted" data-testid="ow-since">* აქტიურების აღრიცხვა დაიწყო {date(s.recording.activeSince)}; უფრო ადრინდელი დღეები არ იცის.</p>}
        </div>
        <div className="lt-card" data-testid="ow-returned">
          <div className="lt-title"><b>გუშინდელი ახლებიდან დღეს დაბრუნდა</b><span className="ow-big">{s.returned.came} / {s.returned.of}</span></div>
        </div>
        <Chips value={period} options={PERIODS} onPick={setPeriod} />
        <div className="lt-card" data-testid="ow-games">
          <div className="lt-title"><b>თამაშები</b></div>
          {p.games.length === 0 ? <p className="lt-muted">დასრულებული პარტია არ არის.</p>
            : <ul className="ow-list">{p.games.map(g => <li key={g.title}><span>{g.title}</span><b>{num(g.count)}</b></li>)}</ul>}
          {gamesPartial && <p className="lt-muted">მაფიის გარდა სხვა თამაშების აღრიცხვა დაიწყო {date(s.recording.gamesSince)}.</p>}
          <p className="lt-muted">ითვლება დასრულებული პარტიები მინიმუმ 2 ადამიანით; საათიც ამათით ითვლება (თბილისის დროით).</p>
        </div>
        <div className="lt-card">
          <div className="lt-title"><b>საჩივრები</b><span className="ow-big">{p.reports.total}</span></div>
          <p className="lt-meta">მოთამაშეზე {p.reports.players} · პოსტზე {p.reports.posts} · მარსზე {p.reports.mars} · ავტომატური {p.reports.auto}</p>
        </div>
        <p className="lt-muted">მფლობელების აქტივობა არსად არ ითვლება.</p>
      </>}
    </Screen>
  );
}

function Person({ who, children, onOpen }: { who: Who; children: ReactNode; onOpen: () => void }) {
  return (
    <button type="button" className="ow-person" data-testid="ow-person" onClick={onOpen}>
      {who.avatarUrl ? <img src={who.avatarUrl} alt="" /> : <span className="ow-ava" aria-hidden>{who.avatar.slice(0, 2)}</span>}
      <span className="ow-who"><b>{who.name}</b>{children}</span>
      <span aria-hidden>›</span>
    </button>
  );
}

function LedgerScreen({ playerId, onClose }: { playerId: string; onClose: () => void }) {
  const { value: l, error, busy, load } = useAsk<Ledger>('owner:coins_ledger', { playerId });
  return (
    <Screen title={l?.name ?? 'ქოინები'} testId="owner-ledger" onClose={onClose} onReload={() => void load()} busy={busy}>
      {error && <p role="alert" className="lt-error">{error}</p>}
      {l && <>
        <div className="lt-card ow-now"><span>ბალანსი</span><b>{num(l.balance)}</b></div>
        <button type="button" className="lt-btn" data-testid="ow-profile" onClick={() => useSocialStore.getState().openProfile(playerId)}>პროფილის ნახვა</button>
        <div className="lt-card">
          <div className="lt-title"><b>ბოლო {l.rows.length} ჩანაწერი</b></div>
          <ul className="ow-list">
            {l.rows.map(r => (
              <li key={r.id} data-testid="ow-ledger-row">
                <span>{r.label}<small>{when(r.at)}{r.note ? ` · ${r.note}` : ''}</small></span>
                <b data-sign={r.amount > 0 ? 'up' : 'down'}>{r.amount > 0 ? '+' : '−'}{num(Math.abs(r.amount))}</b>
              </li>
            ))}
          </ul>
        </div>
      </>}
    </Screen>
  );
}

function CoinsScreen({ onClose }: { onClose: () => void }) {
  const [period, setPeriod] = useState<'today' | 'week'>('today');
  const { value: c, error, busy, load } = useAsk<Coins>('owner:coins', { period });
  const [player, setPlayer] = useState<string | null>(null);
  const lines = (list: Line[]) => <ul className="ow-list">{list.map(x => <li key={x.source}><span>{x.label}</span><b>{num(x.coins)}</b></li>)}</ul>;
  return (
    <>
      <Screen title="ქოინების კონტროლი" testId="owner-coins" onClose={onClose} onReload={() => void load()} busy={busy}>
        <Chips value={period} options={[['today', 'დღეს'], ['week', '7 დღე']]} onPick={setPeriod} />
        {error && <p role="alert" className="lt-error">{error}</p>}
        {c && <>
          <div className="lt-card ow-now"><span>ბრუნვაში სულ<small>მფლობელებს აქვთ: {num(c.ownersHold)} (არ ითვლება)</small></span><b data-testid="ow-circulation">{num(c.circulation)}</b></div>
          <div className="lt-card" data-testid="ow-made">
            <div className="lt-title"><b>შეიქმნა</b><span className="ow-big">+{num(c.madeTotal)}</span></div>
            {lines(c.made)}
          </div>
          <div className="lt-card" data-testid="ow-spent">
            <div className="lt-title"><b>დაიხარჯა</b><span className="ow-big">−{num(c.spentTotal)}</span></div>
            {lines(c.spent)}
            {(c.transferred > 0 || c.returned > 0 || c.removed > 0) && <p className="lt-muted">ეთერის საჩუქრებით გადაეცა {num(c.transferred)} · დაბრუნდა {num(c.returned)} · ადმინმა ჩამოაჭრა {num(c.removed)}</p>}
          </div>
          <h3 className="lt-h3">საეჭვო</h3>
          {c.flags.length === 0 && <p className="lt-muted">საეჭვო არაფერია.</p>}
          <div className="ow-people" data-testid="ow-flags">
            {c.flags.map(f => <Person key={f.playerId} who={f} onOpen={() => setPlayer(f.playerId)}>{f.reasons.map(r => <small key={r} className="ow-reason">{r}</small>)}</Person>)}
          </div>
          {c.more && <p className="lt-muted">სია შემოკლებულია.</p>}
          <h3 className="lt-h3">ყველაზე მეტი მიიღო</h3>
          {c.top.length === 0 && <p className="lt-muted">ამ პერიოდში არავის.</p>}
          <div className="ow-people" data-testid="ow-top">
            {c.top.map(t => <Person key={t.playerId} who={t} onOpen={() => setPlayer(t.playerId)}><small>+{num(t.coins)}</small></Person>)}
          </div>
        </>}
      </Screen>
      {player && <LedgerScreen playerId={player} onClose={() => setPlayer(null)} />}
    </>
  );
}

/** Beside «აქტიური მაგიდები»: on the owner's profile and in the admin console. */
export function OwnerReports() {
  const isOwner = useAuthStore(s => s.profile?.moderatorLevel === 'owner');
  const [open, setOpen] = useState<'stats' | 'coins' | null>(null);
  if (!isOwner) return null;
  const entry = (id: 'stats' | 'coins', emoji: string, title: string, sub: string) => (
    <button type="button" className="lt-open" data-testid={`open-owner-${id}`} onClick={() => setOpen(id)}>
      <span aria-hidden>{emoji}</span>
      <span className="lt-open-text"><b>{title}</b><small>{sub}</small></span>
      <span aria-hidden>›</span>
    </button>
  );
  return (
    <>
      {entry('stats', '📊', 'დღის სტატისტიკა', 'მოთამაშეები · თამაშები · საჩივრები')}
      {entry('coins', '🪙', 'ქოინების კონტროლი', 'საიდან ჩნდება · საეჭვო მიღებები')}
      {open === 'stats' && <StatsScreen onClose={() => setOpen(null)} />}
      {open === 'coins' && <CoinsScreen onClose={() => setOpen(null)} />}
    </>
  );
}
