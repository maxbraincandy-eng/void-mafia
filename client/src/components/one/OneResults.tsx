import { useEffect, useMemo, useRef, useState } from 'react';
import { GameResults } from '@/components/ui/GameResults';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import type { OneState, OneFinal } from '@/types/one';
import { S, ROLE, NARRATE } from './oneStrings';
import { narratePhase, stopNarration } from '@/lib/oneNarrate';
import { C, ACCENT, BONE, EMBER, GLOW, Candle, Flame, Mist, Orb, Panel, fl, ringPos } from './oneUi';
import { nmOf } from './OnePlay';

const DEMON_COLOR = [GLOW, '#b06cff'];
const winLabel = (w: OneFinal['winner']): string => (w === 'citizens' ? S.winCitizens : S.winAzazel);

/** The possession journey, replayed night by night: where each demon was, who was protected, who was already gone. */
function Journey({ room, fin }: { room: OneState; fin: OneFinal }) {
  const nm = nmOf(room);
  const people = useMemo(() => room.players.filter(p => p.userId in fin.roles), [room.players, fin.roles]);
  const n = people.length;
  const idx = (id: string): number => people.findIndex(p => p.userId === id);
  const N = fin.nights.length;
  const last = N + 1;
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(true);
  const box = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const el = box.current;
    if (seen || !el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  useEffect(() => {
    if (!playing || !seen) return;
    if (k >= last) { setPlaying(false); return; }
    const t = window.setTimeout(() => setK(x => x + 1), k === 0 ? 2200 : 3200);
    return () => window.clearTimeout(t);
  }, [k, playing, seen, last]);
  const outAt = (id: string): boolean => { const o = fin.out.find(x => x.id === id); return !!o && (k >= last || o.day < k); };
  const hostAt = (d: OneFinal['demons'][number]): string | null => {
    if (k >= last) return d.destroyedDay === null ? d.trail[d.trail.length - 1]! : null;
    if (d.destroyedDay !== null && k > d.destroyedDay) return null;
    return d.trail[Math.min(k, d.trail.length - 1)]!;
  };
  const night = k >= 1 && k <= N ? fin.nights[k - 1]! : null;
  const prot = night?.protectedId ?? null;
  const lines: string[] = [];
  if (k === 0) lines.push(S.journeyStart);
  if (night) {
    lines.push(prot ? (night.auto ? S.journeyProtAuto(nm(prot)) : S.journeyProt(nm(prot))) : S.journeyNoProt);
    fin.demons.forEach((d, i) => {
      if (d.destroyedDay !== null && k > d.destroyedDay) return;
      const to = d.trail[Math.min(k, d.trail.length - 1)]!, from = d.trail[Math.min(k - 1, d.trail.length - 1)]!;
      lines.push(`${S.journeyDemon(i, fin.demons.length)}: ${to === from ? S.journeyStayed : S.journeyMoved(nm(from), nm(to))}`);
    });
  }
  if (k >= last) fin.demons.forEach((d, i) => lines.push(`${S.journeyDemon(i, fin.demons.length)}: ${d.destroyedDay !== null ? S.journeyDestroyed(d.destroyedDay) : S.journeyAlive}`));
  const SIZE = 290;
  return (
    <div ref={box} className="relative flex flex-col" style={{ gap: 10, padding: 12, borderRadius: 20, background: 'linear-gradient(180deg, rgba(60,8,18,.55), rgba(8,3,5,.92))', border: `1.5px solid ${ACCENT}66`, overflow: 'hidden' }} data-testid="one-journey" data-step={k}>
      <p className="font-display font-black text-center" style={{ fontSize: 16, margin: 0, color: BONE }}>{fl(S.journeyTitle)}</p>
      <div className="relative mx-auto" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox="0 0 100 100" aria-hidden style={{ position: 'absolute', left: 0, top: 0 }}>
          <circle cx="50" cy="50" r="46" fill="none" stroke="#5a1620" strokeWidth=".5" />
          {fin.demons.map((d, i) => {
            const upto = k >= last ? d.trail.length - 1 : Math.min(k, d.trail.length - 1);
            const pts = d.trail.slice(0, upto + 1).map(id => ringPos(idx(id), n, 36)).map(p => `${p.x},${p.y}`).join(' ');
            return <polyline key={i} points={pts} fill="none" stroke={DEMON_COLOR[i] ?? GLOW} strokeWidth=".8" strokeDasharray="2 1.6" strokeLinejoin="round" opacity=".55" />;
          })}
        </svg>
        {people.map((p, i) => {
          const pos = ringPos(i, n, 36), gone = outAt(p.userId), isProt = prot === p.userId;
          return (
            <div key={p.userId} className="absolute flex flex-col items-center" style={{ left: `${pos.x}%`, top: `${pos.y}%`, transform: 'translate(-50%,-50%)', width: 52, transition: 'opacity .5s, filter .5s', opacity: gone ? 0.4 : 1, filter: gone ? 'grayscale(1)' : undefined }} data-testid={`one-j-${p.userId}`}>
              <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <span className="font-mono truncate w-full text-center" style={{ fontSize: 12, color: gone ? C.mute : BONE }}><TableName userId={p.userId} name={p.nickname} /></span>
              {isProt && <span className="absolute" style={{ right: -2, top: -8 }}><Candle size={14} /></span>}
              {gone && <span className="absolute" style={{ left: -2, top: -4, fontSize: 13 }}>{fin.out.find(o => o.id === p.userId)?.possessed ? '😈' : '👻'}</span>}
            </div>
          );
        })}
        {fin.demons.map((d, i) => { const h = hostAt(d); return <Orb key={i} at={h ? ringPos(idx(h), n, 36) : null} size={18} color={DEMON_COLOR[i] ?? GLOW} />; })}
        <span className="absolute font-display font-black" style={{ left: 0, right: 0, top: '43%', textAlign: 'center', fontSize: 15, color: '#7a2a34', pointerEvents: 'none' }}>{k === 0 ? '' : k >= last ? '⛧' : S.journeyNight(k)}</span>
      </div>
      <div key={k} style={{ minHeight: 84, padding: '10px 12px', borderRadius: 14, background: 'rgba(234,223,206,.06)', animation: 'azRise .45s both' }} data-testid="one-journey-caption">
        {lines.map((l, i) => <p key={i} className="font-display font-bold" style={{ fontSize: 13, margin: i ? '4px 0 0' : 0, color: i === 0 ? BONE : EMBER, lineHeight: 1.4 }}>{fl(l, 13)}</p>)}
      </div>
      <div className="flex items-center justify-center" style={{ gap: 10 }}>
        <button onClick={() => { setPlaying(false); setK(x => Math.max(0, x - 1)); }} aria-label="უკან" className="font-display font-black" style={{ width: 48, height: 44, borderRadius: 12, background: 'rgba(234,223,206,.1)', color: BONE }}>⏮</button>
        <button onClick={() => { if (k >= last) setK(0); setPlaying(p => !p); }} data-testid="one-journey-play" className="font-display font-black" style={{ minWidth: 80, height: 44, borderRadius: 12, background: ACCENT, color: '#fff' }}>{playing ? S.journeyPause : S.journeyPlay}</button>
        <button onClick={() => { setPlaying(false); setK(x => Math.min(last, x + 1)); }} aria-label="წინ" className="font-display font-black" style={{ width: 48, height: 44, borderRadius: 12, background: 'rgba(234,223,206,.1)', color: BONE }}>⏭</button>
      </div>
      <div className="flex justify-center" style={{ gap: 5 }}>
        {Array.from({ length: last + 1 }, (_, i) => <button key={i} aria-label={`${i}`} onClick={() => { setPlaying(false); setK(i); }} className="flex items-center justify-center" style={{ width: i === k ? 28 : 16, height: 24 }}><span style={{ display: 'block', width: '100%', height: 7, borderRadius: 4, background: i === k ? EMBER : 'rgba(234,223,206,.25)' }} /></button>)}
      </div>
    </div>
  );
}

/** Everybody: his role, how many nights the evil lived in him, whether and how he was expelled. */
function RolesBoard({ room, fin, meId }: { room: OneState; fin: OneFinal; meId: string }) {
  const rows = room.players.filter(p => p.userId in fin.roles);
  const hosted = (id: string): number => fin.demons.reduce((s, d) => s + d.trail.filter(h => h === id).length, 0);
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="one-roles-board">
      <p className="font-display font-black text-center" style={{ fontSize: 14, margin: '2px 0 0', color: BONE }}>{S.rolesBoard}</p>
      <p className="font-mono text-center" style={{ fontSize: 12, margin: '0 0 2px', color: C.mute }}>{S.rolesBoardHint}</p>
      {rows.map(p => {
        const won = fin.winners.includes(p.userId), o = fin.out.find(x => x.id === p.userId), h = hosted(p.userId), r = fin.roles[p.userId]!;
        return (
          <div key={p.userId} className="flex items-center" style={{ gap: 10, padding: '8px 10px', borderRadius: 14, background: p.userId === meId ? 'rgba(217,43,67,.16)' : 'rgba(234,223,206,.05)', border: `1px solid ${won ? EMBER : 'rgba(234,223,206,.1)'}` }} data-testid="one-final-row" data-won={won ? '1' : '0'}>
            <span style={{ display: 'flex', filter: o ? 'grayscale(.8)' : undefined }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
            <span className="flex-1 min-w-0">
              <span className="font-display font-bold block truncate" style={{ fontSize: 13.5, color: BONE }}>{o ? `${S.deadMark} ` : ''}<TableName userId={p.userId} name={p.nickname} />{won ? ` ${S.winMark}` : ''}</span>
              <span className="font-mono block" style={{ fontSize: 12, color: r === 'exorcist' ? EMBER : C.mute }}>{r === 'exorcist' ? <><Flame size={11} /> {S.roleExorcist}</> : `🏠 ${S.roleCitizen}`}</span>
              {o && <span className="font-mono block" style={{ fontSize: 12, color: o.possessed ? '#ff8d96' : C.mute, lineHeight: 1.4 }}>{o.possessed ? S.wasPossessed : S.wasInnocent}</span>}
            </span>
            <span className="font-mono" style={{ fontSize: 12.5, minWidth: 34, color: h ? '#ff8d96' : C.mute, textAlign: 'right' }} data-testid="one-hosted">{h ? S.hostedBy(h) : S.neverHosted}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Who voted for whom, day by day (the runoff too). */
function VotesByDay({ room, fin }: { room: OneState; fin: OneFinal }) {
  const nm = nmOf(room);
  const line = (votes: Record<string, string>) => Object.entries(votes).map(([from, to]) => `${nm(from)} → ${nm(to)}`).join(' · ');
  return (
    <div className="flex flex-col" style={{ gap: 8 }} data-testid="one-votes-by-day">
      <p className="font-display font-black text-center" style={{ fontSize: 14, margin: '2px 0 0', color: BONE }}>{S.votesTitle}</p>
      {fin.days.map(d => (
        <Panel key={d.day} style={{ padding: '8px 10px' }}>
          <p className="font-display font-black" style={{ fontSize: 12.5, margin: '0 0 3px', color: EMBER }}>{S.dayOf(d.day)} — {d.expelled ? S.expelledOn(nm(d.expelled), !!d.possessed) : S.noExpel}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute, lineHeight: 1.5 }}>{line(d.votes)}</p>
          {d.runoff && <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: '#ff8d96', lineHeight: 1.5 }}>⚖️ {S.runoffLabel}: {line(d.runoff.votes)}</p>}
        </Panel>
      ))}
    </div>
  );
}

/** The story's text, letter by letter (at most ~9 s whatever the length; a tap shows it all; reduced motion shows it at once). */
function useTypewriter(text: string): { shown: string; done: boolean; skip: () => void } {
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [n, setN] = useState(reduce ? text.length : 0);
  useEffect(() => {
    if (n >= text.length) return;
    const step = Math.max(1, Math.ceil(text.length / 300));   // 300 ticks of 30 ms = 9 s at most
    const t = window.setTimeout(() => setN(x => Math.min(text.length, x + step)), 30);
    return () => window.clearTimeout(t);
  }, [n, text]);
  return { shown: text.slice(0, n), done: n >= text.length, skip: () => setN(text.length) };
}

/** How long the "writing…" spinner is shown before it gives up (the story may still appear when it arrives). */
export const STORY_WAIT_MS = 12_000;

/** "🕯 ბნელი ამბავი": a spinner while it is being written (up to ~12 s), then the text fades in and types out; nothing at all if there is none. */
function Story({ fin }: { fin: OneFinal }) {
  const st = fin.story;
  const [gaveUp, setGaveUp] = useState(false);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    if (st.state !== 'pending') return;
    const t = window.setTimeout(() => setGaveUp(true), STORY_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [st.state]);
  const text = st.state === 'ready' && st.text ? st.text : '';
  const tw = useTypewriter(text);
  useEffect(() => () => { stopNarration(); }, []);
  if (st.state === 'off' || st.state === 'failed') return null;
  if (st.state === 'pending' && gaveUp) return null;
  const read = () => { if (reading) { stopNarration(); setReading(false); return; } setReading(true); narratePhase([NARRATE.storyIntro, text]); window.setTimeout(() => setReading(false), 4000 + text.length * 110); };
  return (
    <div style={{ padding: '12px 14px', borderRadius: 18, background: 'linear-gradient(160deg, rgba(120,10,30,.35), rgba(10,4,6,.7))', border: `1px solid ${EMBER}55`, animation: 'azFade 1s both' }} data-testid="one-story" data-state={st.state}>
      <p className="font-display font-black" style={{ fontSize: 15, margin: '0 0 8px', color: EMBER }}>{S.storyTitle}</p>
      {st.state === 'pending' ? (
        <p className="font-mono flex items-center" style={{ fontSize: 12.5, margin: 0, color: C.mute, gap: 10 }} data-testid="one-story-pending" role="status">
          <span aria-hidden style={{ width: 16, height: 16, borderRadius: '50%', border: `2px solid ${EMBER}44`, borderTopColor: EMBER, display: 'inline-block', animation: 'azSpin .9s linear infinite' }} />{S.storyPending}
        </p>
      ) : (
        <>
          <p className="font-display" onClick={tw.skip} style={{ fontSize: 13.5, lineHeight: 1.7, margin: 0, color: BONE, minHeight: 40 }} data-testid="one-story-text">{tw.shown}<span aria-hidden style={{ opacity: tw.done ? 0 : 0.8 }}>▍</span></p>
          <div className="flex items-center" style={{ gap: 10, marginTop: 8 }}>
            <p className="font-mono flex-1" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.storyAi}</p>
            <button onClick={read} data-testid="one-story-read" className="font-display font-bold active:scale-95 transition-transform" style={{ minHeight: 44, padding: '0 12px', borderRadius: 12, fontSize: 12.5, color: BONE, background: 'rgba(234,223,206,.1)', border: `1px solid ${C.line}` }}>{reading ? S.storyStop : S.storyRead}</button>
          </div>
        </>
      )}
    </div>
  );
}

export function Results({ room, meId, isHost, spectator, onRematch, onLobby, onExit }: { room: OneState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onLobby: () => void; onExit: () => void }) {
  const fin = room.final;
  const iWon = !!fin && fin.winners.includes(meId);
  const rows = useMemo(() => (fin ? room.players.filter(p => p.userId in fin.roles).map(p => {
    const won = fin.winners.includes(p.userId);
    return { userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: won ? 1 : 2, score: null, extra: fin.roles[p.userId] === 'exorcist' ? S.roleExorcist : `🏠 ${S.roleCitizen}` };
  }) : []), [room.players, fin]);
  if (!fin) return null;
  const playing = room.me.playing;
  return (
    <div className="relative flex flex-col" style={{ gap: 12 }} data-testid="one-results">
      <div className="relative text-center overflow-hidden" style={{ padding: '14px 10px', borderRadius: 18, background: fin.winner === 'citizens' ? 'linear-gradient(135deg, rgba(245,199,107,.2), rgba(60,12,20,.6))' : 'linear-gradient(135deg, rgba(160,10,30,.55), rgba(10,2,4,.9))', border: `1.5px solid ${fin.winner === 'citizens' ? EMBER : GLOW}88`, animation: 'azPop .6s both' }}>
        <Mist />
        <p className="relative font-display font-black" style={{ fontSize: 19, margin: 0, color: fin.winner === 'citizens' ? EMBER : '#ffd9d3', animation: fin.winner === 'azazel' ? 'azGlitch 3s infinite' : undefined }} data-testid="one-verdict" data-winner={fin.winner}>{winLabel(fin.winner)}</p>
        {playing && <p className="relative font-display font-bold" style={{ fontSize: 14, margin: '4px 0 0', color: iWon ? C.green : GLOW }} data-testid="one-iwon">{iWon ? S.youWon : S.youLost}</p>}
        {playing && fin.roles[meId] && <p className="relative font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: BONE }} data-testid="one-my-final-role">{S.yourRole}: {fin.roles[meId] === 'exorcist' ? <><Flame size={12} /> {S.roleExorcist}</> : S.roleCitizen}</p>}
      </div>
      <GameResults title={S.title} accent={ACCENT} rows={rows} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onLobby={onLobby} onExit={onExit} rematchLabel={S.again} shareTitle={S.shareTitle} returnSecs={180} noPodium more={null}>
        <RolesBoard room={room} fin={fin} meId={meId} />
        <Journey room={room} fin={fin} />
        <VotesByDay room={room} fin={fin} />
        <Story fin={fin} />
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.resultsFoot}</p>
      </GameResults>
    </div>
  );
}
