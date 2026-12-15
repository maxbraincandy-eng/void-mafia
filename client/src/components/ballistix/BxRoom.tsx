import { useEffect, useMemo, useRef, useState } from 'react';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useBxStore, bxPipe, bxEvents, seatsOf, myId, isWatching, type EmoteEntry } from '@/store/bxStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import type { BxMode, BxState, BxPlayerPub, BxResult, BxWatchItem } from '@/types/bx';
import { CHARS, CHAR_NAMES, TARGETS, ARENAS, ARENA_NAMES, ARENA_SUB, TRICKS, type CharId } from './bxCore';
import { BxArena } from './BxArena';
import type { HudInfo } from './bxStage';
import { ACCENT, C, CHAR_COLOR, CHAR_MOUNT, BxIcon, Rider, SoundSwitches, TEAM_COLOR, TEAM_NAME, Trophy, Pip, type BxSound } from './bxUi';

/**
 * ბალისტიქსი — the rooms: finding one, waiting in one (choosing a rider, a side, the target score and the arena, filling a
 * seat with a computer player), playing in one with the points along the top, and the winner at the end. Somebody who is only
 * watching sees the same arena and cannot steer.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['🔥', '😂', '👏', '😱', '⚽', '👑', '😎', '🤯'] as const;

/** Redraws its parent now and then, for the things that fade by themselves. */
function useTick(ms: number): number {
  const [n, setN] = useState(0);
  useEffect(() => { const t = setInterval(() => setN(x => x + 1), ms); return () => clearInterval(t); }, [ms]);
  return n;
}

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateMatch, busy, error, clearError, closed, clearClosed } = useBxStore();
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
        placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters" aria-label="ოთახის კოდი" data-testid="bx-code"
        className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
      <button onClick={() => go(code)} disabled={!code.trim() || busy} data-testid="bx-code-go" className="font-display font-bold disabled:opacity-40"
        style={{ height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14, color: C.aqua, background: 'rgba(52,224,207,0.14)', border: '1px solid rgba(52,224,207,0.55)' }}>{label}</button>
    </div>
  );
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };

  return (
    <Shell title="ოთახები" sub={mode === 'watch' ? 'უყურე და მოუსმინე' : '4 მოთამაშემდე · ხმით'} onClose={goBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          {closed && (
            <p className="font-mono text-center" role="alert" onClick={clearClosed} style={{ fontSize: 12.5, color: C.gold, margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <button onClick={() => setMode('play')} data-testid="bx-mode-play" className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: 'linear-gradient(135deg,#34e0cf,#2ea8d8)', color: '#022a35', boxShadow: '0 8px 22px rgba(0,0,0,0.25)' }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><BxIcon size={36} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>თამაში</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, opacity: 0.8 }}>შექმენი ოთახი ან შეუერთდი მეგობრებს</span>
              </button>
              <button onClick={() => setMode('watch')} data-testid="bx-mode-watch" className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: C.panel, border: `1px solid ${C.line}`, color: C.ink }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><EyeIcon size={30} color={C.aqua} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>ყურება</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, color: C.mute }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</span>
              </button>
            </div>
          )}
          {mode === 'play' && (<>
            <BigButton tone="aqua" onClick={() => { void createRoom(nickname, 'solo'); }} disabled={busy} sub="ყველა თავისთვის თამაშობს">＋ ოთახი — ყველა თავისთვის</BigButton>
            <BigButton tone="sun" onClick={() => { void createRoom(nickname, 'duo'); }} disabled={busy} sub="ორი გუნდი: მოწინააღმდეგე გუნდი უნდა გადააგდოთ">＋ ოთახი — დუო (ორ გუნდად)</BigButton>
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
                        <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{m.mode === 'duo' ? '👥 ' : ''}{m.hostName}</p>
                        <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{m.code} · {m.playerCount}/{m.maxPlayers} · {m.mode === 'duo' ? 'დუო' : 'ყველა თავისთვის'}</p>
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

const STATUS_LABEL: Record<BxWatchItem['status'], { text: string; color: string }> = {
  lobby: { text: 'ლობი', color: C.mute }, round: { text: '● მიმდინარეობს', color: C.green }, results: { text: 'შედეგი', color: C.gold },
};

function WatchRow({ item, busy, onWatch }: { item: BxWatchItem; busy: boolean; onWatch: () => void }) {
  const st = STATUS_LABEL[item.status];
  return (
    <Card style={{ marginBottom: 8 }}>
      <div className="flex items-center" style={{ gap: 10 }}>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{item.mode === 'duo' ? '👥 ' : ''}{item.hostName}</p>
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

// ── Scores ──────────────────────────────────────────────────────────────────────

/** The points of a side: the number, and the little balls to the target when it is near. */
function Score({ n, target, size = 11 }: { n: number; target: number; size?: number }) {
  if (target > 0 && target <= 10) return <span className="inline-flex" style={{ gap: 2, flexWrap: 'wrap', justifyContent: 'center', maxWidth: 70 }} aria-label={`${n} ქულა`}>{Array.from({ length: target }, (_, i) => <Pip key={i} lit={i < n} size={size - 3} />)}</span>;
  return <span className="font-display font-black" style={{ fontSize: size + 6, color: C.gold }} aria-label={`${n} ქულა`}>{n}</span>;
}

/** Who is guarding, and how many points each side has: along the top of a match. A shout floats up from the face it came from. */
function Chips({ room, hud, meId, emotes }: { room: BxState; hud: HudInfo | null; meId: string; emotes: EmoteEntry[] }) {
  useTick(1000);
  const now = Date.now();
  const duo = room.mode === 'duo';
  const players = [...room.players].sort((a, b) => a.seat - b.seat);
  const scores = hud?.scores ?? room.wins;
  return (
    <div className="flex flex-shrink-0 justify-center" style={{ gap: 5, padding: '2px 8px 4px' }} aria-label="ქულები">
      {players.map(p => {
        const alive = !p.left && (hud?.alive[p.seat] ?? true);
        const shout = emotes.filter(e => e.u === p.userId && now - e.at < 2800).slice(-1)[0];
        const mine = p.userId === meId;
        const tc = duo ? TEAM_COLOR[p.team] ?? C.line : null;
        const pts = scores[p.team] ?? 0;
        return (
          <div key={p.userId} className="relative flex flex-col items-center" data-testid={`bx-chip-${p.seat}`} style={{
            flex: '1 1 0', maxWidth: 96, minWidth: 0, padding: '3px 4px 4px', borderRadius: 14, opacity: alive ? 1 : 0.5,
            background: mine ? 'rgba(165,139,255,0.26)' : 'rgba(255,255,255,0.1)', border: `1.5px solid ${tc ?? (mine ? 'rgba(165,139,255,0.9)' : C.line)}`,
          }}>
            <Rider char={p.char} size={42} dim={!alive} />
            <span className="font-display font-black truncate" style={{ fontSize: 10.5, maxWidth: '100%', lineHeight: 1.15, color: CHAR_COLOR[p.char] }}>{CHAR_NAMES[p.char]}{p.bot ? ' 🤖' : ''}</span>
            <span className="font-display font-black" data-testid={`bx-score-${p.seat}`} style={{ fontSize: 20, lineHeight: 1, color: '#fff', textShadow: '0 2px 0 rgba(0,0,0,.35)' }}>{pts}</span>
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -6, fontSize: 24, transform: 'translateX(-50%)', animation: 'bxShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </div>
        );
      })}
      <style>{'@keyframes bxShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}'}</style>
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
    <div className="absolute flex items-center" style={{ right: 8, top: 10, gap: 6, flexDirection: 'row-reverse' }}>
      <button onClick={() => setOpen(o => !o)} aria-label="რეაქციები" aria-expanded={open} className="active:scale-90 transition-transform"
        style={{ width: 40, height: 40, borderRadius: 20, fontSize: 20, lineHeight: 1, background: 'rgba(6,28,70,0.88)', border: `1px solid ${C.line}` }}>{open ? '✕' : '😀'}</button>
      {open && bar}
    </div>
  );
}

// ── The lobby ───────────────────────────────────────────────────────────────────

function SeatRow({ p, room, meId, onPick, onRemoveBot, onTeam, isHost }: {
  p: BxPlayerPub; room: BxState; meId: string; onPick: (p: BxPlayerPub) => void; onRemoveBot: (id: string) => void; onTeam: (t: number) => void; isHost: boolean;
}) {
  const mine = p.userId === meId;
  const duo = room.mode === 'duo';
  return (
    <Card tone={mine ? 'me' : undefined} style={{ padding: '8px 10px', opacity: p.connected ? 1 : 0.5 }}>
      <div className="flex items-center" style={{ gap: 10 }} data-testid={`bx-seat-${p.seat}`}>
        <button onClick={() => { if (!p.bot) onPick(p); }} className="flex-shrink-0 active:scale-95 transition-transform" aria-label={p.nickname} style={{ width: 62 }}>
          <Rider char={p.char} size={62} />
        </button>
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold flex items-center" style={{ fontSize: 14.5, margin: 0, gap: 6 }}>
            {!p.bot && <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={22} />}
            <span className="truncate">{p.bot ? 'ბოტი' : <TableName userId={p.userId} name={p.nickname} />}</span>
            {p.userId === room.hostId && <CrownIcon size={14} />}
            {mine && <span className="font-mono" style={{ fontSize: 10, color: C.aqua }}>შენ</span>}
          </p>
          <p className="font-display font-black" style={{ fontSize: 13, margin: '1px 0 0', color: CHAR_COLOR[p.char] }}>{CHAR_NAMES[p.char]}</p>
          <p className="font-mono truncate" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{CHAR_MOUNT[p.char]}</p>
        </div>
        <div className="flex flex-col items-end flex-shrink-0" style={{ gap: 6 }}>
          {duo && (
            <div className="flex" style={{ gap: 4 }}>
              {[0, 1].map(t => (
                <button key={t} onClick={() => { if (mine) onTeam(t); }} disabled={!mine} aria-label={TEAM_NAME[t]} aria-pressed={p.team === t} data-testid={`bx-team-${t}`}
                  style={{ width: 30, height: 30, borderRadius: 15, background: p.team === t ? TEAM_COLOR[t] : 'rgba(255,255,255,0.08)', border: `2px solid ${p.team === t ? '#fff' : 'rgba(255,255,255,0.25)'}`, opacity: mine || p.team === t ? 1 : 0.35, fontSize: 11, color: '#04142f', fontWeight: 900 }}>
                  {t + 1}
                </button>
              ))}
            </div>
          )}
          {p.bot && isHost && (
            <button onClick={() => onRemoveBot(p.userId)} aria-label="ბოტის გაშვება" className="font-mono" style={{ fontSize: 11, color: C.red, padding: '4px 8px', borderRadius: 10, border: `1px solid rgba(255,93,108,.45)` }}>✕ ბოტი</button>
          )}
        </div>
      </div>
    </Card>
  );
}

/** The four riders to choose from: a taken one shows who has it. */
function Picker({ room, me, onPick }: { room: BxState; me: BxPlayerPub | undefined; onPick: (c: CharId) => void }) {
  return (
    <div>
      <Label>აირჩიე შენი მხედარი</Label>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }} data-testid="bx-picker">
        {CHARS.map(c => {
          const holder = room.players.find(p => p.char === c && !p.left);
          const mineNow = holder?.userId === me?.userId;
          const locked = !!holder && !mineNow && !holder.bot;
          return (
            <button key={c} onClick={() => { if (!mineNow) onPick(c); }} disabled={locked} data-testid={`bx-pick-${c}`} aria-pressed={mineNow}
              className="flex flex-col items-center active:scale-95 transition-transform"
              style={{ padding: '6px 2px 5px', borderRadius: 14, background: mineNow ? 'rgba(52,224,207,0.22)' : 'rgba(255,255,255,0.08)', border: `2px solid ${mineNow ? C.aqua : 'rgba(255,255,255,0.18)'}`, minWidth: 0 }}>
              <Rider char={c} size={72} dim={locked} />
              <span className="font-display font-black" style={{ fontSize: 12, color: locked ? C.mute : CHAR_COLOR[c] }}>{CHAR_NAMES[c]}</span>
              <span className="font-mono truncate" style={{ fontSize: 9.5, color: C.mute, maxWidth: '100%' }}>{locked ? <TableName userId={holder!.userId} name={holder!.nickname} /> : holder?.bot ? 'ბოტთან' : mineNow ? '✓ შენია' : 'თავისუფალია'}</span>
            </button>
          );
        })}
      </div>
      {me && <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '6px 2px 0' }}>⚡ <b style={{ color: CHAR_COLOR[me.char] }}>{TRICKS[me.char].name}</b> — {TRICKS[me.char].sub}</p>}
    </div>
  );
}

