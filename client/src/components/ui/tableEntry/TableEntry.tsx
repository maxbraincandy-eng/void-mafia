/**
 * TableEntry — the one way into a table game, drawn inside the hub's launcher sheet:
 *   entry (play / watch) → room browser (filters, create, join by code) → room preview → join
 *                                → watch browser (live games) → watch
 *                                → create room (only the settings the game's engine takes + the private switch)
 * Everything shown is the server's real data (`<prefix>:list` pushed over the socket, `<prefix>:watch_list` polled while
 * it is open). Joining and watching are the store's actions; nothing here can give a watcher a player's powers.
 * A game adopts it with an adapter object (see docs/table-entry.md).
 */
import { OwnerPrivateRooms } from '@/components/owner/OwnerPrivateRooms';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PrivateToggle } from '@/components/ui/TablePrivacy';
import { NumberStepper, SegmentedControl, Toggle } from '@/components/ui/kit';
import { useAuthStore } from '@/store/authStore';
import type { AnyAdapter, EntryTexts } from './adapter';
import {
  buildCreateOptions, defaultsOf, filterRooms, filtersFor, geError, mergeRooms, roomState, roomsToWatch, sortRooms, watchableRooms,
  type BrowseRoom, type CreateField, type CreateValues, type RoomChip, type RoomFilter,
} from './entryLogic';
import {
  CapacityBar, Chips, ChipGlyph, EmptyState, ErrorNote, EntryThemeProvider, IcChevron, IcEye, IcGamepad, IcPlus, IcUsers, Meta, OnlineDot, RoomCard, ScreenHeader, Skeleton, StatusBadge, PrivateBadge, useEntryTheme,
} from './ui';

type View = 'entry' | 'browse' | 'preview' | 'watch' | 'create';

const defaultTexts = (name: string): EntryTexts => ({
  playTitle: 'თამაშში შესვლა', playText: `შეუერთდი ოთახს და ითამაშე ${name} სხვა მონაწილეებთან ერთად.`, playAction: 'ოთახების ნახვა',
  watchTitle: 'ყურება', watchText: 'უყურე სხვა მოთამაშეების თამაშს და ადევნე თვალი მიმდინარე მატჩებს.', watchAction: 'თამაშების ყურება',
  browseTitle: 'ხელმისაწვდომი ოთახები', browseSub: 'აირჩიე ოთახი და შეუერთდი თამაშს.',
  createTitle: 'ახალი ოთახის შექმნა',
});

/** What a game's own shell (a full-screen frame with its own header and back button) needs to host the entry without a second header. */
export interface EntryNav {
  /** One step back inside the entry (watch/browse/create/preview -> the step before). False at the root: the shell then leaves the game overlay. */
  back: () => boolean;
}
export interface EntryHost {
  /** The entry draws no header of its own (title + back); the shell shows `onStep` and calls `nav.current.back()` from its back button. */
  bare: true;
  nav: MutableRefObject<EntryNav | null>;
  /** The title/subtitle of the step now on screen; null at the root step. */
  onStep: (s: { title: string; sub?: string } | null) => void;
}

