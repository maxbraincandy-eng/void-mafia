import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Button, CodeInput, EmptyState, Icon, RoomRow, StatusPill, Toggle, type IconName } from '@/components/ui/kit';
import { PrivateToggle } from '@/components/ui/TablePrivacy';
import { C, Label, Shell } from './derbyUi';

/**
 * Small pieces the arcade / draw games share on their "rooms" pages, lobbies and boards, built from the UI kit
 * (docs/ui-polish.md) and tinted by one accent colour: the code box, a room row, the play/watch cards, a row of
 * option buttons, a switch row and a tab strip. Everything is at least 44px to the finger and 12px in print.
 */

/** Room code + "join" button on one line (16px text, 48px high). */
export function CodeJoin({ value, onChange, onGo, label, busy, testId, accent }: {
  value: string; onChange: (v: string) => void; onGo: (code: string) => void; label: string; busy?: boolean; testId: string; accent: string;
}) {
  return (
    <div className="flex items-start" style={{ gap: 8 }}>
      <div className="flex-1 min-w-0"><CodeInput value={value} onChange={onChange} onSubmit={() => onGo(value)} accent={accent} data-testid={testId} aria-label="შესვლა კოდით" /></div>
      <Button variant="tonal" accent={accent} size="lg" disabled={!value.trim() || busy} onClick={() => onGo(value)} data-testid={`${testId}-go`} style={{ minHeight: 48, flexShrink: 0 }}>{label}</Button>
    </div>
  );
}

/** One open room (or one that can be watched): host, code, players, the game's own extra, status, one clear action. */
export function RoomItem({ title, code, meta, status, label, onGo, busy, accent, testId }: {
  title: string; code: string; meta?: ReactNode[]; status?: ReactNode; label: string; onGo: () => void; busy?: boolean; accent: string; testId?: string;
}) {
  return (
    <div style={{ marginBottom: 8 }}>
      <RoomRow title={title} code={code} meta={meta} status={status} accent={accent} testId={testId}
        action={<Button variant="tonal" accent={accent} disabled={busy} onClick={onGo} style={{ flexShrink: 0 }}>{label}</Button>} />
    </div>
  );
}

/** The big "play" / "watch" cards on the first page of a rooms screen. */
export function ModeCard({ icon, title, sub, onClick, testId, primary, accent }: {
  icon: ReactNode; title: string; sub: string; onClick: () => void; testId: string; primary?: boolean; accent?: string;
}) {
  const st: CSSProperties = primary
    ? { background: `linear-gradient(135deg,${C.aqua},${accent ?? '#2ea8d8'})`, color: '#022a35', boxShadow: '0 8px 22px rgba(0,0,0,0.25)' }
    : { background: C.panel, border: `1px solid ${C.line}`, color: C.ink };
  return (
    <button onClick={onClick} data-testid={testId} className="w-full text-center active:scale-[0.98] transition-transform" style={{ padding: '22px 12px', borderRadius: 20, minHeight: 44, ...st }}>
      <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>{icon}</span>
      <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>{title}</span>
      <span className="font-mono" style={{ display: 'block', fontSize: 12, marginTop: 2, lineHeight: 1.35, opacity: primary ? 0.85 : 1, color: primary ? undefined : C.mute }}>{sub}</span>
    </button>
  );
}

