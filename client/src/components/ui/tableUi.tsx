import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { useStaffLevel, useNameColorStore } from '@/store/nameColorStore';
import { countAdmins } from '@/lib/countAdmins';
import { STAFF_GREEN, STAFF_GREEN_GLOW } from '@/constants/cosmetics';
import type { Nudge, TableNotice as Notice } from '@/store/tableExtras';
import { isBotId } from '@/store/tableExtras';
import type { SeatOffer } from '@/lib/tableSeat';

/**
 * The pieces of a table that are the same in every table game: the eye with how many are watching and the sheet
 * that says who, the line that tells a watcher what they are, the little announcements ("someone woke you up",
 * "someone sat down to watch"), and the notice that you were removed. ალიასი's, lifted out.
 *
 * Sized in pixels and kept to one line wherever it can be: the app's "large text" mode would otherwise stretch
 * a button across half the screen.
 */

export interface Watcher { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }

/**
 * A countdown that redraws only itself: `children` gets the whole seconds left until `endsAt`. A screen that kept
 * the clock as its own state would be redrawn from top to bottom every tick, and every button on it rebuilt.
 */
export function Countdown({ endsAt, children }: { endsAt: number | null | undefined; children: (secs: number) => ReactNode }) {
  return <>{children(useSecondsLeft(endsAt))}</>;
}

/**
 * "🛡 2 ადმინი": admins/owners who are visible at the table. `ids` = the profile ids of everybody the table shows
 * (seated players + the visible watchers); a watcher who chose to watch unseen is not in the table's list, so he is
 * not here either. One batched lookup shared with the green names; a plain number selector, so the table is only
 * redrawn when the count itself changes. Renders nothing for zero.
 */
export function AdminsHere({ ids }: { ids: ReadonlyArray<string | null | undefined> }) {
  const key = Array.from(new Set(ids.filter((x): x is string => !!x))).sort().join(',');
  useEffect(() => {
    const st = useNameColorStore.getState();
    for (const id of key ? key.split(',') : []) st.request(id);
  }, [key]);
  const n = useNameColorStore(s => countAdmins(key ? key.split(',') : [], id => s.staff[id]));
  if (n <= 0) return null;
  return (
    <span aria-label={`ადმინი ოთახშია: ${n}`} role="status"
      className="flex items-center gap-1 px-2.5 h-8 rounded-full flex-shrink-0 whitespace-nowrap"
      style={{ background: `${STAFF_GREEN}1f`, border: `1px solid ${STAFF_GREEN}66` }}>
      <span className="text-[12px] leading-none">🛡</span>
      <span className="font-mono text-[12px]" style={{ color: STAFF_GREEN }}>{n}<span className="max-[479px]:hidden"> ადმინი</span></span>
    </span>
  );
}

/**
 * The eye and how many are looking: shown to everybody at the table, the players above all. With `ids` the
 * admins-here pill sits right before it (and stays even when nobody is watching).
 */
export function WatchBadge({ count, onClick, accent = '#4d9fff', ids }: { count: number; onClick: () => void; accent?: string; ids?: ReadonlyArray<string | null | undefined> }) {
  const eye = count > 0 ? (
    <button onClick={onClick} aria-label={`მაყურებლები: ${count}`}
      className="flex items-center gap-1.5 px-2.5 h-8 rounded-full active:scale-95 transition-transform"
      style={{ background: `${accent}1f`, border: `1px solid ${accent}66` }}>
      <EyeIcon size={15} color={accent} />
      <span className="font-mono text-[12px] text-white">{count}</span>
    </button>
  ) : null;
  if (!ids) return eye;
  return <>{<AdminsHere ids={ids} />}{eye}</>;
}

/**
 * A player's name at a table. Admins and owners are painted green; everybody
 * else (guests and bots included — no userId, or one that is not a profile)
 * renders exactly as the surrounding text, so the className/colour of the call
 * site is untouched. Deliberately no paid name colours or badges here: tables
 * keep their own look. The element is a plain inline span, so a `truncate`
 * parent (or this element's own className) still ellipsises.
 */
export function TableName({ userId, name, className, style, children }: {
  userId?: string | null; name?: string | null; className?: string; style?: CSSProperties; children?: ReactNode;
}) {
  const staff = useStaffLevel(userId);
  return (
    <span className={className} style={staff ? { ...style, color: STAFF_GREEN, textShadow: STAFF_GREEN_GLOW } : style}>
      {children ?? name}
    </span>
  );
}