// ── Results ─────────────────────────────────────────────────────────────────────

function Results({ room, results, meId, onPick }: { room: BxState; results: BxResult[]; meId: string; onPick: (r: BxResult) => void }) {
  const winners = results.filter(r => r.won);
  const duo = room.mode === 'duo';
  const me = results.find(r => r.userId === meId);
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <div className="flex justify-center" style={{ marginBottom: 2, animation: 'bxSpin 3s ease-in-out infinite' }}><Trophy size={46} /></div>
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.gold }}>
          {winners.length ? (duo ? 'გუნდი იმარჯვებს!' : 'მატჩის გამარჯვებული!') : 'მატჩი დასრულდა'}
        </p>
        <div className="flex justify-center items-end" style={{ gap: 6, marginTop: 4 }}>
          {winners.map(w => (
            <div key={w.userId} className="flex flex-col items-center" style={{ width: 118, animation: 'bxDance .7s ease-in-out infinite alternate' }}>
              <Rider char={w.char} size={104} />
              <span className="font-display font-black" style={{ fontSize: 15, color: CHAR_COLOR[w.char] }}>{CHAR_NAMES[w.char]}</span>
              <span className="font-mono truncate" style={{ fontSize: 11, color: C.ink, maxWidth: 116 }}>{w.bot ? 'ბოტი' : <TableName userId={w.userId} name={w.nickname} />}</span>
            </div>
          ))}
        </div>
        {me && <p className="font-display font-bold" style={{ fontSize: 13, margin: '8px 0 0', color: me.won ? C.gold : C.mute }}>{me.won ? '🏆 გამარჯვებული ხარ!' : `${me.rank}-ე ადგილი`}</p>}
      </Card>
      {results.map(r => (
        <button key={r.userId} onClick={() => { if (!r.bot) onPick(r); }} className="text-left active:scale-[0.99] transition-transform">
          <Card tone={r.userId === meId ? 'me' : r.won ? 'gold' : undefined} style={{ padding: '6px 10px' }}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <span className="font-display font-black" style={{ fontSize: 17, width: 20, textAlign: 'center', color: r.rank === 1 ? C.gold : C.mute }}>{r.rank}</span>
              <span className="relative inline-block" style={!r.won ? { animation: 'bxFlop 2.4s ease-in-out infinite' } : undefined}>
                <Rider char={r.char} size={48} />
                {!r.won && <span aria-hidden className="absolute" style={{ right: -4, top: -6, fontSize: 14 }}>💫</span>}
              </span>
              <div className="flex-1 min-w-0">
                <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{r.bot ? `${CHAR_NAMES[r.char]} 🤖` : <TableName userId={r.userId} name={r.nickname} />}{r.left ? ' · გავიდა' : ''}</p>
                <p className="font-display font-black" style={{ fontSize: 12, margin: 0, color: CHAR_COLOR[r.char] }}>{CHAR_NAMES[r.char]}{duo ? ` · ${TEAM_NAME[r.team] ?? ''}` : ''}</p>
              </div>
              <span className="font-display font-black" style={{ fontSize: 22, color: r.won ? C.gold : '#fff', minWidth: 28, textAlign: 'right' }}>{r.wins}</span>
            </div>
          </Card>
        </button>
      ))}
      <style>{'@keyframes bxDance{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-12px) rotate(6deg)}}@keyframes bxFlop{0%,100%{transform:rotate(0)}30%{transform:rotate(-14deg) translateY(2px)}60%{transform:rotate(10deg)}}@keyframes bxSpin{0%,100%{transform:rotate(-8deg) scale(1)}50%{transform:rotate(8deg) scale(1.1)}}'}</style>
    </div>
  );
}

