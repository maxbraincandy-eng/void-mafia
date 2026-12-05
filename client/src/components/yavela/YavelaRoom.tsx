import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SFX } from '@/lib/audioEngine';
import { socket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import type { YState, YResult, YLiveRow } from '@/types/yavela';
import { makeSchedule, LIVES } from './yavelaSchedule';
import { YavelaArena, type ArenaResult } from './YavelaArena';
import { SpeechOverlay, lineFor, useSpeech } from './yavelaSpeech';
import { LINES, pick } from './yavelaLines';
import { Bubble, BigButton, Figure, Haul, RankStar, Shell, C } from './yavelaUi';

/**
 * ყაველას თავგადასავალი — the rooms: finding one, waiting in one, playing the same rain as
 * everyone else in it, and seeing who is more Yavela.
 */

// ── Finding a room ──────────────────────────────────────────────────────────────

export function OnlineHome({ nickname, onBack }: { nickname: string; onBack: () => void }) {
  const { list, fetchList, createRoom, joinRoom, busy, error, clearError } = useYavelaStore();
  const [code, setCode] = useState('');
  useEffect(() => {
    clearError();
    void fetchList();
    const iv = setInterval(() => { void fetchList(); }, 5000);
    return () => clearInterval(iv);
  }, [fetchList, clearError]);
  const join = (c: string) => { if (c.trim()) void joinRoom(c.trim().toUpperCase(), nickname); };
  return (
    <Shell title="ონლაინი" sub="ერთსა და იმავე წვიმაში · ხმით" onClose={onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '8px 16px 16px', gap: 12 }}>
          <BigButton tone="blue" onClick={() => { void createRoom(nickname); }} disabled={busy}>＋ ოთახის შექმნა</BigButton>
          <div className="flex" style={{ gap: 8 }}>
            <input value={code} onChange={e => setCode(e.target.value.toUpperCase())} onKeyDown={e => { if (e.key === 'Enter') join(code); }}
              placeholder="XXXXXX" maxLength={6} inputMode="text" autoCapitalize="characters"
              className="flex-1 min-w-0 font-mono outline-none" style={{ fontSize: 16, letterSpacing: 4, color: C.ink, background: 'transparent', border: `1px solid ${C.line}`, borderRadius: 14, padding: '0 14px', height: 48 }} />
            <button onClick={() => join(code)} disabled={!code.trim() || busy} className="font-display font-bold disabled:opacity-40"
              style={{ height: 48, padding: '0 18px', borderRadius: 14, fontSize: 14, color: C.blue, background: 'rgba(61,139,255,0.12)', border: '1px solid rgba(61,139,255,0.5)' }}>შესვლა</button>
          </div>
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
        </div>
      </div>
    </Shell>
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
          <span className="font-display font-bold" style={{ fontSize: 11.5, maxWidth: 46, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.p.nickname}</span>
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
              <span className="truncate">{r.nickname}</span>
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

// ── The room ────────────────────────────────────────────────────────────────────

export function RoomScreen({ onLeft }: { onLeft: () => void }) {
  const room = useYavelaStore(s => s.room);
  const offset = useYavelaStore(s => s.offset);
  const live = useYavelaStore(s => s.live);
  const { leaveRoom, startRound, rematch, report, error, clearError } = useYavelaStore();
  const profile = useAuthStore(s => s.profile);
  const meId = profile?.id ?? (socket as any).id ?? '';
  const { line, say } = useSpeech();
  const [confirm, setConfirm] = useState(false);
  const [doneKey, setDoneKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Voice for the whole stay: in the lobby they talk, in the round they shout, on the result they gloat.
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `yavela_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room });

  const key = room ? `${room.id}:${room.round}` : '';
  // What this round's clock was, fixed the first time it is seen: a later state must not move it under the player.
  const frozen = useRef<{ key: string; offset: number; late: boolean } | null>(null);
  if (room && room.status === 'round' && frozen.current?.key !== key) {
    frozen.current = { key, offset, late: Date.now() + offset > (room.startAt ?? 0) + 3000 };
  }
  const clock = useCallback(() => Date.now() + (frozen.current?.offset ?? 0) - (room?.startAt ?? 0), [room?.startAt]);
  const schedule = useMemo(() => (room?.seed != null ? makeSchedule(room.seed, room.durationMs) : null), [room?.seed, room?.durationMs]);

  // The result is what we hold now: ask again when it arrives.
  const status = room?.status;
  useEffect(() => { if (status === 'results') void useYavelaStore.getState().fetchMe(); }, [status]);
  useEffect(() => { if (status === 'results') SFX.gameOver(); }, [status]);

  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const mineLive = live.find(l => l.userId === meId);
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;

  // ── The lobby ─────────────────────────────────────────────────────────────
  if (room.status === 'lobby') {
    return (
      <Shell title="ოთახი" sub="მოიწვიე მეგობრები კოდით" onClose={() => { void leave(); }} back>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
              className="font-mono font-bold mx-auto block" style={{ fontSize: 34, letterSpacing: 10, color: C.blue }}>{room.code}</button>
            <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
            <div className="flex flex-col" style={{ gap: 8 }}>
              {room.players.map(p => (
                <div key={p.userId} className="flex items-center" style={{ gap: 10, padding: '9px 12px', borderRadius: 14, background: p.userId === meId ? 'rgba(61,139,255,0.14)' : C.panel, border: `1px solid ${p.userId === meId ? 'rgba(61,139,255,0.5)' : C.line}`, opacity: p.connected ? 1 : 0.5 }}>
                  <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={34} />
                  <span className="flex-1 min-w-0 flex items-center font-display font-bold" style={{ fontSize: 15, gap: 6 }}>
                    <span className="truncate">{p.nickname}</span>
                    {p.userId === room.hostId && <CrownIcon size={15} />}
                    {p.userId === meId && <span className="font-mono" style={{ fontSize: 10, color: C.blue }}>შენ</span>}
                  </span>
                  <RankStar rounds={p.rounds} size={22} />
                </div>
              ))}
              <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · 60 წამი · ერთი და იგივე წვიმა ყველასთვის</p>
            </div>
            {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError}>{error}</p>}
            {isHost
              ? <BigButton tone="gold" onClick={() => { void startRound(); }}>დაწყება{room.players.length > 1 ? ` — ${room.players.length} მოთამაშე` : ' (მარტო)'}</BigButton>
              : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
          </div>
        </div>
      </Shell>
    );
  }

  // ── The results ───────────────────────────────────────────────────────────
  if (room.status === 'results' && room.results) {
    return (
      <Shell title="შედეგი" sub={`რაუნდი ${room.round}`} onClose={() => { void leave(); }} back>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results results={room.results} meId={meId} />
            {room.results.find(r => r.userId === meId)?.counted === false
              ? <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ძალიან მალე გახვედი — ხელი არ ჩაგეთვალა</p>
              : <p className="font-display font-bold text-center" style={{ fontSize: 13, color: C.green, margin: 0 }}>ხელი ჩაგეთვალა ✓</p>}
            {isHost
              ? <BigButton tone="gold" onClick={() => { void rematch(); }}>კიდევ ერთი რაუნდი</BigButton>
              : <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ რაუნდს…</p>}
            <BigButton tone="ghost" onClick={() => { void leave(); }}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>
    );
  }

  // ── The round ─────────────────────────────────────────────────────────────
  const playing = room.status === 'round' && schedule && !frozen.current?.late && doneKey !== key;
  if (playing && schedule) {
    const over = (r: ArenaResult) => { report({ counts: r.counts, hits: r.hits, ms: r.ms }, true); setDoneKey(key); };
    return (
      <Shell title="შეჯიბრი" sub={`რაუნდი ${room.round}`} onClose={() => setConfirm(true)}>
        <div className="relative flex-1 min-h-0">
          <YavelaArena key={key} schedule={schedule} durationMs={room.durationMs} clock={clock}
            top={<Standings room={room} live={live} meId={meId} />}
            onProgress={c => report(c)} onOver={over}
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
  const endsIn = Math.max(0, Math.ceil(((room.startAt ?? 0) + room.durationMs - (Date.now() + offset)) / 1000));
  return (
    <Shell title="შეჯიბრი" sub={doneKey === key ? 'შენ დაასრულე' : 'რაუნდი უკვე მიდის'} onClose={() => { void leave(); }} back>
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
                <span className="flex-1 truncate font-display font-bold" style={{ fontSize: 13 }}>{p.nickname}</span>
                <span style={{ fontSize: 11, color: C.red, letterSpacing: 1 }}>{hearts(l?.hits ?? 0)}</span>
                <span className="font-mono" style={{ fontSize: 10.5, color: l?.finished ? C.mute : C.green }}>{l?.finished ? 'დასრულდა' : 'თამაშობს'}</span>
                <span className="font-display font-black" style={{ fontSize: 15, color: C.gold, minWidth: 28, textAlign: 'right' }}>{l?.points ?? 0}</span>
              </div>
            ))}
          </div>
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>რაუნდი მთავრდება დაახლოებით {endsIn} წმ-ში</p>
        </div>
      </div>
    </Shell>
  );
}