/** "A, B, C" — several names in one line, each painted by TableName. */
export function TableNameList({ people }: { people: Array<{ userId?: string | null; nickname: string }> }) {
  return <>{people.map((p, i) => <span key={p.userId ?? i}>{i ? ', ' : ''}<TableName userId={p.userId} name={p.nickname} /></span>)}</>;
}

/** Who is watching this table. Opened from the eye; tap a name for the menu. */
export function WatchersSheet({ watchers, myId, onPick, onClose, accent = '#4d9fff' }: {
  watchers: Watcher[]; myId: string; onPick: (w: Watcher) => void; onClose: () => void; accent?: string;
}) {
  return (
    <div className="absolute inset-0 z-20 flex items-center justify-center p-6" style={{ background: 'rgba(5,4,10,0.8)' }} onClick={onClose}>
      <div className="w-full max-w-xs rounded-2xl p-5" style={{ background: 'rgba(14,12,26,0.98)', border: `1px solid ${accent}59` }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 mb-3">
          <EyeIcon size={20} color={accent} />
          <p className="font-display font-bold text-white text-base flex-1">უყურებენ · {watchers.length}</p>
          <button onClick={onClose} aria-label="დახურვა" className="w-7 h-7 rounded-full flex items-center justify-center text-white/50 text-sm" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>✕</button>
        </div>
        <div className="space-y-1.5 max-h-64 overflow-y-auto">
          {watchers.map(w => (
            <button key={w.userId} onClick={() => onPick(w)} className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left active:scale-[0.98] transition-transform" style={{ background: 'rgba(255,255,255,0.04)' }}>
              <PlayerAvatar name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={28} />
              <TableName userId={w.userId} name={w.nickname} className="font-mono text-[13px] text-white/85 truncate flex-1" />
              {w.userId === myId && <span className="font-mono text-[11px] text-neon-cyan">შენ</span>}
            </button>
          ))}
        </div>
        <p className="font-mono text-[11px] text-white/35 mt-3 text-center">უყურებენ და უსმენენ — თქვენ მათ ვერ გაიგებთ</p>
      </div>
    </div>
  );
}

/** What a watcher is, said to them at the top of the table. */
export function SpectatorBanner({ accent = '#4d9fff', waiting = false }: { accent?: string; waiting?: boolean }) {
  return (
    <div className="mx-3 mt-2 px-3 py-2 rounded-xl flex items-center gap-2 flex-shrink-0" style={{ background: `${accent}14`, border: `1px solid ${accent}4d` }}>
      <EyeIcon size={16} color={accent} />
      <p className="font-mono text-[12px] text-white/70">{waiting ? 'ელოდები შემდეგ თამაშს — ახლა უყურებ, შემდეგ ხელზე მაგიდასთან დაგსვამთ' : 'უყურებ და უსმენ — შენი ხმა არავის ესმის'}</p>
    </div>
  );
}

/**
 * OPT-IN "ადგილის დაკავება" for a watcher (the banner above, with a button). Drawn from `seatOffer` (lib/tableSeat): the
 * button exists only when the table really has a seat to give. `onSeat` is the table's own join (the lobby seats them at
 * once; in a running game they wait for the next one — the server's waiting list). To enable it in another game: pass the
 * viewer's state to `seatOffer` and render this instead of `SpectatorBanner`.
 */
export function TakeSeatBar({ offer, accent = '#4d9fff', busy = false, error, onSeat }: { offer: SeatOffer; accent?: string; busy?: boolean; error?: string | null; onSeat: () => void }) {
  if (offer.kind === 'none') return null;
  const text = offer.kind === 'take'
    ? (offer.now ? 'უყურებ და უსმენ — თავისუფალი ადგილი არის' : 'თამაში მიმდინარეობს — შეგიძლია შემდეგ თამაშში ჩაჯდე')
    : offer.kind === 'waiting' ? 'ადგილი დაგიჭირეს — შემდეგ თამაშში ჩაგსვამთ, ჯერ უყურებ'
    : 'უყურებ და უსმენ — ყველა ადგილი დაკავებულია';
  return (
    <div className="mx-3 mt-2 px-3 py-2.5 rounded-2xl flex flex-wrap items-center gap-x-3 gap-y-2 flex-shrink-0" data-testid="seat-bar" style={{ background: `${accent}14`, border: `1px solid ${accent}4d` }}>
      <EyeIcon size={16} color={accent} />
      <p className="font-mono text-[12px] text-white/75 flex-1" style={{ minWidth: 150 }}>{text}</p>
      {offer.kind === 'take' && (
        <button onClick={onSeat} disabled={busy} data-testid="seat-take" className="px-4 h-9 rounded-full font-display font-bold text-[13px] text-white active:scale-95 transition-transform disabled:opacity-60"
          style={{ background: `linear-gradient(135deg, ${accent}, #7c3aed)`, boxShadow: `0 4px 14px ${accent}55` }}>
          {busy ? '…' : offer.now ? 'ადგილის დაკავება' : 'შემდეგ თამაშში ჩაჯდომა'}
        </button>
      )}
      {error && <p className="w-full font-mono text-[11.5px]" style={{ color: '#ff8ca3' }} role="alert">{error}</p>}
    </div>
  );
}

/**
 * The small announcements over a table. "Wake up": the sound has already played (the store does that); this says
 * who it was from. A watcher: the players are told when somebody sits down to watch — what was already there
 * when this screen opened is not news.
 */
export function useTableToasts(opts: { nudgedBy: Nudge | null; watchers: Array<{ userId: string; nickname: string }> | undefined; myUserId: string | undefined; active: boolean }): { wakeToast: string | null; watchToast: string | null } {
  const { nudgedBy, watchers, myUserId, active } = opts;
  const [wakeToast, setWakeToast] = useState<string | null>(null);
  const [watchToast, setWatchToast] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!nudgedBy) return;
    setWakeToast(`${nudgedBy.from} გაფხიზლებს ⏰`);
    const t = setTimeout(() => setWakeToast(null), 3200);
    return () => clearTimeout(t);
  }, [nudgedBy]);

  useEffect(() => {
    if (!active || !watchers) { seen.current = null; return; }
    if (seen.current === null) { seen.current = new Set(watchers.map(w => w.userId)); return; }
    const fresh = watchers.filter(w => !seen.current!.has(w.userId) && w.userId !== myUserId);
    seen.current = new Set(watchers.map(w => w.userId));
    if (fresh.length === 0) return;
    setWatchToast(fresh.length === 1 ? `${fresh[0]!.nickname} უყურებს` : `${fresh.length} ახალი მაყურებელი`);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setWatchToast(null), 3200);
  }, [watchers, myUserId, active]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  return { wakeToast, watchToast };
}

