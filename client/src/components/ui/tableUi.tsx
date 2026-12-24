import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useWatchOnly } from '@/store/ownerStore';
import { createPortal } from 'react-dom';
import { useSecondsLeft } from '@/hooks/useSecondsLeft';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { useStaffLevel, useNameColorStore, useOwnerShine } from '@/store/nameColorStore';
import { countAdmins } from '@/lib/countAdmins';
import { STAFF_GREEN, STAFF_GREEN_GLOW, SR_MOD_SHINE, OWNER_SHINE } from '@/constants/cosmetics';
import type { Nudge, TableNotice as Notice } from '@/store/tableExtras';
import { isBotId } from '@/store/tableExtras';
import type { SeatOffer } from '@/lib/tableSeat';
import { Icon, Modal, Button, IconButton, Toast, RoomRow, StatusPill } from '@/components/ui/kit';
import { WatchReg, DockSlot } from '@/components/ui/RoomDoor';
import { tableJustClosed } from '@/lib/tableClosed';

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
 * "🛡 2 ადმინი": admins (not owners) who are visible at the table. `ids` = the profile ids of everybody the table shows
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
 * The eye and how many are looking, for everybody at the table, in the header beside 😊 / 💬 (also a row of `ExitMenu`). With `ids` the admins-here pill still sits in the header (even when nobody is watching).
 */
export function WatchBadge({ count, onClick, ids }: { count: number; onClick: () => void; accent?: string; ids?: ReadonlyArray<string | null | undefined> }) {
  // The eye button (also a row of the room menu); admins pill before it.
  // It is also where the top bar keeps 😊 / 💬 (`DockSlot`), so every room's header has them at its right edge.
  return <>{ids && <AdminsHere ids={ids} />}<WatchReg count={count} onOpen={onClick} /><DockSlot /></>;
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
  const shine = useOwnerShine(userId);
  return (
    <span className={className} style={shine ? { ...style, ...OWNER_SHINE[shine] } : staff === 'sr' ? { ...style, ...SR_MOD_SHINE } : staff ? { ...style, color: STAFF_GREEN, textShadow: STAFF_GREEN_GLOW } : style}>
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
    <Modal open onClose={onClose} accent={accent} testId="watchers-sheet" title={`უყურებენ · ${watchers.length}`} lead={<EyeIcon size={22} color={accent} />}>
      <div className="space-y-2">
        {watchers.length === 0 && <p className="font-mono text-[13px] text-white/60 text-center py-3">ჯერ არავინ უყურებს</p>}
        {watchers.map(w => (
          <button key={w.userId} onClick={() => onPick(w)} className="w-full flex items-center gap-3 px-3 rounded-xl text-left active:scale-[0.98] transition-transform" style={{ minHeight: 52, background: 'rgba(255,255,255,0.05)' }}>
            <PlayerAvatar pid={w.userId} name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={32} />
            <TableName userId={w.userId} name={w.nickname} className="font-display font-bold text-[15px] text-white truncate flex-1" />
            {w.userId === myId && <span className="font-mono text-[12px] text-neon-cyan">შენ</span>}
          </button>
        ))}
      </div>
      <p className="font-mono text-[12px] text-white/50 mt-3 text-center">უყურებენ და უსმენენ — თქვენ მათ ვერ გაიგებთ</p>
    </Modal>
  );
}

/** What a watcher is, said to them at the top of the table. */
export function SpectatorBanner({ accent = '#4d9fff', waiting = false }: { accent?: string; waiting?: boolean }) {
  return (
    <div className="mx-3 mt-2 px-3 py-1.5 rounded-xl flex items-center gap-2 flex-shrink-0" style={{ background: `${accent}14`, border: `1px solid ${accent}4d` }}>
      <EyeIcon size={16} color={accent} />
      <p className="font-mono text-[12px] leading-snug text-white/80">{waiting ? 'ელოდები შემდეგ თამაშს — ახლა უყურებ, შემდეგ ხელზე მაგიდასთან დაგსვამთ' : 'უყურებ და უსმენ — შენი ხმა არავის ესმის'}</p>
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
  const watchOnly = useWatchOnly();   // the owner in a private room: never a seat
  if (offer.kind === 'none' || watchOnly) return null;
  const text = offer.kind === 'take' ? (offer.now ? 'თავისუფალი ადგილია' : 'უყურებ და უსმენ')
    : offer.kind === 'waiting' ? 'ადგილი დაგიჭირეს — შემდეგ თამაშში ჩაგსვამთ, ჯერ უყურებ'
    : 'უყურებ და უსმენ — ყველა ადგილი დაკავებულია';
  return (
    <div className="mx-3 mt-2 px-2.5 py-0.5 rounded-2xl flex-shrink-0" data-testid="seat-bar" style={{ background: `${accent}14`, border: `1px solid ${accent}4d` }}>
      <div className="flex items-center gap-2" style={{ minHeight: 44 }}>
        <span className="flex flex-shrink-0"><EyeIcon size={16} color={accent} /></span>
        <p className="font-mono text-white/80 flex-1 min-w-0" style={{ fontSize: 12, lineHeight: 1.35 }}>{text}</p>
        {offer.kind === 'take' && (
          // the label folds onto two lines on a narrow phone; the button stays beside the words
          <Button size="sm" accent={accent} loading={busy} onClick={onSeat} data-testid="seat-take" style={{ minHeight: 44, padding: '0 10px', whiteSpace: 'normal', lineHeight: 1.15, maxWidth: '54%' }}>{offer.now ? 'ადგილის დაკავება' : 'შემდეგ თამაშში ჩაჯდომა'}</Button>
        )}
      </div>
      {error && <p className="font-mono text-[12.5px] pb-1" style={{ color: '#ff8ca3' }} role="alert">{error}</p>}
    </div>
  );
}

type Seat = { userId?: string; nickname?: string; left?: boolean };
type SeatList = ReadonlyArray<Seat> | Readonly<Record<string, Seat>>;

/** "<name> შემოვიდა ოთახში", for a second: somebody new took a seat (a watcher pressing join included). */
export function useJoinToast(players: SeatList | undefined, myUserId: string | undefined, active: boolean): string | null {
  const [toast, setToast] = useState<string | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const list: Array<{ id: string; name: string }> = [];
  if (players) {
    for (const [k, p] of Object.entries(players as Record<string, Seat>)) {
      const id = p.userId ?? k;
      if (id && p.nickname && !p.left) list.push({ id, name: p.nickname });
    }
  }
  const key = list.map(p => p.id).join(',');
  useEffect(() => {
    if (!active || !players) { seen.current = null; return; }
    const before = seen.current;
    seen.current = new Set(list.map(p => p.id));
    if (!before) return;   // who was already there when the screen opened is not news
    const fresh = list.filter(p => !before.has(p.id) && p.id !== myUserId);
    if (fresh.length) setToast(fresh.length === 1 ? `${fresh[0]!.name} შემოვიდა ოთახში` : `${fresh.map(p => p.name).join(', ')} შემოვიდნენ ოთახში`);
  }, [key, active, myUserId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1200);
    return () => clearTimeout(t);
  }, [toast]);
  return toast;
}

