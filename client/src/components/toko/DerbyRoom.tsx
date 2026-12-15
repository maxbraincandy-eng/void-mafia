import { useCallback, useEffect, useRef, useState } from 'react';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useTokoStore, myId, isWatching, pushCast, finishCasts, resumedCasts, watchFeed, type FeedEntry, type EmoteEntry } from '@/store/tokoStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import type { TkState, TkResult, TkLiveRow, TkWatchItem } from '@/types/toko';
import { DerbyArena } from './DerbyArena';
import { ROUND_MS, type Cast } from './derbyCore';
import { TokoIcon } from './TokoIcon';
import { ACCENT, BigButton, C, Card, Label, Shell, SoundSwitches, fmt, type DerbySound } from './derbyUi';

/**
 * ბადის დერბი — the rooms: finding one, waiting in one, playing the same lake as everyone else in it with their scores
 * running along the top, and the podium at the end.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['🔥', '😂', '👏', '😱', '🐟', '👑', '😎', '🤯'] as const;

/** Redraws its parent once a second, for the things that fade by themselves. */
function useTick(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateMatch, busy, error, clearError, closed, clearClosed } = useTokoStore();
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
  const codeBox = (go: (c: string) => void, label: string) => (
    <div className="flex" style={{ gap: 8 }}>
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') go(code); }}
        placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters" aria-label="ოთახის კოდი"
        className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
      <button onClick={() => go(code)} disabled={!code.trim() || busy} className="font-display font-bold disabled:opacity-40"
        style={{ height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>{label}</button>
    </div>
  );
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };

  return (
    <Shell title="ოთახები" sub={mode === 'watch' ? 'უყურე და მოუსმინე' : 'ერთი ტბა ყველასთვის · ხმით'} onClose={goBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          {closed && (
            <p className="font-mono text-center" role="alert" onClick={clearClosed} style={{ fontSize: 12.5, color: C.gold, margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <button onClick={() => setMode('play')} className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: 'linear-gradient(135deg,#34e0cf,#2ea8d8)', color: '#022a35', boxShadow: '0 8px 22px rgba(0,0,0,0.25)' }}>
                <span style={{ display: 'block', fontSize: 30, lineHeight: 1, marginBottom: 6 }}>🎣</span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>თამაში</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, opacity: 0.8 }}>შექმენი ოთახი, შეუერთდი ან გამოიწვიე მეგობარი</span>
              </button>
              <button onClick={() => setMode('watch')} className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: C.panel, border: `1px solid ${C.line}`, color: C.ink }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><EyeIcon size={30} color={C.aqua} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>ყურება</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, color: C.mute }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</span>
              </button>
            </div>
          )}
          {mode === 'play' && (<>
            <BigButton tone="aqua" onClick={() => { void createRoom(nickname); }} disabled={busy} sub="2-დან 6 მოთამაშემდე">＋ ოთახის შექმნა</BigButton>
            <BigButton tone="ghost" onClick={() => { void createRoom(nickname, true); }} disabled={busy} sub="ერთი მეგობარი — ერთი ტბა — ერთი გამარჯვებული">⚔️ დუელი</BigButton>
            {codeBox(join, 'შესვლა')}
            {error && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            <div>
              <Label>ღია ოთახები</Label>
              {list.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '18px 0' }}>ახლა ღია ოთახი არ არის. შექმენი და მეგობრებს კოდი გაუგზავნე.</p>
                : list.map(m => (
                  <Card key={m.id} style={{ marginBottom: 8 }}>
                    <div className="flex items-center" style={{ gap: 10 }}>
                      <div className="flex-1 min-w-0">
                        <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{m.duel ? '⚔️ ' : ''}{m.hostName}</p>
                        <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{m.code} · {m.playerCount}/{m.maxPlayers}</p>
                      </div>
                      <button onClick={() => join(m.code)} disabled={busy} className="font-display font-bold"
                        style={{ height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>შესვლა</button>
                    </div>
                  </Card>
                ))}
            </div>
          </>)}
          {mode === 'watch' && (<>
            <div className="flex items-center" style={{ gap: 8 }}>
              <EyeIcon size={18} color={C.aqua} />
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</p>
            </div>
            {codeBox(watch, 'ყურება')}
            {error && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            <div>
              <Label>საყურებელი ოთახები</Label>
              {watchList.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '18px 0' }}>ახლა საყურებელი ოთახი არ არის.</p>
                : watchList.map(m => <WatchRow key={m.id} item={m} busy={busy} onWatch={() => watch(m.code)} />)}
            </div>
          </>)}
        </div>
      </div>
    </Shell>
  );
}

