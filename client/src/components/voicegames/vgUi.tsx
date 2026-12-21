/**
 * Shared screens of the voice party games (Bunker, Azazel, Gossip, Guess-the-player, Trust-or-betray, Auction): the one
 * "rooms" step and the one header, built on the UI kit (docs/ui-polish.md). Each game passes its colour once and keeps
 * its own art, copy and data-testids (`<prefix>-mode-play`, `-code`, `-code-go`, `-new-room`, ...).
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Button, CodeInput, EmptyState, IconButton, RoomRow, StatusPill } from '@/components/ui/kit';
import { DoorButton } from '@/components/ui/RoomDoor';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { PrivateToggle } from '@/components/ui/TablePrivacy';

/** The frame of every screen: back (44 px) or the "door" · title · sub-line (12 px) · right slot, then the body. Drop-in for derbyUi's `Shell`. */
export function VgShell({ title, sub, onClose, back, right, children, footer, ink = '#fff', mute = 'rgba(255,255,255,.72)' }: {
  title: string; sub?: string; onClose: () => void; back?: boolean | 'door'; right?: ReactNode; children: ReactNode; footer?: ReactNode; ink?: string; mute?: string;
}) {
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center flex-shrink-0 flex-wrap" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 6px) 12px 6px' }}>
        {back === 'door'
          ? <DoorButton onClick={onClose} style={{ flexShrink: 0, height: 44, padding: '0 14px 0 10px' }} />
          : <IconButton icon={back ? 'back' : 'close'} label={back ? 'უკან' : 'დახურვა'} variant="soft" onClick={onClose} style={{ color: ink }} />}
        <div className="flex-1" style={{ minWidth: '7.5rem' }}>
          <p className="font-display font-bold truncate" style={{ fontSize: 17, lineHeight: 1.2, color: ink, margin: 0 }}>{title}</p>
          {sub && <p className="font-mono truncate" style={{ fontSize: 12, color: mute, margin: 0 }}>{sub}</p>}
        </div>
        {right}
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      {footer}
    </div>
  );
}

export interface VgRoomItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string; spectatorCount?: number }
/** What every voice game's store gives the rooms step (the same shape in all six). */
export interface VgOnlineStore {
  list: VgRoomItem[]; watchList: VgRoomItem[]; fetchList: () => unknown; fetchWatchList: () => unknown;
  createRoom: (nick: string) => unknown; joinRoom: (code: string, nick: string) => unknown; spectateMatch: (code: string, nick: string) => unknown;
  busy: boolean; error: string | null; clearError: () => void; closed: boolean; clearClosed: () => void;
}
export interface VgTheme {
  accent: string; ink: string; mute: string; line: string; panel: string;
  /** Background / text of the "play" card and of the new-room button. */
  playBg: string; playInk: string; ctaBg: string; ctaInk: string;
  /** Background of the "watch" card, if the game's panels are light. */
  watchBg?: string; watchBorder?: string; watchInk?: string;
  /** Colours of text sitting straight on the page (hints, empty states). */
  onPage?: string; shadow?: boolean;
  /** The page behind is light: kit inputs and empty states sit on a dark plate so they stay readable. */
  plate?: boolean;
}
export interface VgOnlineProps {
  store: VgOnlineStore; nickname: string; onBack: () => void; prefix: string; theme: VgTheme; icon: ReactNode;
  homeSub: string; newRoomSub: string; children?: never;
}
const STATUS = { lobby: { t: 'ლობი', tone: 'open' }, play: { t: 'მიმდინარეობს', tone: 'live' }, results: { t: 'შედეგი', tone: 'accent' } } as const;