export function TableEntry({ adapter, onDone, onRecord, host }: { adapter: AnyAdapter; onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  const accent2 = adapter.accent2 ?? '#7c3aed';
  return (
    <EntryThemeProvider value={{ prefix: adapter.prefix, accent: adapter.accent, accent2 }}>
      <EntryBody adapter={adapter} onDone={onDone} onRecord={onRecord} host={host} />
    </EntryThemeProvider>
  );
}

/** The state a shell keeps to host an entry: its header text follows the step, its back button goes one step back first. */
export function useEntryHost(root: { title: string; sub?: string }, onExit: () => void): { host: EntryHost; title: string; sub?: string; onBack: () => void } {
  const nav = useRef<EntryNav | null>(null);
  const [step, setStep] = useState<{ title: string; sub?: string } | null>(null);
  const host = useMemo<EntryHost>(() => ({ bare: true, nav, onStep: setStep }), []);
  return { host, title: step?.title ?? root.title, sub: step ? step.sub : root.sub, onBack: () => { if (!nav.current?.back()) onExit(); } };
}

function EntryBody({ adapter, onDone, onRecord, host }: { adapter: AnyAdapter; onDone: () => void; onRecord: () => void; host?: EntryHost }) {
  const { prefix, accent, grad, card } = useEntryTheme();
  const T = { ...defaultTexts(adapter.name), ...adapter.texts };
  const canWatch = adapter.canWatch !== false;
  const name = useAuthStore(s => s.profile?.username ?? 'Player');
  const { matchList, watchList, error, isLoading } = adapter.store(useShallow(s => ({ matchList: s.matchList, watchList: s.watchList, error: s.error, isLoading: s.isLoading })));
  const st = () => adapter.store.getState();
  const rules = adapter.status;
  const merge = useCallback((l: any[], w: any[]) => sortRooms(mergeRooms(l, w, { accept: adapter.accept }), rules) as Array<BrowseRoom<any>>, [adapter, rules]);

  const [view, setView] = useState<View>('entry');
  const [filter, setFilter] = useState<RoomFilter>('all');
  const [preview, setPreview] = useState<BrowseRoom<any> | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [code, setCode] = useState('');

  const rooms = useMemo(() => merge(matchList, watchList), [merge, matchList, watchList]);
  const live = useMemo(() => roomsToWatch(watchableRooms(matchList, watchList), { accept: adapter.accept, ...rules }), [matchList, watchList, adapter, rules]);
  const chipsOf = (r: BrowseRoom<any>): RoomChip[] => adapter.roomChips(r);

  // The rooms are pushed (`<prefix>:list_update`); the watch list (which also knows the full rooms and the audience) is asked for.
  const refresh = useCallback(async () => { await Promise.all([st().fetchList(), canWatch ? st().fetchWatchList() : Promise.resolve()]); setLoaded(true); }, [adapter, canWatch]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (view === 'entry' || view === 'create') return;
    st().clearError();
    void refresh();
    const iv = window.setInterval(() => { if (!document.hidden) void refresh(); }, 4000);
    return () => window.clearInterval(iv);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (v: View) => { st().clearError(); setNote(null); setView(v); };
  const say = geError(note ?? error);

  // Inside a game's own shell the shell owns the header and the back button: this reports the step, answers `back()`, and draws no header.
  const parent: Record<View, View | null> = { entry: null, browse: 'entry', watch: 'entry', preview: 'browse', create: 'browse' };
  useEffect(() => {
    if (!host) return;
    host.nav.current = { back: () => { const p = parent[view]; if (!p) return false; go(p); return true; } };
    return () => { host.nav.current = null; };
  }); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!host) return;
    const t: Record<View, { title: string; sub?: string } | null> = {
      entry: null, browse: { title: T.browseTitle, sub: T.browseSub }, watch: { title: 'მიმდინარე თამაშები', sub: `უყურე ${adapter.name}-ის ღია ოთახებს და თამაშებს.` },
      preview: { title: 'ოთახის დეტალები', sub: 'გადაამოწმე და შეუერთდი.' }, create: { title: T.createTitle, sub: 'შენ იქნები ოთახის მფლობელი.' },
    };
    host.onStep(t[view]);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const head = (title: string, subtitle: string, onBack: () => void, right?: React.ReactNode) =>
    host ? null : <ScreenHeader title={title} subtitle={subtitle} onBack={onBack} right={right} />;

  /** Sit down at a room (or on its waiting list). Stays open when it did not work, so the reason can be read. */
  const join = async (r: { code: string }) => {
    if (busy) return;
    setBusy(r.code); setNote(null); st().clearError();
    await st().joinMatch(r.code, name);
    setBusy(null);
    const err = st().error;
    if (err) { setNote(err); void refresh(); return; }
    onRecord(); onDone();
  };
  const watch = async (c: string) => {
    if (busy) return;
    setBusy(c); setNote(null); st().clearError();
    const ok = await st().spectateMatch(c, name);
    setBusy(null);
    if (ok) { onRecord(); onDone(); } else { setNote(st().error ?? 'Cannot watch'); void refresh(); }
  };
  // ── entry ──
  if (view === 'entry') {
    return (
      <div className="space-y-3" data-testid={`${prefix}-entry`}>
        <EntryCard icon={<IcGamepad />} title={T.playTitle} text={T.playText} action={T.playAction} onClick={() => go('browse')} testId={`${prefix}-entry-play`} primary />
        {canWatch && <EntryCard icon={<IcEye />} title={T.watchTitle} text={T.watchText} action={T.watchAction} onClick={() => go('watch')} testId={`${prefix}-entry-watch`} />}
      </div>
    );
  }

  // ── create ──
  if (view === 'create') {
    return <CreateRoom adapter={adapter} title={T.createTitle} bare={!!host} onBack={() => go('browse')} busy={isLoading} error={say}
      onCreate={async o => { st().clearError(); await st().createMatch(name, o); if (!st().error) { onRecord(); onDone(); } }} />;
  }

  // ── preview ──
  if (view === 'preview' && preview) {
    const cur = rooms.find(r => r.id === preview.id) ?? preview;
    const s = roomState(cur, rules);
    return (
      <div data-testid={`${prefix}-preview`}>
        {head('ოთახის დეტალები', 'გადაამოწმე და შეუერთდი.', () => go('browse'))}
        <div className="p-4 space-y-3.5" style={card}>
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="font-mono text-[12px] text-white/65 uppercase tracking-widest">მფლობელი</p>
              <p className="font-display font-bold text-white text-[18px] truncate">{cur.hostName}</p>
            </div>
            <div className="flex flex-col items-end gap-1">{cur.isPrivate && <PrivateBadge />}<StatusBadge state={s} /></div>
          </div>
          <PreviewCapacity now={cur.playerCount} max={cur.maxPlayers} state={s} />
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            <Chips chips={chipsOf(cur)} detail />
            {cur.spectatorCount > 0 && <Meta icon={<IcEye size={14} />}>უყურებს: {cur.spectatorCount}</Meta>}
          </div>
          <p className="font-mono text-[12px] text-white/60 tracking-[0.2em]">კოდი · {cur.code}</p>
          {s === 'playing' && <p className="font-mono text-[12px] leading-snug px-3 py-2 rounded-xl" style={{ color: '#9fe8b8', background: 'rgba(63,214,138,0.08)', border: '1px solid rgba(63,214,138,0.3)' }}>თამაში უკვე მიმდინარეობს — შემდეგ თამაშში ჩაგსვამთ, ჯერ უყურებ.</p>}
          {s === 'full' && <p className="font-mono text-[12px] leading-snug px-3 py-2 rounded-xl" style={{ color: '#ffb3bf', background: 'rgba(255,93,108,0.08)', border: '1px solid rgba(255,93,108,0.3)' }}>ოთახი შევსებულია.{canWatch ? ' შეგიძლია უყურო.' : ''}</p>}
        </div>
        {say && <div className="mt-3"><ErrorNote text={say} /></div>}
        <div className="mt-3 flex gap-2">
          {s !== 'full'
            ? <button onClick={() => void join(cur)} disabled={!!busy} data-testid={`${prefix}-preview-join`} className="flex-1 h-12 rounded-2xl font-display font-bold text-[14.5px] text-white active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: grad }}>{busy ? '…' : 'შესვლა'}</button>
            : canWatch ? <button onClick={() => void watch(cur.code)} disabled={!!busy} data-testid={`${prefix}-preview-watch`} className="flex-1 h-12 rounded-2xl font-display font-bold text-[14.5px] text-white disabled:opacity-60" style={{ background: grad }}>თამაშის ყურება</button> : <span className="flex-1" />}
          <button onClick={() => go('browse')} className="px-5 h-12 rounded-2xl font-mono text-[13px] text-white/60" style={{ border: '1px solid rgba(255,255,255,0.18)' }}>უკან</button>
        </div>
      </div>
    );
  }

  // ── watch browser ──
  if (view === 'watch') {
    return (
      <div data-testid={`${prefix}-watch-browser`}>
        {head('მიმდინარე თამაშები', `უყურე ${adapter.name}-ის ღია ოთახებს და თამაშებს.`, () => go('entry'), <OnlineDot />)}
        <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-xl font-mono text-[12px] text-white/70" style={{ background: `${accent}10`, border: `1px solid ${accent}30` }}>
          <IcEye size={15} />უყურებ და უსმენ — შენი ხმა არავის ესმის.
        </div>
        <div className="mb-3 empty:hidden"><OwnerPrivateRooms game={prefix} onEntered={() => { onRecord(); onDone(); }} /></div>
        {say && <div className="mb-3"><ErrorNote text={say} onRetry={() => void refresh()} /></div>}
        {!loaded ? <Skeleton rows={2} /> : live.length === 0 ? (
          <EmptyState icon={<IcEye size={24} />} title="ამჟამად ღია ოთახები არ არის" text="როგორც კი ვინმე ოთახს შექმნის ან თამაშს დაიწყებს, აქ გამოჩნდება." />
        ) : (
          <div className="space-y-2.5">
            {live.map(w => (
              <RoomCard key={w.id} room={{ ...w, full: false }} chips={chipsOf({ ...w, full: false } as any)} rules={rules} actionLabel={busy === w.code ? '…' : 'ყურება'} disabledAction={!!busy} onAction={() => void watch(w.code)} />
            ))}
          </div>
        )}
        <CodeRow value={code} onChange={setCode} label="ყურება" busy={!!busy} onGo={() => { const c = code.trim().toUpperCase(); if (c) void watch(c); }} max={adapter.codeLength} />
      </div>
    );
  }

  // ── room browser ──
  const shown = filterRooms(rooms, filter, rules);
  const counts = (f: RoomFilter) => filterRooms(rooms, f, rules).length;
  return (
    <div data-testid={`${prefix}-browser`}>
      {head(T.browseTitle, T.browseSub, () => go('entry'), <OnlineDot />)}
      <button onClick={() => go('create')} data-testid={`${prefix}-create-open`} className="w-full mb-3 h-11 rounded-2xl flex items-center justify-center gap-1.5 font-display font-bold text-[13.5px] text-white active:scale-[0.98] transition-transform" style={{ background: grad }}>
        <IcPlus />შექმნა
      </button>
      <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: 'none' }} role="tablist" aria-label="ოთახების ფილტრი" data-testid={`${prefix}-filters`}>
        {filtersFor(adapter.filters).map(f => {
          const on = filter === f.id;
          return (
            <button key={f.id} role="tab" aria-selected={on} onClick={() => setFilter(f.id)} data-testid={`${prefix}-filter-${f.id}`}
              className="flex-shrink-0 px-3 h-9 vmk-hit rounded-full font-mono text-[12px] whitespace-nowrap transition-colors"
              style={{ color: on ? '#fff' : 'rgba(255,255,255,0.55)', background: on ? grad : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? 'transparent' : 'rgba(255,255,255,0.12)'}` }}>
              {f.label}{loaded ? ` · ${counts(f.id)}` : ''}
            </button>
          );
        })}
      </div>
      {say && <div className="mb-3"><ErrorNote text={say} onRetry={() => void refresh()} /></div>}
      {!loaded ? <Skeleton /> : shown.length === 0 ? (
        rooms.length === 0
          ? <EmptyState title="ოთახები ჯერ არ არის" text="შექმენი ახალი ოთახი ან მოგვიანებით სცადე ხელახლა." action="ახალი ოთახის შექმნა" onAction={() => go('create')} />
          : <EmptyState title="ამ ფილტრით ოთახი არ არის" text="სცადე სხვა ფილტრი ან ნახე ყველა ოთახი." action="ყველა ოთახი" onAction={() => setFilter('all')} />
      ) : (
        <div className="space-y-2.5" key={filter} style={{ animation: 'teFade 180ms ease-out' }}>
          {shown.map(r => {
            const s = roomState(r, rules);
            return (
              <RoomCard key={r.id} room={r} chips={chipsOf(r)} rules={rules} onOpen={() => { setPreview(r); go('preview'); }}
                actionLabel={busy === r.code ? '…' : s === 'full' ? 'შევსებულია' : 'შესვლა'} disabledAction={s === 'full' || !!busy}
                onAction={() => { setPreview(r); go('preview'); }}
                secondary={s === 'full' && canWatch ? <button onClick={() => void watch(r.code)} className="px-3 h-11 rounded-xl font-mono text-[12.5px] text-white/80 flex items-center gap-1.5" style={{ border: '1px solid rgba(255,255,255,0.2)' }}><IcEye size={15} />ყურება</button> : undefined} />
            );
          })}
        </div>
      )}
      <CodeRow value={code} onChange={setCode} label="შესვლა" busy={!!busy} onGo={() => { const c = code.trim().toUpperCase(); if (c) void join({ code: c }); }} max={adapter.codeLength} />
      <style>{'@keyframes teFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}'}</style>
    </div>
  );
}

function PreviewCapacity({ now, max, state }: { now: number; max: number; state: 'waiting' | 'playing' | 'full' }) {
  const { stateColor } = useEntryTheme();
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5"><span className="font-mono text-[12px] text-white/70 inline-flex items-center gap-1"><IcUsers />მოთამაშეები</span><b className="font-mono text-[13px] text-white">{now}/{max}</b></div>
      <CapacityBar now={now} max={max} color={stateColor[state]} />
    </div>
  );
}

function EntryCard({ icon, title, text, action, onClick, testId, primary }: { icon: React.ReactNode; title: string; text: string; action: string; onClick: () => void; testId: string; primary?: boolean }) {
  const { accent, accent2, grad, card } = useEntryTheme();
  return (
    <button onClick={onClick} data-testid={testId} className="w-full text-left p-4 rounded-[20px] active:scale-[0.985] transition-transform"
      style={primary ? { background: `linear-gradient(135deg, ${accent}33, ${accent2}33)`, border: `1px solid ${accent}66` } : { ...card, borderRadius: 20 }}>
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: primary ? grad : `${accent}1a`, color: primary ? '#fff' : accent }}>{icon}</span>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold text-white text-[16px] leading-tight">{title}</p>
          <p className="font-mono text-[12px] text-white/70 mt-1 leading-snug">{text}</p>
        </div>
      </div>
      <p className="mt-3 flex items-center justify-end gap-1 font-display font-bold text-[13px]" style={{ color: accent }}>{action}<IcChevron size={15} /></p>
    </button>
  );
}

function CodeRow({ value, onChange, label, busy, onGo, max = 6 }: { value: string; onChange: (v: string) => void; label: string; busy: boolean; onGo: () => void; max?: number }) {
  const { prefix, accent } = useEntryTheme();
  return (
    <div className="mt-4 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
      <p className="font-mono text-[12px] text-white/65 uppercase tracking-widest mb-2">შესვლა კოდით</p>
      <div className="flex gap-2">
        <input value={value} onChange={e => onChange(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') onGo(); }} placeholder="XXXXXX" maxLength={max} aria-label="შესვლა კოდით" data-testid={`${prefix}-code-input`}
          className="flex-1 min-w-0 bg-transparent font-mono text-[16px] text-white placeholder-white/20 outline-none px-3 h-11 rounded-xl border border-white/15 focus:border-white/35 transition-colors tracking-widest" />
        <button onClick={onGo} disabled={!value.trim() || busy} className="px-5 h-11 rounded-xl font-mono text-[12.5px] uppercase tracking-wider active:scale-95 transition-transform disabled:opacity-40" style={{ background: `${accent}22`, border: `1px solid ${accent}66`, color: accent }}>{label}</button>
      </div>
    </div>
  );
}

function CreateRoom({ adapter, title, bare, onBack, onCreate, busy, error }: { adapter: AnyAdapter; title: string; bare: boolean; onBack: () => void; busy: boolean; error: string | null; onCreate: (o: CreateValues) => Promise<void> }) {
  const { prefix, accent, grad, card } = useEntryTheme();
  const fields = adapter.createFields as readonly CreateField[];
  const [values, setValues] = useState<CreateValues>(() => defaultsOf(fields));
  const set = (k: string, v: number | string | boolean) => setValues(p => ({ ...p, [k]: v }));
  return (
    <div data-testid={`${prefix}-create`}>
      {!bare && <ScreenHeader title={title} subtitle="შენ იქნები ოთახის მფლობელი." onBack={onBack} />}
      <div className="space-y-4 p-4" style={card}>
        {fields.map(f => <FieldRow key={f.key} f={f} value={values[f.key]} onChange={v => set(f.key, v)} />)}
        <PrivateToggle accent={accent} />
      </div>
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      <button onClick={() => void onCreate(buildCreateOptions(fields, values))} disabled={busy} data-testid={`${prefix}-create-submit`} className="mt-3 w-full h-12 rounded-2xl font-display font-bold text-[14.5px] text-white active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: grad }}>
        {busy ? '…' : 'ოთახის შექმნა'}
      </button>
    </div>
  );
}

function FieldRow({ f, value, onChange }: { f: CreateField; value: unknown; onChange: (v: any) => void }) {
  const { prefix, accent, grad } = useEntryTheme();
  if (f.kind === 'toggle') return <Toggle checked={value === true} onChange={onChange} label={f.label} hint={f.hint} accent={accent} testId={`${prefix}-opt-${f.key}`} />;
  const label = (
    <p className="font-mono text-[12px] mb-2 inline-flex items-center gap-1.5" style={{ color: 'rgba(255,255,255,0.6)' }}><ChipGlyph name={f.icon} />{f.label}</p>
  );
  if (f.kind === 'choice') {
    const tk = f.testKey ?? f.key;
    return (
      <div>
        {label}
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={f.label}>
          {f.values.map(v => (
            <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} data-testid={`${prefix}-opt-${tk}-${v}`} className="min-w-[44px] px-3 h-11 rounded-xl font-mono text-[13px] transition-colors"
              style={{ color: value === v ? '#fff' : 'rgba(255,255,255,0.6)', background: value === v ? grad : 'rgba(255,255,255,0.05)', border: `1px solid ${value === v ? 'transparent' : 'rgba(255,255,255,0.12)'}` }}>{v}</button>
          ))}
        </div>
      </div>
    );
  }
  if (f.kind === 'segmented') return <div>{label}<SegmentedControl options={f.options.map(o => ({ value: o.value, label: o.label }))} value={value as string | number} onChange={onChange} accent={accent} label={f.label} /></div>;
  return <div>{label}<NumberStepper value={value as number} onChange={onChange} min={f.min} max={f.max} step={f.step} accent={accent} label={f.label} format={f.unit ? v => `${v} ${f.unit}` : undefined} /></div>;
}