/**
 * The small announcements over a table. "Wake up": the sound has already played (the store does that); this says
 * who it was from. A watcher: the players are told when somebody sits down to watch — what was already there
 * when this screen opened is not news.
 */
export function useTableToasts(opts: { nudgedBy: Nudge | null; players?: SeatList; watchers: Array<{ userId: string; nickname: string }> | undefined; myUserId: string | undefined; active: boolean }): { wakeToast: string | null; watchToast: string | null } {
  const { nudgedBy, players, watchers, myUserId, active } = opts;
  const joinToast = useJoinToast(players, myUserId, active);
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

  return { wakeToast, watchToast: joinToast ?? watchToast };
}

/** Laid over the table (which must be positioned): the watcher's arrival, and the wake-up. */
export function TableToasts({ wakeToast, watchToast, accent = '#4d9fff' }: { wakeToast: string | null; watchToast: string | null; accent?: string }) {
  const at = { top: 'calc(env(safe-area-inset-top, 0px) + 58px)' };
  return (
    <>
      {watchToast && <div className="absolute left-1/2 -translate-x-1/2 z-20 pointer-events-none" style={at}><Toast inline icon={/ოთახში$/.test(watchToast) ? 'users' : 'eye'} accent={accent}>{watchToast}</Toast></div>}
      {wakeToast && <div className="absolute left-1/2 -translate-x-1/2 z-40 pointer-events-none" style={at}><Toast inline tone="warn" icon="bell">{wakeToast}</Toast></div>}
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
  if (!notice || tableJustClosed()) return null;
  return createPortal(
    <div className="fixed left-1/2 -translate-x-1/2 z-[600]" onClick={clear} style={{ top: 'calc(env(safe-area-inset-top, 0px) + 14px)', width: 'max-content', maxWidth: '92vw' }}>
      <Toast inline tone="danger" icon="ban">{notice === 'kicked-staff' ? 'ადმინისტრატორმა გაგაგდო ოთახიდან' : 'ჰოსტმა გაგაგდო ოთახიდან'}</Toast>
    </div>,
    document.body,
  );
}

/** One row of the hub's list of tables that can be watched. `live` says it is being played, not waiting. */
export function TableWatchRow({ hostName, code, playerCount, maxPlayers, live, spectatorCount, accent, onWatch }: {
  hostName: string; code: string; playerCount: number; maxPlayers?: number; live: boolean; spectatorCount: number; accent: string; onWatch: () => void;
}) {
  return (
    <RoomRow accent={accent} title={hostName} code={code}
      meta={[<><Icon name="users" size={13} />{playerCount}{maxPlayers ? `/${maxPlayers}` : ''}</>, ...(spectatorCount > 0 ? [<><Icon name="eye" size={13} />{spectatorCount}</>] : [])]}
      status={live ? <StatusPill tone="live">მიმდინარეობს</StatusPill> : <StatusPill dot={false}>ლობი</StatusPill>}
      action={<Button size="sm" variant="tonal" accent={accent} onClick={onWatch}>ყურება</Button>} />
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
    <Button variant="tonal" size="sm" icon="bot" accent={accent} loading={busy} data-testid={testId} onClick={async () => { setBusy(true); try { await onAdd(); } finally { setBusy(false); } }}>ბოტის დამატება</Button>
  );
}

/** ✕ on a bot's row, for the host. */
export function BotRemove({ onRemove, testId = 'remove-bot' }: { onRemove: () => Promise<boolean>; testId?: string }) {
  return <IconButton icon="close" size="sm" variant="soft" label="ბოტის მოშორება" data-testid={testId} style={{ color: '#ff8ca3', borderColor: 'rgba(255,93,108,.45)' }} onClick={() => { void onRemove(); }} />;
}

/** "2 ბოტი ოთახშია" — shown in a lobby (and on the results) when a table has bots. */
export function BotLine({ players }: { players: Array<{ userId: string; bot?: boolean }> }) {
  const n = players.filter(p => p.bot || isBotId(p.userId)).length;
  if (!n) return null;
  return <p data-testid="bot-line" className="font-mono text-center flex items-center justify-center gap-1.5" style={{ fontSize: 12.5, color: 'rgba(255,255,255,0.65)' }}><Icon name="bot" size={14} />{n} ბოტი ოთახშია · ამ თამაშის შედეგი არ ითვლება</p>;
}