/** Laid over the table (which must be positioned): the watcher's arrival, and the wake-up. */
export function TableToasts({ wakeToast, watchToast, accent = '#4d9fff' }: { wakeToast: string | null; watchToast: string | null; accent?: string }) {
  return (
    <>
      {watchToast && (
        <div className="absolute left-1/2 -translate-x-1/2 z-20 px-3.5 py-2 rounded-full flex items-center gap-2 pointer-events-none whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', background: 'rgba(14,12,26,0.96)', border: `1px solid ${accent}80`, boxShadow: '0 6px 24px rgba(0,0,0,0.5)' }}>
          <EyeIcon size={14} color={accent} />
          <span className="font-mono text-[12px] text-white">{watchToast}</span>
        </div>
      )}
      {wakeToast && (
        <div className="absolute left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-full flex items-center gap-2 pointer-events-none whitespace-nowrap"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 58px)', background: 'rgba(14,12,26,0.97)', border: '1px solid rgba(245,197,66,0.6)', boxShadow: '0 6px 26px rgba(0,0,0,0.55)' }}>
          <span className="font-display font-bold text-[13px]" style={{ color: '#f5c542' }}>{wakeToast}</span>
        </div>
      )}
    </>
  );
}

/**
 * Said once, over whatever the app is showing, when the host or staff took us off a table — the table's own
 * screen is gone by then, so it cannot say it. Mounted for the whole app (see TableNotices).
 */