export function VgOnlineHome({ store, nickname, onBack, prefix, theme, icon, homeSub, newRoomSub }: VgOnlineProps) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateMatch, busy, error, clearError, closed, clearClosed } = store;
  const [mode, setMode] = useState<'choose' | 'play' | 'watch'>('choose');
  const [code, setCode] = useState('');
  useEffect(() => {
    clearError();
    if (mode === 'play') { void fetchList(); const iv = setInterval(() => { void fetchList(); }, 5000); return () => clearInterval(iv); }
    if (mode === 'watch') { void fetchWatchList(); const iv = setInterval(() => { void fetchWatchList(); }, 4000); return () => clearInterval(iv); }
    return undefined;
  }, [mode, fetchList, fetchWatchList, clearError]);
  const join = (c: string) => { if (c.trim()) void joinRoom(c.trim().toUpperCase(), nickname); };
  const watch = (c: string) => { if (c.trim()) void spectateMatch(c.trim().toUpperCase(), nickname); };
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };
  const a = theme.accent;
  const pageText: CSSProperties = { color: theme.onPage ?? theme.mute, textShadow: theme.shadow ? '0 1px 2px rgba(0,0,0,.4)' : undefined };
  const plate = (n: ReactNode) => theme.plate ? <div style={{ padding: 10, borderRadius: 18, background: 'rgba(16,20,38,.86)', border: '1px solid rgba(255,255,255,.14)' }}>{n}</div> : n;
  const codeBox = (go: (c: string) => void, label: string) => plate(
    <div className="flex items-center" style={{ gap: 8 }}>
      <div className="flex-1 min-w-0"><CodeInput value={code} onChange={setCode} onSubmit={() => go(code)} accent={a} aria-label="ოთახის კოდი" data-testid={`${prefix}-code`} /></div>
      <Button accent={a} variant="tonal" onClick={() => go(code)} disabled={!code.trim() || busy} data-testid={`${prefix}-code-go`} style={{ minHeight: 48 }}>{label}</Button>
    </div>
  );
  const errBox = error ? <p className="font-mono" role="alert" onClick={clearError} style={{ fontSize: 12.5, color: '#fff', margin: 0, padding: '8px 12px', borderRadius: 12, background: 'rgba(229,56,79,.92)' }}>{error}</p> : null;
  const rows = (items: VgRoomItem[], act: (c: string) => void, label: string, spectate: boolean) => items.map(m => {
    const st = STATUS[m.status as keyof typeof STATUS] ?? STATUS.lobby;
    return (
      <RoomRow key={m.id} accent={a} testId={`${prefix}-room-row`} title={m.hostName} code={m.code}
        meta={[`${m.playerCount}/${m.maxPlayers}`, ...(spectate && (m.spectatorCount ?? 0) > 0 ? [<span key="eye" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><EyeIcon size={13} color="currentColor" />{m.spectatorCount}</span>] : [])]}
        status={<StatusPill tone={st.tone}>{st.t}</StatusPill>}
        action={<Button accent={a} variant="tonal" size="sm" onClick={() => act(m.code)} disabled={busy} style={{ minHeight: 44 }}>{label}</Button>} />
    );
  });
  const watchHint = 'უყურე და მოუსმინე — შენი ხმა არავის ესმის';
  return (
    <VgShell title="ოთახები" sub={mode === 'watch' ? 'უყურე და მოუსმინე' : homeSub} onClose={goBack} back ink={theme.ink === '#2b1d0e' ? '#fff' : theme.ink}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 24px', gap: 12 }}>
          {closed && <p className="font-mono text-center" role="alert" onClick={clearClosed} style={{ fontSize: 13, color: '#ffe9b0', margin: 0, padding: '10px 12px', borderRadius: 12, background: 'rgba(40,28,4,.82)', border: '1px solid rgba(255,210,74,.5)' }}>ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.</p>}
          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <button onClick={() => setMode('play')} data-testid={`${prefix}-mode-play`} className="w-full text-center active:scale-[0.98] transition-transform" style={{ minHeight: 44, padding: '22px 12px', borderRadius: 20, background: theme.playBg, color: theme.playInk, boxShadow: '0 8px 22px rgba(0,0,0,.25)' }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}>{icon}</span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>თამაში</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 12, marginTop: 2, opacity: 0.8 }}>შექმენი ოთახი ან შეუერთდი მეგობრებს</span>
              </button>
              <button onClick={() => setMode('watch')} data-testid={`${prefix}-mode-watch`} className="w-full text-center active:scale-[0.98] transition-transform" style={{ minHeight: 44, padding: '22px 12px', borderRadius: 20, background: theme.watchBg ?? theme.panel, border: `1px solid ${theme.watchBorder ?? theme.line}`, color: theme.watchInk ?? theme.ink }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><EyeIcon size={30} color={a} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>ყურება</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 12, marginTop: 2, color: theme.watchBg ? theme.mute : theme.mute }}>{watchHint}</span>
              </button>
            </div>
          )}
          {mode === 'play' && (<>
            <PrivateToggle />
            <Button block size="lg" onClick={() => { void createRoom(nickname); }} disabled={busy} data-testid={`${prefix}-new-room`}
              style={{ background: theme.ctaBg, color: theme.ctaInk, minHeight: 60, flexDirection: 'column', gap: 2, whiteSpace: 'normal', padding: '8px 16px', border: '1px solid rgba(255,255,255,.4)', boxShadow: '0 6px 18px rgba(0,0,0,.28)' }}>
              <span style={{ fontSize: 17 }}>＋ ახალი ოთახი</span>
              <span className="font-mono" style={{ fontSize: 12, fontWeight: 500, opacity: 0.82 }}>{newRoomSub}</span>
            </Button>
            {codeBox(join, 'შესვლა')}
            {errBox}
            <div className="flex flex-col" style={{ gap: 8 }}>
              <p className="vmk-over" style={pageText}>ღია ოთახები</p>
              {list.length === 0
                ? plate(<EmptyState icon="users" accent={a} title="ღია ოთახი ჯერ არ არის" text="შექმენი ოთახი და მეგობრებს კოდი გაუგზავნე." />)
                : rows(list, join, 'შესვლა', false)}
            </div>
          </>)}
          {mode === 'watch' && (<>
            <div className="flex items-center" style={{ gap: 8 }}><EyeIcon size={18} color={a} /><p className="font-mono" style={{ fontSize: 12.5, margin: 0, ...pageText }}>{watchHint}</p></div>
            {codeBox(watch, 'ყურება')}
            {errBox}
            <div className="flex flex-col" style={{ gap: 8 }}>
              <p className="vmk-over" style={pageText}>საყურებელი ოთახები</p>
              {watchList.length === 0
                ? plate(<EmptyState icon="eye" accent={a} title="საყურებელი ოთახი ჯერ არ არის" text="როცა ვინმე ითამაშებს, აქ გამოჩნდება." />)
                : rows(watchList, watch, 'ყურება', true)}
            </div>
          </>)}
        </div>
      </div>
    </VgShell>
  );
}