/** A row of equal option buttons (rounds, seconds, modes): 44px high, the picked one lit in the game's gold. */
export function OptionRow<V extends string | number>({ options, value, onPick, canChange, testId, accent }: {
  options: Array<{ value: V; label: ReactNode; testId?: string }>; value: V; onPick: (v: V) => void; canChange: boolean; testId?: string; accent?: string;
}) {
  return (
    <div className="flex" style={{ gap: 6 }} role="group" data-testid={testId}>
      {options.map(o => {
        const on = o.value === value;
        return (
          <button key={String(o.value)} onClick={() => { if (canChange && !on) onPick(o.value); }} disabled={!canChange && !on} aria-pressed={on} data-testid={o.testId}
            className="font-display font-black active:scale-95 transition-transform"
            style={{ flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, fontSize: 14, color: on ? '#2a1204' : C.ink, background: on ? `linear-gradient(135deg,${C.gold},${accent ?? C.sun})` : 'rgba(255,255,255,0.08)', border: `1px solid ${on ? C.gold : C.line}`, opacity: !canChange && !on ? 0.4 : 1 }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** A bordered switch row (kit Toggle inside the game's own panel). */
export function SwitchRow({ checked, onChange, label, hint, disabled, testId, accent, icon }: {
  checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; disabled?: boolean; testId?: string; accent: string; icon?: IconName;
}) {
  return (
    <div style={{ padding: '2px 12px', borderRadius: 14, background: 'rgba(255,255,255,.07)', border: `1px solid ${C.line}` }}>
      <Toggle checked={checked} onChange={onChange} label={label} hint={hint} disabled={disabled} testId={testId} accent={accent} icon={icon} />
    </div>
  );
}

/** Two or three tabs in one strip (leaderboards): 44px high, the picked one lit. */
export function TabStrip<T extends string>({ tabs, value, onPick, testId }: { tabs: Array<{ id: T; label: ReactNode }>; value: T; onPick: (t: T) => void; testId: (t: T) => string }) {
  return (
    <div className="flex" role="tablist" style={{ gap: 4, padding: 4, borderRadius: 14, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
      {tabs.map(t => (
        <button key={t.id} role="tab" aria-selected={value === t.id} aria-pressed={value === t.id} onClick={() => onPick(t.id)} data-testid={testId(t.id)} className="flex-1 min-w-0 font-display font-bold"
          style={{ minHeight: 44, borderRadius: 11, fontSize: 13, color: value === t.id ? '#2a1204' : C.ink, background: value === t.id ? `linear-gradient(135deg,${C.gold},${C.sun})` : 'transparent' }}>{t.label}</button>
      ))}
    </div>
  );
}

/** Status words for rooms that can be watched. */
export function WatchStatus({ status }: { status: 'lobby' | 'play' | 'results' }) {
  return status === 'play' ? <StatusPill tone="live">მიმდინარეობს</StatusPill> : status === 'results' ? <StatusPill tone="warn">შედეგი</StatusPill> : <StatusPill tone="open">ლობი</StatusPill>;
}

/** A line icon in a game's colour, for a button or a heading. */
export function LineIcon({ name, size = 18, color }: { name: IconName; size?: number; color?: string }) {
  return <span style={{ display: 'inline-flex', color }}><Icon name={name} size={size} /></span>;
}

/** A hint / empty-state line: 12px, readable. */
export function Hint({ children, tone = 'mute', center = true }: { children: ReactNode; tone?: 'mute' | 'gold' | 'red'; center?: boolean }) {
  return <p className={`font-mono${center ? ' text-center' : ''}`} style={{ fontSize: 12.5, lineHeight: 1.45, margin: 0, color: tone === 'gold' ? C.gold : tone === 'red' ? C.red : C.mute }}>{children}</p>;
}

// ── The rooms page, one for every game that has rooms ───────────────────────────

export interface BrowseItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number }
export interface BrowseWatch extends BrowseItem { status: 'lobby' | 'play' | 'round' | 'results'; spectatorCount: number }

/**
 * Play or watch -> (create buttons, code box, open rooms) / (code box, rooms to watch). Was copied into five games; the
 * store, the words and the create buttons are the game's, the rest is here.
 */
export function RoomsBrowser<L extends BrowseItem, W extends BrowseWatch>(p: {
  testPrefix?: string; accent: string; icon: ReactNode; title?: string; subtitle: string; playSub?: string;
  create: ReactNode; list: L[]; watchList: W[]; fetchList: () => unknown; fetchWatchList: () => unknown;
  busy: boolean; error: string | null; clearError: () => void; closed: boolean; clearClosed: () => void;
  onJoin: (code: string) => void; onWatch: (code: string) => void; onBack: () => void;
  rowTitle?: (m: L) => string; rowMeta?: (m: L) => ReactNode[]; watchTitle?: (m: W) => string; watchMeta?: (m: W) => ReactNode[];
  /** The game's own frame, when it has one (same props as derbyUi's Shell). */
  shell?: typeof Shell;
}) {
  const [mode, setMode] = useState<'choose' | 'play' | 'watch'>('choose');
  const [code, setCode] = useState('');
  const { fetchList, fetchWatchList, clearError } = p;
  useEffect(() => {
    clearError();
    if (mode === 'play') { void fetchList(); const iv = setInterval(() => { void fetchList(); }, 5000); return () => clearInterval(iv); }
    if (mode === 'watch') { void fetchWatchList(); const iv = setInterval(() => { void fetchWatchList(); }, 4000); return () => clearInterval(iv); }
    return undefined;
  }, [mode, fetchList, fetchWatchList, clearError]);
  const go = (fn: (c: string) => void) => (c: string) => { if (c.trim()) fn(c.trim().toUpperCase()); };
  const tid = (s: string) => (p.testPrefix ? `${p.testPrefix}-${s}` : undefined);
  const goBack = () => { if (mode === 'choose') p.onBack(); else { setMode('choose'); setCode(''); p.clearError(); } };
  const errLine = p.error && <p className="font-mono" role="alert" style={{ fontSize: 12.5, color: C.red, margin: 0 }} onClick={p.clearError}>{p.error}</p>;

  const Frame = p.shell ?? Shell;
  return (
    <Frame title={p.title ?? 'ოთახები'} sub={mode === 'watch' ? 'უყურე და მოუსმინე' : p.subtitle} onClose={goBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          {p.closed && (
            <p className="font-mono text-center" role="alert" onClick={p.clearClosed} style={{ fontSize: 12.5, color: C.gold, margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <ModeCard primary accent={p.accent} icon={p.icon} title="თამაში" sub={p.playSub ?? 'შექმენი ოთახი ან შეუერთდი მეგობრებს'} testId={tid('mode-play') ?? 'mode-play'} onClick={() => setMode('play')} />
              <ModeCard icon={<Icon name="eye" size={30} />} title="ყურება" sub="უყურე და მოუსმინე — შენი ხმა არავის ესმის" testId={tid('mode-watch') ?? 'mode-watch'} onClick={() => setMode('watch')} />
            </div>
          )}
          {mode === 'play' && (<>
            <PrivateToggle />
            {p.create}
            <CodeJoin value={code} onChange={setCode} onGo={go(p.onJoin)} label="შესვლა" busy={p.busy} testId={tid('code') ?? 'code'} accent={p.accent} />
            {errLine}
            <div>
              <Label>ღია ოთახები</Label>
              {p.list.length === 0
                ? <EmptyState icon="users" accent={p.accent} title="ახლა ღია ოთახი არ არის" text="შექმენი და მეგობრებს კოდი გაუგზავნე." />
                : p.list.map(m => <RoomItem key={m.id} title={p.rowTitle ? p.rowTitle(m) : m.hostName} code={m.code} meta={[`${m.playerCount}/${m.maxPlayers}`, ...(p.rowMeta ? p.rowMeta(m) : [])]} label="შესვლა" busy={p.busy} accent={p.accent} onGo={() => p.onJoin(m.code)} />)}
            </div>
          </>)}
          {mode === 'watch' && (<>
            <div className="flex items-center" style={{ gap: 8, color: C.aqua }}>
              <Icon name="eye" size={18} />
              <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</p>
            </div>
            <CodeJoin value={code} onChange={setCode} onGo={go(p.onWatch)} label="ყურება" busy={p.busy} testId={tid('code') ?? 'code'} accent={p.accent} />
            {errLine}
            <div>
              <Label>საყურებელი ოთახები</Label>
              {p.watchList.length === 0
                ? <EmptyState icon="eye" accent={p.accent} title="ახლა საყურებელი ოთახი არ არის" text="როცა ვინმე ითამაშებს, აქ გამოჩნდება." />
                : p.watchList.map(m => (
                  <RoomItem key={m.id} title={p.watchTitle ? p.watchTitle(m) : m.hostName} code={m.code} label="ყურება" busy={p.busy} accent={p.accent} onGo={() => p.onWatch(m.code)}
                    meta={[`${m.playerCount}/${m.maxPlayers}`, ...(p.watchMeta ? p.watchMeta(m) : []), ...(m.spectatorCount > 0 ? [<span key="e" className="inline-flex items-center" style={{ gap: 3 }}><Icon name="eye" size={13} />{m.spectatorCount}</span>] : [])]}
                    status={<WatchStatus status={m.status === 'round' ? 'play' : m.status} />} />
                ))}
            </div>
          </>)}
        </div>
      </div>
    </Frame>
  );
}