export function TableNotice({ notice, clear }: { notice: Notice | null; clear: () => void }) {
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(clear, 5000);
    return () => clearTimeout(t);
  }, [notice, clear]);
  if (!notice) return null;
  return createPortal(
    <div className="fixed left-1/2 -translate-x-1/2 z-[600] px-4 py-3 rounded-2xl flex items-center gap-2.5" onClick={clear} role="alert"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 14px)', width: 'max-content', maxWidth: '92vw', background: 'rgba(14,12,26,0.98)', border: '1px solid rgba(255,93,108,0.5)', boxShadow: '0 8px 30px rgba(0,0,0,0.55)' }}>
      <span className="text-lg">🚫</span>
      <span className="font-mono text-[13px] text-white">
        {notice === 'kicked-staff' ? 'ადმინისტრატორმა გაგაგდო ოთახიდან' : 'ჰოსტმა გაგაგდო ოთახიდან'}
      </span>
    </div>,
    document.body,
  );
}

/** One row of the hub's list of tables that can be watched. `live` says it is being played, not waiting. */
export function TableWatchRow({ hostName, code, playerCount, maxPlayers, live, spectatorCount, accent, onWatch }: {
  hostName: string; code: string; playerCount: number; maxPlayers?: number; live: boolean; spectatorCount: number; accent: string; onWatch: () => void;
}) {
  return (
    <div className="flex items-center gap-3 px-2 py-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}>
      <div className="flex-1 min-w-0">
        <p className="font-mono text-xs text-white truncate">{hostName}</p>
        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
          <span className="font-mono text-[12px] text-white/25 tracking-widest">{code}</span>
          <span className="font-mono text-[12px] text-white/20">{playerCount}{maxPlayers ? `/${maxPlayers}` : ''}</span>
          <span className="font-mono text-[11px]" style={{ color: live ? '#7fe0a0' : 'rgba(255,255,255,0.35)' }}>{live ? '● მიმდინარეობს' : 'ლობი'}</span>
          {spectatorCount > 0 && (
            <span className="inline-flex items-center gap-1 font-mono text-[11px] text-white/40"><EyeIcon size={11} color="rgba(255,255,255,0.4)" />{spectatorCount}</span>
          )}
        </div>
      </div>
      <button onClick={onWatch}
        className="px-2.5 py-1 rounded-lg font-mono text-[12px] uppercase tracking-wider transition-all active:scale-95"
        style={{ background: `${accent}1a`, border: `1px solid ${accent}40`, color: accent }}>
        ყურება
      </button>
    </div>
  );
}

/**
 * 🤖 In a lobby: the host seats a bot (while there is room); under the seats it says how many bots are at the table.
 * `removeBot` goes on a bot's own row (see BotRemove).
 */
export function AddBotButton({ onAdd, full, accent = '#4d9fff', testId = 'add-bot' }: { onAdd: () => Promise<boolean>; full?: boolean; accent?: string; testId?: string }) {
  const [busy, setBusy] = useState(false);
  if (full) return null;
  return (
    <button type="button" data-testid={testId} disabled={busy} onClick={async () => { setBusy(true); try { await onAdd(); } finally { setBusy(false); } }}
      className="font-display font-bold active:scale-95 transition-transform disabled:opacity-50"
      style={{ minHeight: 36, padding: '0 12px', borderRadius: 12, fontSize: 12.5, color: accent, background: `${accent}1f`, border: `1px solid ${accent}80` }}>
      🤖 ბოტის დამატება
    </button>
  );
}

/** ✕ on a bot's row, for the host. */
export function BotRemove({ onRemove, testId = 'remove-bot' }: { onRemove: () => Promise<boolean>; testId?: string }) {
  return (
    <button type="button" data-testid={testId} aria-label="ბოტის მოშორება" onClick={() => { void onRemove(); }}
      style={{ width: 36, height: 36, borderRadius: 18, fontSize: 14, color: '#ff5d6c', background: 'rgba(255,93,108,.1)', border: '1px solid rgba(255,93,108,.4)' }}>✕</button>
  );
}

/** "🤖 2 ბოტი ოთახშია" — shown in a lobby (and on the results) when a table has bots. */
export function BotLine({ players }: { players: Array<{ userId: string; bot?: boolean }> }) {
  const n = players.filter(p => p.bot || isBotId(p.userId)).length;
  if (!n) return null;
  return <p data-testid="bot-line" className="font-mono text-center" style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>🤖 {n} ბოტი ოთახშია · ამ თამაშის შედეგი არ ითვლება</p>;
}