// ── The room ────────────────────────────────────────────────────────────────────

/**
 * `hidden` is the room put aside (see store/gameDockStore.ts): the voice goes on, the screens are not drawn, and all that
 * is left of it is the strip across the top of the app.
 */
export function RoomScreen({ onLeft, hidden, sound }: { onLeft: () => void; hidden: boolean; sound: BxSound }) {
  const room = useBxStore(s => s.room);
  const emotes = useBxStore(s => s.emotes);
  const nudgedBy = useBxStore(s => s.nudgedBy);
  const error = useBxStore(s => s.error);
  const { leaveRoom, start, rematch, emote, act, measure, clearError, nudge, kick, transferHost } = useBxStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [hud, setHud] = useState<HudInfo | null>(null);
  const hudRef = useRef<HudInfo | null>(null);

  // Voice for the whole stay: in the lobby they talk, in the round they shout, on the result they gloat. Somebody who is
  // only watching hears all of it and is never heard: the server gives them a token that cannot publish at all.
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `bx_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });

  const status = room?.status;
  // The way to the server and back, measured once a match begins and every so often during it: the bumper is shown that far ahead.
  useEffect(() => {
    if (status !== 'round') return undefined;
    void measure();
    const t = setInterval(() => { void measure(); }, 4000);
    return () => clearInterval(t);
  }, [status, measure]);
  useEffect(() => { if (status === 'results' && !amSpectator) { const me = room?.results?.find(r => r.userId === meId); if (me?.won) sound.audio.champion(); } }, [status]); // eslint-disable-line react-hooks/exhaustive-deps
  // A match begins while the room is put aside: the arena does not wait, so neither does the screen.
  useEffect(() => {
    if (status === 'round' && !amSpectator && useGameDock.getState().minimized) { useGameDock.getState().setMinimized(false); sound.audio.beep(); }
  }, [status, amSpectator, sound.audio]);

  const seats = useMemo(() => () => seatsOf(useBxStore.getState().room), []);
  const mySeat = useMemo(() => () => { const r = useBxStore.getState().room; return r && !r.amSpectator ? r.mySeat : -1; }, []);
  const duo = useMemo(() => () => useBxStore.getState().room?.mode === 'duo', []);
  const chars = useMemo(() => (): [CharId | undefined, CharId | undefined] => { const r = useBxStore.getState().room; return [r && !r.amSpectator ? r.players.find(p => p.seat === r.mySeat)?.char : undefined, undefined]; }, []);

  const leave = async () => { await leaveRoom(); onLeft(); };
  const shout = (e: string) => { emote(e); sound.audio.emote(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const me = room.players.find(p => p.userId === meId);
  const canPlay = !amSpectator;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  // Put aside: only the strip across the top of the app is left.
  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : '● თამაში მიდის');
    return (
      <RoomPill icon="⚽" status={text} tone={TONE} label="ყინულის ბიძგთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      <TableDock prefix="bx" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} accent={ACCENT} />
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
    const taken = room.players.length;
    const free = room.maxPlayers - taken;
    return withExit(
      <Shell title={room.mode === 'duo' ? 'ოთახი — დუო' : 'ოთახი'} sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}<SoundSwitches s={sound} /></>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
              className="font-mono font-bold mx-auto block" data-testid="bx-room-code" style={{ fontSize: 34, letterSpacing: 10, color: C.aqua }}>{room.code}</button>
            <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
            {/* Whoever is online comes first, in green; the code goes with the invitation. Nothing to invite to when the room is full, and a watcher has no code to give. */}
            {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="bx" code={room.code} /></div>}

            {/* the kind of room: everybody for themself, or two teams */}
            <div className="flex" style={{ gap: 6, padding: 4, borderRadius: 16, background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }} role="group" aria-label="რეჟიმი">
              {(['solo', 'duo'] as BxMode[]).map(m => (
                <button key={m} onClick={() => { if (isHost && room.mode !== m) void act('mode', { mode: m }); }} disabled={!isHost && room.mode !== m} aria-pressed={room.mode === m} data-testid={`bx-mode-${m}`}
                  className="flex-1 font-display font-bold" style={{ height: 40, borderRadius: 12, fontSize: 13, color: room.mode === m ? '#04142f' : C.ink, background: room.mode === m ? 'linear-gradient(135deg,#34e0cf,#4cc4ff)' : 'transparent', opacity: !isHost && room.mode !== m ? 0.4 : 1 }}>
                  {m === 'solo' ? '👤 ყველა თავისთვის' : '👥 დუო — ორ გუნდად'}
                </button>
              ))}
            </div>
            {room.mode === 'duo' && <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-4px 0 0' }}>ორი გუნდი ორ-ორი მოთამაშით (ან 1 და 1). ნომერზე დააჭირე — გუნდს შეცვლი: 1 — ლურჯი, 2 — წითელი.</p>}

            {/* how far the match goes, and where: the host's to choose */}
            <div data-testid="bx-target">
              <Label>სადამდე თამაშობთ</Label>
              <div className="flex" style={{ gap: 6 }}>
                {TARGETS.map(t => (
                  <button key={t} onClick={() => { if (isHost && room.target !== t) void act('target', { target: t }); }} disabled={!isHost && room.target !== t} aria-pressed={room.target === t} data-testid={`bx-target-${t}`}
                    className="flex-1 font-display font-black" style={{ height: 40, borderRadius: 12, fontSize: 15, color: room.target === t ? '#1a0f4a' : C.ink, background: room.target === t ? 'linear-gradient(135deg,#ffd24a,#ff9f1c)' : 'rgba(255,255,255,0.08)', border: `1px solid ${room.target === t ? '#ffd24a' : C.line}`, opacity: !isHost && room.target !== t ? 0.4 : 1 }}>{t}</button>
                ))}
              </div>
              <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '4px 0 0' }}>პირველი, ვინც {room.target} ქულას აიღებს, იმარჯვებს{!isHost ? ' · ჰოსტი ირჩევს' : ''}</p>
            </div>
            <div data-testid="bx-arenas">
              <Label>არენა</Label>
              <div className="grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                {ARENAS.map(a => (
                  <button key={a} onClick={() => { if (isHost && room.arena !== a) void act('arena', { arena: a }); }} disabled={!isHost && room.arena !== a} aria-pressed={room.arena === a} data-testid={`bx-arena-${a}`}
                    className="font-display font-bold" style={{ padding: '8px 4px', borderRadius: 12, fontSize: 12.5, color: C.ink, background: room.arena === a ? 'rgba(165,139,255,0.3)' : 'rgba(255,255,255,0.08)', border: `1.5px solid ${room.arena === a ? ACCENT : C.line}`, opacity: !isHost && room.arena !== a ? 0.4 : 1 }}>{ARENA_NAMES[a]}</button>
                ))}
              </div>
              <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '4px 0 0' }}>{ARENA_SUB[room.arena]}</p>
            </div>

            <div className="flex flex-col" style={{ gap: 8 }}>
              {[...room.players].sort((a, b) => a.seat - b.seat).map(p => (
                <SeatRow key={p.userId} p={p} room={room} meId={meId} isHost={isHost}
                  onPick={pickPlayer} onRemoveBot={id => { void act('remove_bot', { botId: id }); }} onTeam={t => { void act('team', { team: t }); }} />
              ))}
              {Array.from({ length: Math.max(0, free) }, (_, i) => (
                <div key={`empty-${i}`} className="flex items-center justify-between" style={{ padding: '10px 12px', borderRadius: 16, fontSize: 12, color: C.mute, border: `1px dashed ${C.line}` }}>
                  <span className="font-mono">თავისუფალი ადგილი</span>
                  {isHost && i === 0 && (
                    <button onClick={() => { void act('add_bot'); }} data-testid="bx-add-bot" className="font-display font-bold" style={{ height: 34, padding: '0 12px', borderRadius: 12, fontSize: 12.5, color: C.gold, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.5)' }}>🤖 ბოტის დამატება</button>
                  )}
                </div>
              ))}
              <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{taken}/{room.maxPlayers} · {room.target} ქულამდე · {ARENA_NAMES[room.arena]}</p>
            </div>

            {!amSpectator && <Picker room={room} me={me} onPick={c => { sound.unlock(); void act('pick', { char: c }); }} />}
            {!amSpectator && <EmoteDock onShout={shout} />}
            {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
              : isHost
                ? <BigButton tone="sun" onClick={() => { sound.unlock(); void start(); }} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>▶ დაწყება — {taken} მოთამაშე</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
          </div>
        </div>
      </Shell>,
    );
  }

  // ── The results ───────────────────────────────────────────────────────────
  if (room.status === 'results' && room.results) {
    return withExit(
      <Shell title="შედეგი" sub={`${room.target} ქულამდე`} onClose={() => setExit(true)} back="door" right={<>{eye}<SoundSwitches s={sound} /></>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} results={room.results} meId={meId} onPick={r => pickPlayer(r)} />
            {!amSpectator && <EmoteDock onShout={shout} />}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ მატჩს…</p>
              : isHost
                ? <BigButton tone="sun" onClick={() => { void rematch(); }}>⚽ ახალი მატჩი</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ მატჩს…</p>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  // ── A match: the arena, with the points along the top ─────────────────────
  return (
    <>
      <div className="flex flex-col h-full min-h-0" data-testid="bx-round">
        <div className="flex items-center flex-wrap flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
          <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
          <div className="flex-1 min-w-[6rem] text-center">
            <p className="font-display font-black" data-testid="bx-goal" style={{ fontSize: 17, lineHeight: 1.05, margin: 0, color: hud?.sudden ? '#ff8a7a' : '#fff', textShadow: '0 2px 0 rgba(0,0,0,.35)' }}>
              {hud?.sudden ? '⚡ ოქროს გოლი' : `🎯 ${room.target} ქულა`}
            </p>
            <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{amSpectator ? '👁 უყურებ · ' : ''}{ARENA_NAMES[room.arena]}{room.mode === 'duo' ? ' · დუო' : ''}{hud && hud.balls > 0 ? ` · ${hud.balls} ბურთი` : ''}</p>
          </div>
          {eye}
          <SoundSwitches s={sound} />
        </div>
        <Chips room={room} hud={hud} meId={meId} emotes={emotes} />
        <BxArena source={bxPipe} seats={seats} mySeat={mySeat} audio={sound.audio} role={amSpectator ? 'watch' : 'play'} duo={duo} chars={chars}
          subscribe={bxEvents.on}
          onHud={h => { hudRef.current = h; setHud(h); }}
          onStick={x => bxPipe.setStick(x)} onPress={k => bxPipe.press(k)} onTick={() => bxPipe.tick()}>
          {!amSpectator && <EmoteDock floating onShout={shout} />}
          {voiceOn && !amSpectator && (
            <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი"
              className="absolute disabled:opacity-40" style={{ left: 8, top: 10, width: 40, height: 40, borderRadius: 20, fontSize: 18, background: lk.micEnabled ? 'rgba(34,211,107,0.92)' : 'rgba(6,28,70,0.88)', border: `1px solid ${C.line}` }}>
              {lk.micEnabled ? '🎙' : '🔇'}
            </button>
          )}
        </BxArena>
      </div>
      {layer}
      {exit && (
        <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)}
          onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }}
          onLeave={() => { setExit(false); void leave(); }} />
      )}
    </>
  );
}
