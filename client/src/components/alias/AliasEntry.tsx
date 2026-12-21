/**
 * ალიასი — the way in. One flow, drawn inside the hub's launcher sheet:
 *   entry (play / watch) → room browser (filters, quick join, join by code) → room preview → join
 *                        → watch browser (live games) → watch
 *                        → create room (only the settings the engine takes)
 * Everything is the server's real data (alias:list pushed over the socket, alias:watch_list polled while it is open).
 * Joining and watching are the existing store actions; nothing here can give a watcher a player's powers.
 */
import { PrivateToggle } from '@/components/ui/TablePrivacy';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useAliasStore } from '@/store/aliasStore';
import {
  CREATE_OPTIONS, FILTERS, NO_ROOM_MESSAGE, filterRooms, geError, liveToWatch, mergeRooms, pickQuickJoin, roomState, sortRooms,
  type BrowseRoom, type RoomFilter,
} from './aliasRooms';
import {
  ACC, CARD, GRAD, CapacityBar, EmptyState, ErrorNote, IcBolt, IcChevron, IcClock, IcEye, IcGamepad, IcPlus, IcTarget, IcUsers, Meta, OnlineDot, RoomCard, ScreenHeader, Skeleton, StatusBadge, STATE_COLOR,
} from './AliasLobbyUi';

type View = 'entry' | 'browse' | 'preview' | 'watch' | 'create';