const STATUS_LABEL: Record<TkWatchItem['status'], { text: string; color: string }> = {
  lobby: { text: 'ლობი', color: C.mute }, round: { text: '● მიმდინარეობს', color: C.green }, results: { text: 'შედეგი', color: C.gold },
};

function WatchRow({ item, busy, onWatch }: { item: TkWatchItem; busy: boolean; onWatch: () => void }) {
  const st = STATUS_LABEL[item.status];
  return (
    <Card style={{ marginBottom: 8 }}>
      <div className="flex items-center" style={{ gap: 10 }}>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{item.duel ? '⚔️ ' : ''}{item.hostName}</p>
          <div className="flex items-center flex-wrap" style={{ gap: 8, marginTop: 2 }}>
            <span className="font-mono" style={{ fontSize: 11, color: C.mute, letterSpacing: 2 }}>{item.code}</span>
            <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{item.playerCount}/{item.maxPlayers}</span>
            <span className="font-mono" style={{ fontSize: 11, color: st.color }}>{st.text}</span>
            {item.spectatorCount > 0 && <span className="inline-flex items-center font-mono" style={{ gap: 3, fontSize: 11, color: C.mute }}><EyeIcon size={11} color={C.mute} />{item.spectatorCount}</span>}
          </div>
        </div>
        <button onClick={onWatch} disabled={busy} className="font-display font-bold"
          style={{ height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>ყურება</button>
      </div>
    </Card>
  );
}

// ── The standings strip ─────────────────────────────────────────────────────────

/** How everybody is doing, as it happens: the top of the room, and always the viewer. Shouts float up from the face they came from. */
function Standings({ room, live, meId, emotes }: { room: TkState; live: TkLiveRow[]; meId: string; emotes: EmoteEntry[] }) {
  useTick(1000);
  const now = Date.now();
  const rows = room.players
    .map(p => { const l = live.find(x => x.u === p.userId); return { p, s: l?.s ?? 0, c: l?.c ?? 0, f: !!l?.f || p.finished }; })
    .sort((a, b) => b.s - a.s);
  if (rows.length < 2) return null;
  const top = rows.slice(0, 3);
  const mine = rows.find(r => r.p.userId === meId);
  const shown = mine && !top.includes(mine) ? [...top.slice(0, 2), mine] : top;
  return (
    <div className="flex flex-shrink-0 justify-center" style={{ gap: 6, padding: '4px 10px 6px' }} aria-label="ქულები">
      {shown.map(r => {
        const rank = rows.indexOf(r) + 1;
        const shout = emotes.filter(e => e.u === r.p.userId && now - e.at < 2800).slice(-1)[0];
        return (
          <div key={r.p.userId} className="relative flex items-center" style={{
            gap: 5, padding: '4px 9px 4px 4px', borderRadius: 999, minWidth: 0, flex: '1 1 0', maxWidth: 150,
            background: r.p.userId === meId ? 'rgba(52,224,207,0.26)' : 'rgba(255,255,255,0.12)',
            border: `1px solid ${r.p.userId === meId ? 'rgba(52,224,207,0.8)' : rank === 1 ? 'rgba(255,210,74,0.8)' : C.line}`, opacity: r.f ? 0.7 : 1,
          }}>
            <span className="font-display font-black" style={{ fontSize: 12, color: rank === 1 ? C.gold : C.mute, width: 11, textAlign: 'center', flexShrink: 0 }}>{rank}</span>
            <PlayerAvatar name={r.p.nickname} avatar={r.p.avatar} avatarUrl={r.p.avatarUrl} frame={r.p.frame} size={22} />
            <div className="min-w-0 flex-1" style={{ lineHeight: 1.1 }}>
              <p className="font-display font-bold truncate" style={{ fontSize: 11, margin: 0, color: C.ink }}><TableName userId={r.p.userId} name={r.p.nickname} /></p>
              <p className="font-display font-black" style={{ fontSize: 13, margin: 0, color: C.gold }}>{fmt(r.s)}{r.c >= 5 ? <span style={{ fontSize: 10, color: '#ffb02e' }}> 🔥{r.c}</span> : null}{r.f ? <span style={{ fontSize: 10, color: C.green }}> ✓</span> : null}</p>
            </div>
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -4, fontSize: 24, transform: 'translateX(-50%)', animation: 'tokoShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </div>
        );
      })}
      <style>{'@keyframes tokoShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}'}</style>
    </div>
  );
}

/** What happened on the lake, as it was told: golden ones, the big one, schools, fireworks, long combos. */
function FeedLines({ feed, room }: { feed: FeedEntry[]; room: TkState }) {
  useTick(1000);
  const now = Date.now();
  const nameOf = (u: string) => room.players.find(p => p.userId === u)?.nickname ?? '…';
  const recent = feed.filter(f => now - f.at < 4500).slice(-2);
  if (!recent.length) return null;
  const text = (f: FeedEntry): string => {
    const n = nameOf(f.u);
    switch (f.k) {
      case 'golden': return `⭐ ${n}: ოქროს ქაშაყუნა${f.pts ? ` +${fmt(f.pts)}` : ''}`;
      case 'catfish': return `🐋 ${n}: ლოქო ამოათრია${f.pts ? ` +${fmt(f.pts)}` : ''}`;
      case 'combo': return `🔥 ${n}: კომბო ${f.n}`;
      case 'school': return `🌊 ${n}: ერთი ბადით ${f.n} თევზი`;
      default: return `🎆 ${n}: ფეიერვერკი`;
    }
  };
  return (
    <div className="absolute left-0 right-0 flex flex-col items-center pointer-events-none" style={{ bottom: 58, gap: 4 }}>
      {recent.map(f => (
        <p key={f.id} className="font-display font-bold" style={{ fontSize: 12.5, margin: 0, padding: '4px 11px', borderRadius: 999, background: 'rgba(6,28,70,0.82)', border: `1px solid ${C.line}`, color: C.ink, maxWidth: '92%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text(f)}</p>
      ))}
    </div>
  );
}

/** The shouts: a round button that opens a row of faces; one tap is one shout. */
function EmoteDock({ onShout, floating }: { onShout: (e: string) => void; floating?: boolean }) {
  const [open, setOpen] = useState(!floating);
  const bar = (
    <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(6,28,70,0.9)', border: `1px solid ${C.line}` }}>
      {EMOTES.map(e => (
        <button key={e} onClick={() => { onShout(e); if (floating) setOpen(false); }} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform"
          style={{ width: 34, height: 34, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>
      ))}
    </div>
  );
  if (!floating) return <div className="flex justify-center">{bar}</div>;
  return (
    <div className="absolute flex items-center" style={{ right: 8, bottom: 58, gap: 6 }}>
      {open && bar}
      <button onClick={() => setOpen(o => !o)} aria-label="რეაქციები" aria-expanded={open} className="active:scale-90 transition-transform"
        style={{ width: 40, height: 40, borderRadius: 20, fontSize: 20, lineHeight: 1, background: 'rgba(6,28,70,0.88)', border: `1px solid ${C.line}` }}>{open ? '✕' : '😀'}</button>
    </div>
  );
}

// ── Results ─────────────────────────────────────────────────────────────────────

const MEDAL = ['🥇', '🥈', '🥉'] as const;

function Podium({ results, meId, onPick }: { results: TkResult[]; meId: string; onPick: (r: TkResult) => void }) {
  const medalists = results.filter(r => r.podium > 0).sort((a, b) => a.podium - b.podium);
  if (medalists.length === 0) return null;
  // 2nd, 1st, 3rd: the winner in the middle, and tallest.
  const order = [medalists.find(r => r.podium === 2), medalists.find(r => r.podium === 1), medalists.find(r => r.podium === 3)];
  const heights = { 1: 118, 2: 88, 3: 66 } as const;
  return (
    <div className="flex items-end justify-center" style={{ gap: 8, paddingTop: 6 }}>
      {order.map((r, i) => r ? (
        <button key={r.userId} onClick={() => onPick(r)} className="flex flex-col items-center active:scale-95 transition-transform" style={{ width: 98, minWidth: 0 }}>
          <span style={{ fontSize: r.podium === 1 ? 30 : 24, lineHeight: 1, marginBottom: 2 }}>{r.podium === 1 ? '👑' : ''}</span>
          <PlayerAvatar name={r.nickname} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={r.frame} size={r.podium === 1 ? 54 : 44} />
          <span className="font-display font-bold truncate" style={{ fontSize: 12.5, maxWidth: 96, marginTop: 3, color: r.userId === meId ? C.aqua : C.ink }}><TableName userId={r.userId} name={r.nickname} /></span>
          <span className="font-display font-black" style={{ fontSize: r.podium === 1 ? 19 : 16, color: C.gold, lineHeight: 1.1 }}>{fmt(r.score)}</span>
          <div className="w-full flex items-start justify-center" style={{ height: heights[r.podium as 1 | 2 | 3], marginTop: 4, borderRadius: '12px 12px 0 0', background: r.podium === 1 ? 'linear-gradient(180deg,#ffd24a,#ff9f1c)' : r.podium === 2 ? 'linear-gradient(180deg,#e6edf5,#aab8c8)' : 'linear-gradient(180deg,#e0a070,#a8693a)', border: '2px solid #1f2a3a', borderBottom: 0 }}>
            <span style={{ fontSize: 26, marginTop: 6 }}>{MEDAL[r.podium - 1]}</span>
          </div>
        </button>
      ) : <div key={i} style={{ width: 98 }} />)}
    </div>
  );
}

function Results({ results, meId, onPick }: { results: TkResult[]; meId: string; onPick: (r: TkResult) => void }) {
  const me = results.find(r => r.userId === meId);
  const rest = results.filter(r => r.podium === 0);
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <Podium results={results} meId={meId} onPick={onPick} />
      {rest.map(r => (
        <button key={r.userId} onClick={() => onPick(r)} className="text-left active:scale-[0.99] transition-transform">
          <Card tone={r.userId === meId ? 'me' : undefined}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <span className="font-display font-black" style={{ fontSize: 17, width: 22, textAlign: 'center', color: C.mute }}>{r.rank}</span>
              <PlayerAvatar name={r.nickname} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={r.frame} size={32} />
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}><TableName userId={r.userId} name={r.nickname} />{r.left ? ' · გავიდა' : ''}</p>
                <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{r.played ? `${r.fish} თევზი · კომბო ${r.bestCombo}` : 'ცოტა ბადე ესროლა — არ ჩაითვალა'}</p>
              </div>
              <span className="font-display font-black" style={{ fontSize: 19, color: C.gold }}>{fmt(r.score)}</span>
            </div>
          </Card>
        </button>
      ))}
      {me && (
        <Card tone={me.won ? 'gold' : undefined} style={{ textAlign: 'center' }}>
          <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: me.won ? C.gold : C.ink }}>{me.won ? '🏆 გაიმარჯვე!' : me.podium ? `${MEDAL[me.podium - 1]} ${me.podium}-ე ადგილი` : `${me.rank}-ე ადგილი`}</p>
          <p className="font-mono" style={{ fontSize: 11.5, margin: '4px 0 0', color: C.mute }}>
            {fmt(me.score)} ქულა · {me.fish} თევზი{me.golden ? ` · ⭐×${me.golden}` : ''} · საუკეთესო კომბო {me.bestCombo}
          </p>
          {me.newBest && <p className="font-display font-black" style={{ fontSize: 13, margin: '6px 0 0', color: C.gold }}>🎉 ახალი პირადი რეკორდი!</p>}
          {!me.played
            ? <p className="font-mono" style={{ fontSize: 11, margin: '6px 0 0', color: C.mute }}>რაუნდი არ ჩაგეთვალა — ცოტა ბადე გადაყარე</p>
            : me.saved
              ? <p className="font-display font-bold" style={{ fontSize: 12, margin: '6px 0 0', color: C.green }}>რაუნდი ჩაგეთვალა ✓</p>
              : <p className="font-mono" style={{ fontSize: 11, margin: '6px 0 0', color: C.mute }}>სტუმარს შედეგი არ ინახება. ანგარიშით შედი და გამარჯვებები ჩაგეწერება.</p>}
        </Card>
      )}
    </div>
  );
}

// ── Watching a round ────────────────────────────────────────────────────────────

/** How far behind the players the watched lake runs: long enough for their throws to have reached the watcher. */
const WATCH_DELAY_MS = 1200;

/** The players, to pick whose lake to watch. */
function WatchStrip({ room, live, target, onPick }: { room: TkState; live: TkLiveRow[]; target: string | null; onPick: (id: string) => void }) {
  return (
    <div className="flex flex-shrink-0 overflow-x-auto" style={{ gap: 6, padding: '2px 12px 8px', scrollbarWidth: 'none' }} aria-label="მოთამაშეები">
      {room.players.map(p => {
        const l = live.find(x => x.u === p.userId);
        const on = p.userId === target;
        return (
          <button key={p.userId} onClick={() => onPick(p.userId)} aria-pressed={on} className="flex items-center flex-shrink-0 active:scale-95 transition-transform" style={{
            gap: 5, padding: '4px 10px 4px 4px', borderRadius: 999, background: on ? 'rgba(52,224,207,0.28)' : 'rgba(255,255,255,0.12)',
            border: `1px solid ${on ? 'rgba(52,224,207,0.85)' : C.line}`, opacity: l?.f ? 0.65 : 1,
          }}>
            <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={24} />
            <span className="font-display font-bold" style={{ fontSize: 12, maxWidth: 70, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.ink }}><TableName userId={p.userId} name={p.nickname} /></span>
            <span className="font-display font-black" style={{ fontSize: 13, color: C.gold }}>{fmt(l?.s ?? 0)}</span>
            {(l?.c ?? 0) >= 5 && <span style={{ fontSize: 10.5, color: '#ffb02e' }}>🔥{l?.c}</span>}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Somebody else's lake, as it is being played: what they had thrown when this was opened, and then each throw as it comes,
 * played again on a copy of the same lake a moment behind them. The watcher sees the nets fly and the fish come up.
 */
function WatchLake({ room, target, offset, sound, feed }: { room: TkState; target: string; offset: number; sound: DerbySound; feed: FeedEntry[] }) {
  const [back, setBack] = useState<Cast[] | null>(null);
  const feedRef = useRef<((c: Cast) => void) | null>(null);
  const buffer = useRef<Cast[]>([]);
  useEffect(() => {
    let alive = true;
    setBack(null); buffer.current = [];
    // listening before asking: what arrives while the answer is on its way is kept, and added to it
    const off = watchFeed.on(target, c => { if (feedRef.current) feedRef.current(c); else buffer.current.push(c); });
    void useTokoStore.getState().follow(target).then(r => { if (alive) setBack(r ?? []); });
    return () => { alive = false; off(); };
  }, [room.id, room.round, target]);
  // (the lake has been made by now: what came in the moment between is handed over, and a throw heard twice is made once)
  useEffect(() => { if (back && feedRef.current) { for (const c of buffer.current) feedRef.current(c); buffer.current = []; } }, [back]);
  const clock = useCallback(() => Date.now() + offset - (room.startAt ?? 0) - WATCH_DELAY_MS, [offset, room.startAt]);
  if (!back || room.seed == null) return <div className="flex-1 flex items-center justify-center"><TokoIcon size={72} /></div>;
  const lastBack = back.length ? back[back.length - 1]!.t : -1;
  const auto = [...back, ...buffer.current.filter(c => c.t > lastBack)];
  return (
    <DerbyArena key={`${room.id}:${room.round}:${target}`} seed={room.seed} clock={clock} audio={sound.audio} role="watch" autoCasts={auto} feedRef={feedRef}>
      <FeedLines feed={feed} room={room} />
    </DerbyArena>
  );
}

// ── The room ────────────────────────────────────────────────────────────────────

/**
 * `hidden` is the room put aside (see store/gameDockStore.ts): the voice goes on, the screens are not drawn, and all that
 * is left of it is the strip across the top of the app.
 */
export function RoomScreen({ onLeft, hidden, sound }: { onLeft: () => void; hidden: boolean; sound: DerbySound }) {
  const room = useTokoStore(s => s.room);
  const offset = useTokoStore(s => s.offset);
  const live = useTokoStore(s => s.live);
  const feed = useTokoStore(s => s.feed);
  const emotes = useTokoStore(s => s.emotes);
  const nudgedBy = useTokoStore(s => s.nudgedBy);
  const error = useTokoStore(s => s.error);
  const { leaveRoom, startRound, rematch, emote, syncClock, clearError, nudge, kick, transferHost } = useTokoStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [follow, setFollow] = useState<string | null>(null);
  const hud = useRef({ left: 75, score: 0 });

  // Voice for the whole stay: in the lobby they talk, in the round they shout, on the result they gloat. Somebody who is
  // only watching hears all of it and is never heard: the server gives them a token that cannot publish at all.
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `toko_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });

  const key = room ? `${room.id}:${room.round}` : '';
  // A round begins: the clock is made right (a few pings), and then fixed for the whole round — a later state must not move it under the player.
  const frozen = useRef<{ key: string; offset: number } | null>(null);
  if (room && room.status === 'round' && frozen.current?.key !== key) frozen.current = { key, offset };
  const status = room?.status;
  useEffect(() => { if (status === 'lobby' || status === 'round') void syncClock(); }, [status, room?.round, syncClock]);
  useEffect(() => { if (status === 'round' && frozen.current?.key === key) frozen.current = { key, offset: useTokoStore.getState().offset }; }, [status, key]);
  const clock = useCallback(() => Date.now() + (frozen.current?.offset ?? 0) - (room?.startAt ?? 0), [room?.startAt]);

  useEffect(() => { if (status === 'results' && !amSpectator) { const me = room?.results?.find(r => r.userId === meId); if (me && me.podium) sound.audio.podium(me.podium as 1 | 2 | 3); } }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  // A round begins while the room is put aside: the lake does not wait, so neither does the screen.
  useEffect(() => {
    if (status === 'round' && !amSpectator && useGameDock.getState().minimized) { useGameDock.getState().setMinimized(false); sound.audio.beep(); }
  }, [status, room?.round, amSpectator, sound.audio]);

  const leave = async () => { await leaveRoom(); onLeft(); };
  const shout = (e: string) => { emote(e); sound.audio.emote(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  // Put aside: only the strip across the top of the app is left.
  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : '● რაუნდი მიდის');
    return (
      <RoomPill icon="🎣" status={text} tone={TONE} label="თოკოსთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      <TableDock prefix="toko" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} accent={ACCENT} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && (
        <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring}
          actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: canPlay }} />
      )}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </>
  );

  /** Back, from the top-left corner, does not mean leaving: stay in the room (the voice goes on), or really go. */
  const withExit = (screen: JSX.Element) => (
    <>
      {screen}
      {layer}
      {exit && (
        <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)}
          onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }}
          onLeave={() => { setExit(false); void leave(); }} />
      )}
    </>
  );

  // ── The lobby ─────────────────────────────────────────────────────────────
  if (room.status === 'lobby') {
    const connected = room.players.filter(p => p.connected).length;
    return withExit(
      <Shell title={room.duel ? '⚔️ დუელი' : 'ოთახი'} sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}<SoundSwitches s={sound} /></>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
              className="font-mono font-bold mx-auto block" style={{ fontSize: 34, letterSpacing: 10, color: C.aqua }}>{room.code}</button>
            <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
            {/* Whoever is online comes first, in green; the code goes with the invitation. Nothing to invite to when the room is full, and a watcher has no code to give. */}
            {!amSpectator && room.players.length < room.maxPlayers && <div className="flex justify-center"><GameInviteButton game="toko" code={room.code} /></div>}
            <div className="flex flex-col" style={{ gap: 8 }}>
              {room.players.map(p => (
                <button key={p.userId} onClick={() => pickPlayer(p)} className="text-left active:scale-[0.99] transition-transform" style={{ opacity: p.connected ? 1 : 0.5 }}>
                  <Card tone={p.userId === meId ? 'me' : undefined}>
                    <div className="flex items-center" style={{ gap: 10 }}>
                      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={34} />
                      <span className="flex-1 min-w-0 flex items-center font-display font-bold" style={{ fontSize: 15, gap: 6 }}>
                        <span className="truncate"><TableName userId={p.userId} name={p.nickname} /></span>
                        {p.userId === room.hostId && <CrownIcon size={15} />}
                        {p.userId === meId && <span className="font-mono" style={{ fontSize: 10, color: C.aqua }}>შენ</span>}
                      </span>
                    </div>
                  </Card>
                </button>
              ))}
              {Array.from({ length: Math.max(0, Math.min(room.maxPlayers, room.duel ? 2 : 3) - room.players.length) }, (_, i) => (
                <div key={`empty-${i}`} className="font-mono text-center" style={{ padding: '12px', borderRadius: 16, fontSize: 12, color: C.mute, border: `1px dashed ${C.line}` }}>
                  {room.duel ? '⚔️ მოწინააღმდეგეს ველოდებით…' : 'თავისუფალი ადგილი'}
                </div>
              ))}
              <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · 75 წამი · ერთი და იგივე ტბა ყველასთვის</p>
            </div>
            {!amSpectator && <EmoteDock onShout={shout} />}
            {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს რაუნდს…</p>
              : isHost
                ? <BigButton tone="sun" onClick={() => { sound.unlock(); void startRound(); }} disabled={connected < 2} sub={connected < 2 ? 'ორი მოთამაშე მაინც უნდა იყოს' : undefined}>🎣 დაწყება — {connected} მოთამაშე</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
          </div>
        </div>
      </Shell>,
    );
  }

  // ── The results ───────────────────────────────────────────────────────────
  if (room.status === 'results' && room.results) {
    return withExit(
      <Shell title="შედეგი" sub={`რაუნდი ${room.round}`} onClose={() => setExit(true)} back="door" right={<>{eye}<SoundSwitches s={sound} /></>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results results={room.results} meId={meId} onPick={r => pickPlayer(r)} />
            {!amSpectator && <EmoteDock onShout={shout} />}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ რაუნდს…</p>
              : isHost
                ? <BigButton tone="sun" onClick={() => { void rematch(); }}>🎣 კიდევ ერთი რაუნდი</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ რაუნდს…</p>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  // ── Watching a round ──────────────────────────────────────────────────────
  if (amSpectator && room.status === 'round') {
    // Whose lake: the one in the lead when the watcher sat down, until they pick another.
    const leader = [...room.players].sort((a, b) => (live.find(l => l.u === b.userId)?.s ?? 0) - (live.find(l => l.u === a.userId)?.s ?? 0))[0]?.userId ?? null;
    const target = follow && room.players.some(p => p.userId === follow) ? follow : leader;
    const who = room.players.find(p => p.userId === target);
    const row = live.find(l => l.u === target);
    return withExit(
      <Shell title="უყურებ" sub={`რაუნდი ${room.round}${who ? ` · ${who.nickname}` : ''}`} onClose={() => setExit(true)} back="door" right={<>{eye}<SoundSwitches s={sound} /></>}>
        {voiceBar}
        <WatchStrip room={room} live={live} target={target} onPick={setFollow} />
        {target
          ? <WatchLake room={room} target={target} offset={offset} sound={sound} feed={feed} />
          : <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: 24 }}>🎣 მოთამაშეები ჯერ არ არიან…</p>}
        {row?.f ? (
          <p className="font-display font-bold text-center" style={{ fontSize: 12.5, margin: 0, padding: '6px 0 8px', color: C.mute }}>{who && <TableName userId={who.userId} name={who.nickname} />} დაასრულა · {fmt(row.s)} ქულა — აირჩიე სხვა</p>
        ) : null}
      </Shell>,
    );
  }

  // ── The round ─────────────────────────────────────────────────────────────
  const playing = canPlay && room.status === 'round' && room.seed != null && doneKey !== key;
  if (playing && room.seed != null) {
    const resumed = resumedCasts.matchId === room.id && resumedCasts.round === room.round && resumedCasts.casts.length ? resumedCasts.casts : undefined;
    return (
      <>
        <Shell title={room.duel ? '⚔️ დუელი' : 'შეჯიბრი'} sub={`რაუნდი ${room.round}`} onClose={() => setConfirm(true)} right={<>{eye}<SoundSwitches s={sound} /></>}>
          <Standings room={room} live={live} meId={meId} emotes={emotes} />
          <DerbyArena key={key} seed={room.seed} clock={clock} audio={sound.audio} initialCasts={resumed}
            onCast={pushCast} onHud={h => { hud.current = { left: h.left, score: h.score }; }}
            onEnd={() => { finishCasts(); setDoneKey(key); }}>
            <FeedLines feed={feed} room={room} />
            <EmoteDock floating onShout={shout} />
            {voiceOn && (
              <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი"
                className="absolute disabled:opacity-40" style={{ left: 8, bottom: 58, width: 40, height: 40, borderRadius: 20, fontSize: 18, background: lk.micEnabled ? 'rgba(34,211,107,0.92)' : 'rgba(6,28,70,0.88)', border: `1px solid ${C.line}` }}>
                {lk.micEnabled ? '🎙' : '🔇'}
              </button>
            )}
          </DerbyArena>
        </Shell>
        {confirm && (
          <div className="absolute inset-0 z-20 flex items-center justify-center" style={{ background: 'rgba(3,14,40,0.86)', padding: 24 }} onClick={() => setConfirm(false)}>
            <div className="flex flex-col w-full" style={{ maxWidth: 300, gap: 10, background: '#0a2a58', border: `1px solid ${C.line}`, borderRadius: 20, padding: 16 }} onClick={e => e.stopPropagation()}>
              <p className="font-display font-bold text-center" style={{ fontSize: 15, margin: 0 }}>გახვალ შეჯიბრიდან?</p>
              <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>რაც ჩაიგდე, ქულებად დაგიჯდება, მაგრამ რაუნდი აღარ გაგრძელდება.</p>
              <BigButton tone="ghost" onClick={() => { void leave(); }}>გასვლა</BigButton>
              <BigButton tone="aqua" onClick={() => setConfirm(false)}>დარჩენა</BigButton>
            </div>
          </div>
        )}
        {layer}
      </>
    );
  }

  // ── Waiting for the others to finish ─────────────────────────────────────
  const rows = [...room.players].map(p => ({ p, l: live.find(x => x.u === p.userId) })).sort((a, b) => (b.l?.s ?? 0) - (a.l?.s ?? 0));
  return withExit(
    <Shell title={room.duel ? '⚔️ დუელი' : 'შეჯიბრი'} sub={doneKey === key ? 'შენ დაასრულე' : 'რაუნდი უკვე მიდის'} onClose={() => setExit(true)} back="door" right={<>{eye}<SoundSwitches s={sound} /></>}>
      {voiceBar}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col items-center" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          <p className="font-display font-black" style={{ fontSize: 46, margin: 0, color: C.gold }}>{fmt(live.find(l => l.u === meId)?.s ?? hud.current.score)}<span style={{ fontSize: 13, color: C.mute }}> ქულა</span></p>
          <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>{doneKey === key ? 'ელოდები დანარჩენებს — შედეგები მალე გამოჩნდება…' : 'გვიან მოხვედი. ჯერ უყურე, მერე ითამაშებ.'}</p>
          <div className="w-full flex flex-col" style={{ gap: 6 }}>
            {rows.map(({ p, l }, i) => (
              <Card key={p.userId} tone={p.userId === meId ? 'me' : undefined} style={{ padding: '7px 10px' }}>
                <div className="flex items-center" style={{ gap: 8 }}>
                  <span className="font-mono" style={{ fontSize: 11, color: C.mute, width: 14 }}>{i + 1}</span>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} />
                  <span className="flex-1 truncate font-display font-bold" style={{ fontSize: 13 }}><TableName userId={p.userId} name={p.nickname} /></span>
                  <span className="font-mono" style={{ fontSize: 10.5, color: l?.f ? C.mute : C.green }}>{l?.f ? 'დასრულდა' : 'თამაშობს'}</span>
                  <span className="font-display font-black" style={{ fontSize: 15, color: C.gold, minWidth: 40, textAlign: 'right' }}>{fmt(l?.s ?? 0)}</span>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </Shell>,
  );
}
