import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TableName } from '@/components/ui/tableUi';
import { SFX } from '@/lib/audioEngine';
import { socket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useYavelaStore, watchPos, isWatching } from '@/store/yavelaStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { EyeIcon } from '@/components/alias/EyeIcon';
import { ExitMenu, RoomPill, YAVELA_TONE } from '@/components/ui/RoomDoor';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import type { YState, YResult, YLiveRow, YWatchItem } from '@/types/yavela';
import { Rain, LIVES, ARENA_W } from './yavelaSchedule';
import { YavelaArena, type ArenaResult } from './YavelaArena';
import { SpeechOverlay, lineFor, useSpeech } from './yavelaSpeech';
import { LINES, pick } from './yavelaLines';
import { Bubble, BigButton, Figure, Haul, RankStar, Shell, C } from './yavelaUi';
import { PrivateToggle } from '@/components/ui/TablePrivacy';

/**
 * ყაველას თავგადასავალი — the rooms: finding one, waiting in one, playing the same rain as
 * everyone else in it, and seeing who is more Yavela.
 */

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, watchList, fetchWatchList, createRoom, joinRoom, spectateRoom, busy, error, clearError, notice, clearNotice } = useYavelaStore();
  const [mode, setMode] = useState<'choose' | 'play' | 'watch'>('choose');
  const [code, setCode] = useState('');
  useEffect(() => {
    clearError();
    if (mode === 'play') {
      void fetchList();
      const iv = setInterval(() => { void fetchList(); }, 5000);
      return () => clearInterval(iv);
    }
    if (mode === 'watch') {
      void fetchWatchList();
      const iv = setInterval(() => { void fetchWatchList(); }, 4000);
      return () => clearInterval(iv);
    }
    return undefined;
  }, [mode, fetchList, fetchWatchList, clearError]);
  const join = (c: string) => { if (c.trim()) void joinRoom(c.trim().toUpperCase(), nickname); };
  const watch = (c: string) => { if (c.trim()) void spectateRoom(c.trim().toUpperCase(), nickname); };
  const codeBox = (go: (c: string) => void, label: string) => (
    <div className="flex" style={{ gap: 8 }}>
      <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') go(code); }}
        placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters"
        className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: 'transparent', border: `1px solid ${C.line}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
      <button onClick={() => go(code)} disabled={!code.trim() || busy} className="font-display font-bold disabled:opacity-40"
        style={{ height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14, color: C.blue, background: 'rgba(61,139,255,0.12)', border: '1px solid rgba(61,139,255,0.5)' }}>{label}</button>
    </div>
  );
  const goBack = () => { if (mode === 'choose') onBack(); else { setMode('choose'); setCode(''); clearError(); } };

  return (
    <Shell title="ონლაინი" sub={mode === 'watch' ? 'უყურე და მოუსმინე' : 'ერთსა და იმავე წვიმაში · ხმით'} onClose={goBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          {notice === 'closed' && (
            <p className="font-mono text-center" role="alert" onClick={clearNotice} style={{ fontSize: 12.5, color: C.gold, margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.1)', border: '1px solid rgba(255,210,74,0.35)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}

          {mode === 'choose' && (
            <div className="flex flex-col" style={{ gap: 12, paddingTop: 4 }}>
              <button onClick={() => setMode('play')} className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: 'linear-gradient(135deg,#3d8bff,#6a5cff)', color: '#fff' }}>
                <span style={{ display: 'block', fontSize: 30, lineHeight: 1, marginBottom: 6 }}>🎮</span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>თამაში</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, color: 'rgba(255,255,255,0.78)' }}>შექმენი ან შეუერთდი</span>
              </button>
              <button onClick={() => setMode('watch')} className="w-full text-center active:scale-[0.98] transition-transform"
                style={{ padding: '22px 12px', borderRadius: 20, background: C.panel, border: '1px solid rgba(61,139,255,0.5)', color: C.ink }}>
                <span style={{ display: 'flex', justifyContent: 'center', marginBottom: 6 }}><EyeIcon size={30} color={C.blue} /></span>
                <span className="font-display font-bold" style={{ display: 'block', fontSize: 18 }}>ყურება</span>
                <span className="font-mono" style={{ display: 'block', fontSize: 11, marginTop: 2, color: C.mute }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</span>
              </button>
            </div>
          )}

          {mode === 'play' && (<>
            <PrivateToggle />
            <BigButton tone="blue" onClick={() => { void createRoom(nickname); }} disabled={busy}>＋ ოთახის შექმნა</BigButton>
            {codeBox(join, 'შესვლა')}
            {error && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            <div>
              <p className="font-mono uppercase" style={{ fontSize: 11, letterSpacing: 2, color: C.mute, margin: '4px 0 8px' }}>ღია ოთახები</p>
              {list.length === 0
                ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, padding: '18px 0' }}>ახლა ღია ოთახი არ არის. შექმენი და მეგობრებს კოდი გაუგზავნე.</p>
                : list.map(m => (
                  <div key={m.id} className="flex items-center" style={{ gap: 10, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: '10px 12px', marginBottom: 8 }}>
                    <div className="flex-1 min-w-0">
                      <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{m.hostName}</p>
                      <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{m.code} · {m.playerCount}/{m.maxPlayers}</p>
                    </div>
                    <button onClick={() => join(m.code)} disabled={busy} className="font-display font-bold"
                      style={{ height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.blue, background: 'rgba(61,139,255,0.12)', border: '1px solid rgba(61,139,255,0.5)' }}>შესვლა</button>
                  </div>
                ))}
            </div>
          </>)}

          {mode === 'watch' && (<>
            <div className="flex items-center" style={{ gap: 8 }}>
              <EyeIcon size={18} color={C.blue} />
              <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>უყურე და მოუსმინე — შენი ხმა არავის ესმის</p>
            </div>
            {codeBox(watch, 'ყურება')}
            {error && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            <div>
              <p className="font-mono uppercase" style={{ fontSize: 11, letterSpacing: 2, color: C.mute, margin: '4px 0 8px' }}>საყურებელი ოთახები</p>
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

const STATUS_LABEL: Record<YWatchItem['status'], { text: string; color: string }> = {
  lobby: { text: 'ლობი', color: C.mute }, round: { text: '● მიმდინარეობს', color: C.green }, results: { text: 'შედეგი', color: C.gold },
};

function WatchRow({ item, busy, onWatch }: { item: YWatchItem; busy: boolean; onWatch: () => void }) {
  const st = STATUS_LABEL[item.status];
  return (
    <div className="flex items-center" style={{ gap: 10, background: C.panel, border: `1px solid ${C.line}`, borderRadius: 14, padding: '10px 12px', marginBottom: 8 }}>
      <div className="flex-1 min-w-0">
        <p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}>{item.hostName}</p>
        <p className="font-mono truncate" style={{ fontSize: 11, margin: 0, color: C.mute }}>{item.names.join(' · ')}</p>
        <div className="flex items-center flex-wrap" style={{ gap: 8, marginTop: 2 }}>
          <span className="font-mono" style={{ fontSize: 11, color: C.mute, letterSpacing: 2 }}>{item.code}</span>
          <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{item.playerCount}/{item.maxPlayers}</span>
          <span className="font-mono" style={{ fontSize: 11, color: st.color }}>{st.text}</span>
          {item.spectatorCount > 0 && <span className="inline-flex items-center font-mono" style={{ gap: 3, fontSize: 11, color: C.mute }}><EyeIcon size={11} color={C.mute} />{item.spectatorCount}</span>}
        </div>
      </div>
      <button onClick={onWatch} disabled={busy} className="font-display font-bold"
        style={{ height: 36, padding: '0 14px', borderRadius: 12, fontSize: 13, color: C.blue, background: 'rgba(61,139,255,0.12)', border: '1px solid rgba(61,139,255,0.5)' }}>ყურება</button>
    </div>
  );
}

// ── The standings strip ─────────────────────────────────────────────────────────

function hearts(hits: number): string { return '♥'.repeat(Math.max(0, LIVES - hits)) + '♡'.repeat(Math.min(LIVES, hits)); }

/** How everybody is doing, as it happens: the top of the room, and always the viewer. */
function Standings({ room, live, meId }: { room: YState; live: YLiveRow[]; meId: string }) {
  const rows = room.players
    .map(p => { const l = live.find(x => x.userId === p.userId); return { p, points: l?.points ?? 0, hits: l?.hits ?? 0, finished: l?.finished ?? false }; })
    .sort((a, b) => b.points - a.points);
  const top = rows.slice(0, 4);
  const mine = rows.find(r => r.p.userId === meId);
  const shown = mine && !top.includes(mine) ? [...top.slice(0, 3), mine] : top;
  if (rows.length < 2) return null;
  return (
    <div className="flex flex-shrink-0 overflow-x-auto" style={{ gap: 6, padding: '0 12px 6px', scrollbarWidth: 'none' }} aria-label="ქულები">
      {shown.map(r => (
        <div key={r.p.userId} className="flex items-center flex-shrink-0" style={{
          gap: 4, padding: '3px 7px 3px 3px', borderRadius: 999, background: r.p.userId === meId ? 'rgba(61,139,255,0.22)' : 'rgba(255,255,255,0.06)',
          border: `1px solid ${r.p.userId === meId ? 'rgba(61,139,255,0.6)' : C.line}`, opacity: r.finished ? 0.6 : 1,
        }}>
          <span className="font-mono" style={{ fontSize: 10, color: C.mute, width: 9, textAlign: 'center' }}>{rows.indexOf(r) + 1}</span>
          <PlayerAvatar name={r.p.nickname} avatar={r.p.avatar} avatarUrl={r.p.avatarUrl} frame={r.p.frame} size={18} />
          <span className="font-display font-bold" style={{ fontSize: 11.5, maxWidth: 46, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><TableName userId={r.p.userId} name={r.p.nickname} /></span>
          <span className="font-display font-black" style={{ fontSize: 12.5, color: C.gold }}>{r.points}</span>
          <span style={{ fontSize: 9, color: C.red, letterSpacing: 0 }}>{hearts(r.hits)}</span>
        </div>
      ))}
    </div>
  );
}

// ── Results ─────────────────────────────────────────────────────────────────────

function Results({ results, meId }: { results: YResult[]; meId: string }) {
  const me = results.find(r => r.userId === meId);
  const winner = results.find(r => r.won);
  const line = useMemo(() => (me?.won ? pick(LINES.won) : pick(LINES.lost)), [me?.won]);
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <div className="flex flex-col items-center" style={{ gap: 8 }}>
        <Bubble style={{ maxWidth: 310 }}>{line}</Bubble>
        <Figure mood={me?.won ? 'hurt' : winner ? 'cheer' : 'idle'} height={120} />
      </div>
      {results.map(r => (
        <div key={r.userId} className="flex items-center" style={{
          gap: 10, padding: '10px 12px', borderRadius: 16, background: r.userId === meId ? 'rgba(61,139,255,0.14)' : C.panel,
          border: `1px solid ${r.won ? 'rgba(255,210,74,0.7)' : r.userId === meId ? 'rgba(61,139,255,0.55)' : C.line}`,
        }}>
          <span className="font-display font-black" style={{ fontSize: 18, width: 22, textAlign: 'center', color: r.rank === 1 ? C.gold : C.mute }}>{r.rank}</span>
          <PlayerAvatar name={r.nickname} avatar={r.avatar} avatarUrl={r.avatarUrl} frame={r.frame} size={34} />
          <div className="flex-1 min-w-0">
            <p className="flex items-center font-display font-bold" style={{ fontSize: 14, margin: 0, gap: 6 }}>
              <span className="truncate"><TableName userId={r.userId} name={r.nickname} /></span>
              <RankStar rounds={r.rounds + 1} size={16} />
              {r.won && <span style={{ fontSize: 13 }} title="თასი">🏆</span>}
            </p>
            <Haul counts={r.counts} size={18} />
          </div>
          <span className="font-display font-black" style={{ fontSize: 22, color: C.gold }}>{r.points}</span>
        </div>
      ))}
    </div>
  );
}

// ── Who is watching ─────────────────────────────────────────────────────────────

/** The eye and how many are looking: shown to everybody in the room, the players above all. Tap for who. */
function WatchersChip({ room }: { room: YState }) {
  const [open, setOpen] = useState(false);
  if (room.spectators.length === 0) return null;
  return (
    <div className="relative flex-shrink-0">
      <button onClick={() => setOpen(o => !o)} aria-label={`მაყურებლები: ${room.spectators.length}`} className="flex items-center active:scale-95 transition-transform"
        style={{ gap: 6, height: 32, padding: '0 10px', borderRadius: 999, background: 'rgba(61,139,255,0.12)', border: '1px solid rgba(61,139,255,0.4)' }}>
        <EyeIcon size={15} color={C.blue} />
        <span className="font-mono" style={{ fontSize: 12, color: C.ink }}>{room.spectators.length}</span>
      </button>
      {open && (
        <div className="absolute z-30" style={{ right: 0, top: 38, width: 220, maxHeight: 240, overflowY: 'auto', borderRadius: 14, padding: 8, background: '#101634', border: `1px solid ${C.line}`, boxShadow: '0 10px 30px rgba(0,0,0,0.5)' }}>
          <p className="font-mono" style={{ fontSize: 10.5, color: C.mute, margin: '2px 4px 6px' }}>უყურებენ და უსმენენ — თქვენ მათ ვერ გაიგებთ</p>
          {room.spectators.map(w => (
            <div key={w.userId} className="flex items-center" style={{ gap: 8, padding: '5px 6px' }}>
              <PlayerAvatar name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={22} />
              <span className="font-display font-bold truncate" style={{ fontSize: 12.5 }}><TableName userId={w.userId} name={w.nickname} /></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** For somebody watching a round: every player, how they are doing, and a tap to watch another. */
function WatchStrip({ room, live, target, onPick }: { room: YState; live: YLiveRow[]; target: string | null; onPick: (id: string) => void }) {
  return (
    <div className="flex flex-shrink-0 overflow-x-auto" style={{ gap: 6, padding: '0 12px 6px', scrollbarWidth: 'none' }} aria-label="მოთამაშეები">
      {room.players.map(p => {
        const l = live.find(x => x.userId === p.userId);
        const on = p.userId === target;
        return (
          <button key={p.userId} onClick={() => onPick(p.userId)} aria-pressed={on} className="flex items-center flex-shrink-0 active:scale-95 transition-transform" style={{
            gap: 4, padding: '3px 8px 3px 3px', borderRadius: 999, background: on ? 'rgba(61,139,255,0.26)' : 'rgba(255,255,255,0.06)',
            border: `1px solid ${on ? 'rgba(61,139,255,0.8)' : C.line}`, opacity: l?.finished ? 0.6 : 1,
          }}>
            <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={20} />
            <span className="font-display font-bold" style={{ fontSize: 11.5, maxWidth: 62, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: C.ink }}><TableName userId={p.userId} name={p.nickname} /></span>
            <span className="font-display font-black" style={{ fontSize: 12.5, color: C.gold }}>{l?.points ?? 0}</span>
            <span style={{ fontSize: 9, color: C.red, letterSpacing: 0 }}>{hearts(l?.hits ?? 0)}</span>
          </button>
        );
      })}
    </div>
  );
}

// ── The room ────────────────────────────────────────────────────────────────────

/**
 * `hidden` is the room put aside (see store/gameDockStore.ts): the voice goes on, the screens are not
 * drawn, and all that is left of it is the strip across the top of the app.
 */
export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useYavelaStore(s => s.room);
  const offset = useYavelaStore(s => s.offset);
  const live = useYavelaStore(s => s.live);
  const { leaveRoom, startRound, rematch, report, sendPos, error, clearError } = useYavelaStore();
  const profile = useAuthStore(s => s.profile);
  const meId = profile?.id ?? (socket as any).id ?? '';
  const amSpectator = isWatching(room, meId);
  const { line, say } = useSpeech();
  const [confirm, setConfirm] = useState(false);
  const [exit, setExit] = useState(false);
  const [follow, setFollow] = useState<string | null>(null);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Voice for the whole stay: in the lobby they talk, in the round they shout, on the result they gloat.
  // Somebody who is only watching hears all of it and is never heard: the server gives them a token that
  // cannot publish at all (see yavelaVoiceRights), and the microphone stays locked.
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `yavela_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });

  const key = room ? `${room.id}:${room.round}` : '';
  // What this round's clock was, fixed the first time it is seen: a later state must not move it under the player.
  const frozen = useRef<{ key: string; offset: number; late: boolean } | null>(null);
  if (room && room.status === 'round' && frozen.current?.key !== key) {
    frozen.current = { key, offset, late: Date.now() + offset > (room.startAt ?? 0) + 3000 };
  }
  const clock = useCallback(() => Date.now() + (frozen.current?.offset ?? 0) - (room?.startAt ?? 0), [room?.startAt]);
  const rain = useMemo(() => (room?.seed != null ? new Rain(room.seed) : null), [room?.seed]);

  // The result is what we hold now: ask again when it arrives.
  const status = room?.status;
  useEffect(() => { if (status === 'results') void useYavelaStore.getState().fetchMe(); }, [status]);
  useEffect(() => { if (status === 'results' && !amSpectator) SFX.gameOver(); }, [status, amSpectator]);

  // A round begins while the room is put aside: the rain does not wait, so neither does the screen.
  useEffect(() => {
    if (status === 'round' && !amSpectator && useGameDock.getState().minimized) { useGameDock.getState().setMinimized(false); SFX.join(); }
  }, [status, room?.round, amSpectator]);

  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const mineLive = live.find(l => l.userId === meId);
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const eye = <WatchersChip room={room} />;
  const watchNote = amSpectator ? (
    <div className="flex items-center flex-shrink-0" style={{ gap: 8, margin: '0 12px 8px', padding: '7px 10px', borderRadius: 12, background: 'rgba(61,139,255,0.1)', border: '1px solid rgba(61,139,255,0.35)' }}>
      <EyeIcon size={15} color={C.blue} />
      <p className="font-mono" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>უყურებ და უსმენ — შენი ხმა არავის ესმის</p>
    </div>
  ) : null;

  // Put aside: only the strip across the top of the app is left.
  if (hidden) {
    const text = room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : '● რაუნდი მიდის';
    return (
      <RoomPill icon="🏆" status={text} tone={YAVELA_TONE} label="ყაველაში დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  /** Back, from the top-left corner, does not mean leaving: stay in the room (the voice goes on), or really go. */
  const withExit = (screen: JSX.Element) => (
    <>
      {screen}
      {exit && (
        <ExitMenu tone={YAVELA_TONE} watching={amSpectator} onClose={() => setExit(false)}
          onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }}
          onLeave={() => { setExit(false); void leave(); }} />
      )}
    </>
  );

  // ── The lobby ─────────────────────────────────────────────────────────────
  if (room.status === 'lobby') {
    return withExit(
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        {watchNote}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
              className="font-mono font-bold mx-auto block" style={{ fontSize: 34, letterSpacing: 10, color: C.blue }}>{room.code}</button>
            <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
            {/* Whoever is online comes first, in green; the code goes with the invitation. Nothing to invite to when the room is full, and a watcher has no code to give. */}
            {!amSpectator && room.players.length < room.maxPlayers && <div className="flex justify-center"><GameInviteButton game="yavela" code={room.code} /></div>}
            <div className="flex flex-col" style={{ gap: 8 }}>
              {room.players.map(p => (
                <div key={p.userId} className="flex items-center" style={{ gap: 10, padding: '9px 12px', borderRadius: 14, background: p.userId === meId ? 'rgba(61,139,255,0.14)' : C.panel, border: `1px solid ${p.userId === meId ? 'rgba(61,139,255,0.5)' : C.line}`, opacity: p.connected ? 1 : 0.5 }}>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={34} />
                  <span className="flex-1 min-w-0 flex items-center font-display font-bold" style={{ fontSize: 15, gap: 6 }}>
                    <span className="truncate"><TableName userId={p.userId} name={p.nickname} /></span>
                    {p.userId === room.hostId && <CrownIcon size={15} />}
                    {p.userId === meId && <span className="font-mono" style={{ fontSize: 10, color: C.blue }}>შენ</span>}
                  </span>
                  <RankStar rounds={p.rounds} size={22} />
                </div>
              ))}
              <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · სანამ სიცოცხლე გაქვს · ერთი და იგივე წვიმა ყველასთვის</p>
            </div>
            {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს რაუნდს…</p>
              : isHost
                ? <BigButton tone="gold" onClick={() => { void startRound(); }}>დაწყება{room.players.length > 1 ? ` — ${room.players.length} მოთამაშე` : ' (მარტო)'}</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
          </div>
        </div>
      </Shell>,
    );
  }

  // ── The results ───────────────────────────────────────────────────────────
  if (room.status === 'results' && room.results) {
    return withExit(
      <Shell title="შედეგი" sub={`რაუნდი ${room.round}`} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        {watchNote}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results results={room.results} meId={meId} />
            {amSpectator ? null : room.results.find(r => r.userId === meId)?.counted === false
              ? <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ძალიან მალე გახვედი — ხელი არ ჩაგეთვალა</p>
              : <p className="font-display font-bold text-center" style={{ fontSize: 13, color: C.green, margin: 0 }}>ხელი ჩაგეთვალა ✓</p>}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ რაუნდს…</p>
              : isHost
                ? <BigButton tone="gold" onClick={() => { void rematch(); }}>კიდევ ერთი რაუნდი</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ რაუნდს…</p>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  // ── Watching a round ──────────────────────────────────────────────────────
  if (amSpectator && room.status === 'round' && rain) {
    const target = follow && room.players.some(p => p.userId === follow) ? follow : (room.players[0]?.userId ?? null);
    const row = live.find(l => l.userId === target);
    const who = room.players.find(p => p.userId === target);
    return withExit(
      <Shell title="უყურებ" sub={`რაუნდი ${room.round}${who ? ` · ${who.nickname}` : ''}`} onClose={() => setExit(true)} back="door" right={eye}>
        <div className="relative flex-1 min-h-0">
          <YavelaArena key={key} rain={rain} clock={clock}
            follow={{ x: () => (target ? watchPos.x.get(target) : undefined) ?? ARENA_W / 2 }}
            hud={{ score: row?.points ?? 0, lives: LIVES - (row?.hits ?? 0) }}
            top={<WatchStrip room={room} live={live} target={target} onPick={setFollow} />}
            onProgress={() => {}} onOver={() => {}}>
            {row?.finished && (
              <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={{ bottom: 18 }}>
                <p className="font-display font-bold" style={{ fontSize: 13, margin: 0, padding: '8px 14px', borderRadius: 14, background: 'rgba(8,11,26,0.9)', border: `1px solid ${C.line}`, color: C.ink }}>
                  {who && <TableName userId={who.userId} name={who.nickname} />} დაასრულა · {row.points} ქულა — აირჩიე სხვა
                </p>
              </div>
            )}
          </YavelaArena>
        </div>
      </Shell>,
    );
  }

  // ── The round ─────────────────────────────────────────────────────────────
  const playing = !amSpectator && room.status === 'round' && rain && !frozen.current?.late && doneKey !== key;
  if (playing && rain) {
    const over = (r: ArenaResult) => { report({ counts: r.counts, hits: r.hits, ms: r.ms }, true); setDoneKey(key); };
    return (
      <Shell title="შეჯიბრი" sub={`რაუნდი ${room.round}`} onClose={() => setConfirm(true)} right={eye}>
        <div className="relative flex-1 min-h-0">
          <YavelaArena key={key} rain={rain} clock={clock}
            top={<Standings room={room} live={live} meId={meId} />}
            onProgress={c => report(c)} onOver={over}
            onPos={room.spectators.length > 0 ? sendPos : undefined}
            onEvent={ev => { const l = lineFor(ev); if (l) say(l.text, { force: l.force }); }}>
            <SpeechOverlay line={line} />
            {voiceOn && (
              <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი"
                className="absolute disabled:opacity-40" style={{ right: 10, top: 8, width: 38, height: 38, borderRadius: 19, fontSize: 16, background: lk.micEnabled ? 'rgba(34,211,107,0.9)' : 'rgba(20,18,34,0.85)', border: `1px solid ${C.line}` }}>
                {lk.micEnabled ? '🎙' : '🔇'}
              </button>
            )}
          </YavelaArena>
          {confirm && (
            <div className="absolute inset-0 z-20 flex items-center justify-center" style={{ background: 'rgba(5,7,18,0.85)', padding: 24 }} onClick={() => setConfirm(false)}>
              <div className="flex flex-col w-full" style={{ maxWidth: 300, gap: 10, background: '#101634', border: `1px solid ${C.line}`, borderRadius: 20, padding: 16 }} onClick={e => e.stopPropagation()}>
                <p className="font-display font-bold text-center" style={{ fontSize: 15, margin: 0 }}>გახვალ შეჯიბრიდან?</p>
                <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ქულები დაიკარგება.</p>
                <BigButton tone="ghost" onClick={() => { void leave(); }}>გასვლა</BigButton>
                <BigButton tone="blue" onClick={() => setConfirm(false)}>დარჩენა</BigButton>
              </div>
            </div>
          )}
        </div>
      </Shell>
    );
  }

  // ── Waiting for the others to finish ─────────────────────────────────────
  return withExit(
    <Shell title="შეჯიბრი" sub={doneKey === key ? 'შენ დაასრულე' : 'რაუნდი უკვე მიდის'} onClose={() => setExit(true)} back="door" right={eye}>
      {voiceBar}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col items-center" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          <Bubble style={{ maxWidth: 300 }}>{doneKey === key ? 'ელოდე, ელოდე... ამ სეზონის თასს მე წამოვიღებ.' : 'გვიან მოხვედი. ჯერ უყურე, მერე ითამაშებ.'}</Bubble>
          <Figure height={130} />
          {doneKey === key && <p className="font-display font-black" style={{ fontSize: 30, margin: 0, color: C.gold }}>{mineLive?.points ?? 0} <span style={{ fontSize: 13, color: C.mute }}>ქულა</span></p>}
          <div className="w-full flex flex-col" style={{ gap: 6 }}>
            {[...room.players].map(p => ({ p, l: live.find(x => x.userId === p.userId) })).sort((a, b) => (b.l?.points ?? 0) - (a.l?.points ?? 0)).map(({ p, l }, i) => (
              <div key={p.userId} className="flex items-center" style={{ gap: 8, padding: '7px 10px', borderRadius: 12, background: p.userId === meId ? 'rgba(61,139,255,0.14)' : C.panel, border: `1px solid ${C.line}` }}>
                <span className="font-mono" style={{ fontSize: 11, color: C.mute, width: 14 }}>{i + 1}</span>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} />
                <span className="flex-1 truncate font-display font-bold" style={{ fontSize: 13 }}><TableName userId={p.userId} name={p.nickname} /></span>
                <span style={{ fontSize: 11, color: C.red, letterSpacing: 1 }}>{hearts(l?.hits ?? 0)}</span>
                <span className="font-mono" style={{ fontSize: 10.5, color: l?.finished ? C.mute : C.green }}>{l?.finished ? 'დასრულდა' : 'თამაშობს'}</span>
                <span className="font-display font-black" style={{ fontSize: 15, color: C.gold, minWidth: 28, textAlign: 'right' }}>{l?.points ?? 0}</span>
              </div>
            ))}
          </div>
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>რაუნდი მთავრდება, როცა ყველა დაასრულებს</p>
        </div>
      </div>
    </Shell>,
  );
}