export function AliasEntry({ onDone, onRecord }: { onDone: () => void; onRecord: () => void }) {
  const name = useAuthStore(s => s.profile?.username ?? 'Player');
  const matchList = useAliasStore(s => s.matchList);
  const watchList = useAliasStore(s => s.watchList);
  const error = useAliasStore(s => s.error);
  const isLoading = useAliasStore(s => s.isLoading);
  const { fetchList, fetchWatchList, joinMatch, spectateMatch, createMatch, clearError } = useAliasStore.getState();

  const [view, setView] = useState<View>('entry');
  const [filter, setFilter] = useState<RoomFilter>('all');
  const [preview, setPreview] = useState<BrowseRoom | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [noRoom, setNoRoom] = useState(false);
  const [code, setCode] = useState('');

  const rooms = useMemo(() => sortRooms(mergeRooms(matchList, watchList)), [matchList, watchList]);
  const live = useMemo(() => liveToWatch(watchList), [watchList]);

  // The rooms are pushed (alias:list_update); the watch list (which also knows the full rooms and the audience) is asked for.
  const refresh = useCallback(async () => { await Promise.all([fetchList(), fetchWatchList()]); setLoaded(true); }, [fetchList, fetchWatchList]);
  useEffect(() => {
    if (view === 'entry' || view === 'create') return;
    clearError();
    void refresh();
    const iv = window.setInterval(() => { if (!document.hidden) void refresh(); }, 4000);
    return () => window.clearInterval(iv);
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (v: View) => { clearError(); setNote(null); setNoRoom(false); setView(v); };
  const say = geError(note ?? error);

  /** Sit down at a room (or on its waiting list). Stays open when it did not work, so the reason can be read. */
  const join = async (r: Pick<BrowseRoom, 'code'>) => {
    if (busy) return;
    setBusy(r.code); setNote(null); clearError();
    await joinMatch(r.code, name);
    setBusy(null);
    const err = useAliasStore.getState().error;
    if (err) { setNote(err); void refresh(); return; }
    onRecord(); onDone();
  };
  const watch = async (codeToWatch: string) => {
    if (busy) return;
    setBusy(codeToWatch); setNote(null); clearError();
    const ok = await spectateMatch(codeToWatch, name);
    setBusy(null);
    if (ok) { onRecord(); onDone(); } else { setNote(useAliasStore.getState().error ?? 'Cannot watch'); void refresh(); }
  };
  const quickJoin = async () => {
    setNote(null); setNoRoom(false);
    await refresh();
    const pick = pickQuickJoin(sortRooms(mergeRooms(useAliasStore.getState().matchList, useAliasStore.getState().watchList)));
    if (!pick) { setNoRoom(true); return; }
    await join(pick);
  };

  // ── entry ──
  if (view === 'entry') {
    return (
      <div className="space-y-3" data-testid="alias-entry">
        <EntryCard icon={<IcGamepad />} title="თამაშში შესვლა" text="შეუერთდი ოთახს და ითამაშე Alias სხვა მონაწილეებთან ერთად." action="ოთახების ნახვა" onClick={() => go('browse')} testId="alias-entry-play" primary />
        <EntryCard icon={<IcEye />} title="ყურება" text="უყურე სხვა მოთამაშეების თამაშს და ადევნე თვალი მიმდინარე მატჩებს." action="თამაშების ყურება" onClick={() => go('watch')} testId="alias-entry-watch" />
        <button onClick={() => { go('browse'); void quickJoin(); }} data-testid="alias-entry-quick" className="w-full h-11 rounded-2xl flex items-center justify-center gap-2 font-display font-bold text-[13.5px] text-white/85 active:scale-[0.98] transition-transform" style={{ ...CARD, borderRadius: 16 }}>
          <span style={{ color: ACC }}><IcBolt /></span>სწრაფი შესვლა
        </button>
      </div>
    );
  }

  // ── create ──
  if (view === 'create') return <CreateRoom onBack={() => go('browse')} busy={isLoading} error={say} onCreate={async o => { clearError(); await createMatch(name, o); const e = useAliasStore.getState().error; if (!e) { onRecord(); onDone(); } }} />;

  // ── preview ──
  if (view === 'preview' && preview) {
    const cur = rooms.find(r => r.id === preview.id) ?? preview;
    const st = roomState(cur);
    return (
      <div data-testid="alias-preview">
        <ScreenHeader title="ოთახის დეტალები" subtitle="გადაამოწმე და შეუერთდი." onBack={() => go('browse')} />
        <div className="p-4 space-y-3.5" style={CARD}>
          <div className="flex items-start gap-2">
            <div className="flex-1 min-w-0">
              <p className="font-mono text-[10.5px] text-white/35 uppercase tracking-widest">მფლობელი</p>
              <p className="font-display font-bold text-white text-[18px] truncate">{cur.hostName}</p>
            </div>
            <StatusBadge state={st} />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5"><span className="font-mono text-[11.5px] text-white/50 inline-flex items-center gap-1"><IcUsers />მოთამაშეები</span><b className="font-mono text-[13px] text-white">{cur.playerCount}/{cur.maxPlayers}</b></div>
            <CapacityBar now={cur.playerCount} max={cur.maxPlayers} color={STATE_COLOR[st]} />
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {cur.targetScore != null && <Meta icon={<IcTarget />}>მიზანი: {cur.targetScore} ქულა</Meta>}
            {cur.roundSeconds != null && <Meta icon={<IcClock />}>რაუნდი: {cur.roundSeconds}წმ</Meta>}
            {cur.spectatorCount > 0 && <Meta icon={<IcEye size={14} />}>უყურებს: {cur.spectatorCount}</Meta>}
          </div>
          <p className="font-mono text-[11px] text-white/35 tracking-[0.2em]">კოდი · {cur.code}</p>
          {st === 'playing' && <p className="font-mono text-[11.5px] leading-snug px-3 py-2 rounded-xl" style={{ color: '#9fe8b8', background: 'rgba(63,214,138,0.08)', border: '1px solid rgba(63,214,138,0.3)' }}>თამაში უკვე მიმდინარეობს — შემდეგ თამაშში ჩაგსვამთ, ჯერ უყურებ.</p>}
          {st === 'full' && <p className="font-mono text-[11.5px] leading-snug px-3 py-2 rounded-xl" style={{ color: '#ffb3bf', background: 'rgba(255,93,108,0.08)', border: '1px solid rgba(255,93,108,0.3)' }}>ოთახი შევსებულია. შეგიძლია უყურო.</p>}
        </div>
        {say && <div className="mt-3"><ErrorNote text={say} /></div>}
        <div className="mt-3 flex gap-2">
          {st !== 'full'
            ? <button onClick={() => void join(cur)} disabled={!!busy} data-testid="alias-preview-join" className="flex-1 h-12 rounded-2xl font-display font-bold text-[14.5px] text-white active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: GRAD }}>{busy ? '…' : 'შესვლა'}</button>
            : <button onClick={() => void watch(cur.code)} disabled={!!busy} className="flex-1 h-12 rounded-2xl font-display font-bold text-[14.5px] text-white disabled:opacity-60" style={{ background: GRAD }}>თამაშის ყურება</button>}
          <button onClick={() => go('browse')} className="px-5 h-12 rounded-2xl font-mono text-[13px] text-white/60" style={{ border: '1px solid rgba(255,255,255,0.18)' }}>უკან</button>
        </div>
      </div>
    );
  }

  // ── watch browser ──
  if (view === 'watch') {
    return (
      <div data-testid="alias-watch-browser">
        <ScreenHeader title="მიმდინარე თამაშები" subtitle="უყურე Alias-ის მიმდინარე თამაშებს." onBack={() => go('entry')} right={<OnlineDot />} />
        <div className="flex items-center gap-2 mb-3 px-3 py-2 rounded-xl font-mono text-[11.5px] text-white/55" style={{ background: `${ACC}10`, border: `1px solid ${ACC}30` }}>
          <IcEye size={15} />უყურებ და უსმენ — შენი ხმა არავის ესმის.
        </div>
        {say && <div className="mb-3"><ErrorNote text={say} onRetry={() => void refresh()} /></div>}
        {!loaded ? <Skeleton rows={2} /> : live.length === 0 ? (
          <EmptyState icon={<IcEye size={24} />} title="ამჟამად თამაშები არ მიმდინარეობს" text="როგორც კი თამაში დაიწყება, აქ გამოჩნდება მიმდინარე ოთახები." />
        ) : (
          <div className="space-y-2.5">
            {live.map(w => (
              <RoomCard key={w.id} room={{ ...w, full: false }} actionLabel={busy === w.code ? '…' : 'თამაშის ყურება'} disabledAction={!!busy} onAction={() => void watch(w.code)} />
            ))}
          </div>
        )}
        <CodeRow value={code} onChange={setCode} label="ყურება" busy={!!busy} onGo={() => { const c = code.trim().toUpperCase(); if (c) void watch(c); }} />
      </div>
    );
  }

  // ── room browser ──
  const shown = filterRooms(rooms, filter);
  const counts = (f: RoomFilter) => filterRooms(rooms, f).length;
  return (
    <div data-testid="alias-browser">
      <ScreenHeader title="ხელმისაწვდომი ოთახები" subtitle="აირჩიე ოთახი და შეუერთდი თამაშს." onBack={() => go('entry')} right={<OnlineDot />} />
      <div className="flex gap-2 mb-3">
        <button onClick={() => void quickJoin()} disabled={!!busy} data-testid="alias-quick-join" className="flex-1 h-11 rounded-2xl flex items-center justify-center gap-2 font-display font-bold text-[13.5px] text-white active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: GRAD }}>
          <IcBolt />სწრაფი შესვლა
        </button>
        <button onClick={() => go('create')} data-testid="alias-create-open" className="px-4 h-11 rounded-2xl flex items-center justify-center gap-1.5 font-display font-bold text-[13.5px] text-white active:scale-[0.98] transition-transform" style={{ border: `1px solid ${ACC}80`, background: `${ACC}14` }}>
          <IcPlus />შექმნა
        </button>
      </div>
      {noRoom && (
        <div className="mb-3 px-3.5 py-3 rounded-2xl" data-testid="alias-no-room" style={{ background: 'rgba(245,197,66,0.08)', border: '1px solid rgba(245,197,66,0.4)' }}>
          <p className="font-mono text-[12.5px]" style={{ color: '#f5d77a' }}>{NO_ROOM_MESSAGE}</p>
          <button onClick={() => go('create')} className="mt-2 px-4 h-9 rounded-full font-display font-bold text-[13px] text-white" style={{ background: GRAD }}>ახალი ოთახის შექმნა</button>
        </div>
      )}
      <div className="flex gap-1.5 mb-3 overflow-x-auto pb-1 -mx-1 px-1" style={{ scrollbarWidth: 'none' }} role="tablist" aria-label="ოთახების ფილტრი" data-testid="alias-filters">
        {FILTERS.map(f => {
          const on = filter === f.id;
          return (
            <button key={f.id} role="tab" aria-selected={on} onClick={() => setFilter(f.id)} data-testid={`alias-filter-${f.id}`}
              className="flex-shrink-0 px-3 h-8 rounded-full font-mono text-[12px] whitespace-nowrap transition-colors"
              style={{ color: on ? '#fff' : 'rgba(255,255,255,0.55)', background: on ? GRAD : 'rgba(255,255,255,0.05)', border: `1px solid ${on ? 'transparent' : 'rgba(255,255,255,0.12)'}` }}>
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
        <div className="space-y-2.5" key={filter} style={{ animation: 'aliasFade 180ms ease-out' }}>
          {shown.map(r => {
            const st = roomState(r);
            return (
              <RoomCard key={r.id} room={r} onOpen={() => { setPreview(r); go('preview'); }}
                actionLabel={busy === r.code ? '…' : st === 'full' ? 'შევსებულია' : 'შესვლა'} disabledAction={st === 'full' || !!busy}
                onAction={() => { setPreview(r); go('preview'); }}
                secondary={st === 'full' ? <button onClick={() => void watch(r.code)} className="px-3 h-10 rounded-xl font-mono text-[12.5px] text-white/80 flex items-center gap-1.5" style={{ border: '1px solid rgba(255,255,255,0.2)' }}><IcEye size={15} />ყურება</button> : undefined} />
            );
          })}
        </div>
      )}
      <CodeRow value={code} onChange={setCode} label="შესვლა" busy={!!busy} onGo={() => { const c = code.trim().toUpperCase(); if (c) void join({ code: c }); }} />
      <style>{'@keyframes aliasFade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}'}</style>
    </div>
  );
}

function EntryCard({ icon, title, text, action, onClick, testId, primary }: { icon: React.ReactNode; title: string; text: string; action: string; onClick: () => void; testId: string; primary?: boolean }) {
  return (
    <button onClick={onClick} data-testid={testId} className="w-full text-left p-4 rounded-[20px] active:scale-[0.985] transition-transform"
      style={primary ? { background: 'linear-gradient(135deg, rgba(77,159,255,0.2), rgba(124,58,237,0.2))', border: `1px solid ${ACC}66` } : { ...CARD, borderRadius: 20 }}>
      <div className="flex items-center gap-3">
        <span className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: primary ? GRAD : `${ACC}1a`, color: primary ? '#fff' : ACC }}>{icon}</span>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold text-white text-[16px] leading-tight">{title}</p>
          <p className="font-mono text-[11.5px] text-white/50 mt-1 leading-snug">{text}</p>
        </div>
      </div>
      <p className="mt-3 flex items-center justify-end gap-1 font-display font-bold text-[13px]" style={{ color: ACC }}>{action}<IcChevron size={15} /></p>
    </button>
  );
}

function CodeRow({ value, onChange, label, busy, onGo }: { value: string; onChange: (v: string) => void; label: string; busy: boolean; onGo: () => void }) {
  return (
    <div className="mt-4 pt-3" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }}>
      <p className="font-mono text-[10.5px] text-white/30 uppercase tracking-widest mb-2">შესვლა კოდით</p>
      <div className="flex gap-2">
        <input value={value} onChange={e => onChange(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') onGo(); }} placeholder="XXXXXX" maxLength={6} aria-label="შესვლა კოდით" data-testid="alias-code-input"
          className="flex-1 min-w-0 bg-transparent font-mono text-[16px] text-white placeholder-white/20 outline-none px-3 h-11 rounded-xl border border-white/15 focus:border-white/35 transition-colors tracking-widest" />
        <button onClick={onGo} disabled={!value.trim() || busy} className="px-5 h-11 rounded-xl font-mono text-[12.5px] uppercase tracking-wider active:scale-95 transition-transform disabled:opacity-40" style={{ background: `${ACC}22`, border: `1px solid ${ACC}66`, color: ACC }}>{label}</button>
      </div>
    </div>
  );
}

function CreateRoom({ onBack, onCreate, busy, error }: { onBack: () => void; busy: boolean; error: string | null; onCreate: (o: { maxPlayers: number; targetScore: number; roundSeconds: number }) => Promise<void> }) {
  const d = CREATE_OPTIONS.defaults;
  const [maxPlayers, setMax] = useState<number>(d.maxPlayers);
  const [targetScore, setTarget] = useState<number>(d.targetScore);
  const [roundSeconds, setRound] = useState<number>(d.roundSeconds);
  return (
    <div data-testid="alias-create">
      <ScreenHeader title="ახალი ოთახის შექმნა" subtitle="შენ იქნები ოთახის მფლობელი." onBack={onBack} />
      <div className="space-y-4 p-4" style={CARD}>
        <Group label="მოთამაშეების მაქსიმუმი" icon={<IcUsers />} values={CREATE_OPTIONS.maxPlayers} value={maxPlayers} onChange={setMax} testId="max" />
        <Group label="მიზნის ქულა" icon={<IcTarget />} values={CREATE_OPTIONS.targetScore} value={targetScore} onChange={setTarget} testId="target" />
        <Group label="რაუნდის დრო (წმ)" icon={<IcClock />} values={CREATE_OPTIONS.roundSeconds} value={roundSeconds} onChange={setRound} testId="round" />
        <PrivateToggle accent={ACC} />
      </div>
      {error && <div className="mt-3"><ErrorNote text={error} /></div>}
      <button onClick={() => void onCreate({ maxPlayers, targetScore, roundSeconds })} disabled={busy} data-testid="alias-create-submit" className="mt-3 w-full h-12 rounded-2xl font-display font-bold text-[14.5px] text-white active:scale-[0.98] transition-transform disabled:opacity-60" style={{ background: GRAD }}>
        {busy ? '…' : 'ოთახის შექმნა'}
      </button>
    </div>
  );
}

function Group({ label, icon, values, value, onChange, testId }: { label: string; icon: React.ReactNode; values: readonly number[]; value: number; onChange: (n: number) => void; testId: string }) {
  return (
    <div>
      <p className="font-mono text-[11.5px] text-white/55 mb-2 inline-flex items-center gap-1.5" style={{ color: 'rgba(255,255,255,0.6)' }}>{icon}{label}</p>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {values.map(v => (
          <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)} data-testid={`alias-opt-${testId}-${v}`} className="min-w-[44px] px-3 h-9 rounded-xl font-mono text-[13px] transition-colors"
            style={{ color: value === v ? '#fff' : 'rgba(255,255,255,0.6)', background: value === v ? GRAD : 'rgba(255,255,255,0.05)', border: `1px solid ${value === v ? 'transparent' : 'rgba(255,255,255,0.12)'}` }}>{v}</button>
        ))}
      </div>
    </div>
  );
}
