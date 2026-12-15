import { useEffect, useMemo, useRef, useState } from 'react';
import { GameResults } from '@/components/ui/GameResults';
import { TableName } from '@/components/ui/tableUi';
import { sfx } from '@/components/auction/aucSound';
import type { OneState, OneFinal, OneRole } from '@/types/one';
import { S, ROLE, chronLines } from './oneStrings';
import { C, ACCENT, MOON, RED, TOWN, RoleCard } from './oneUi';
import { nmOf, sideLabel } from './OnePlay';

type Player = OneState['players'][number];

/** The night, replayed: the cards on the table after every step, the ones that changed flip, and a line says what was done. */
function Chronicle({ room, fin }: { room: OneState; fin: OneFinal }) {
  const nm = nmOf(room);
  const steps = fin.chron;
  const [i, setI] = useState(-1);
  const [playing, setPlaying] = useState(true);
  // The replay starts when it is on the screen (the verdict and the cards are above it), not behind the reader's back.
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
    if (i >= steps.length) { setPlaying(false); return; }
    const t = window.setTimeout(() => setI(x => x + 1), i === -1 ? 1700 : 3300);
    return () => window.clearTimeout(t);
  }, [i, playing, seen, steps.length]);
  const board = i < 0 ? { seats: fin.start, mid: fin.midStart } : (steps[Math.min(i, steps.length - 1)]?.after ?? { seats: fin.start, mid: fin.midStart });
  const before = i <= 0 ? { seats: fin.start, mid: fin.midStart } : steps[Math.min(i - 1, steps.length - 1)]!.after;
  const cur = i >= 0 && i < steps.length ? steps[i]! : null;
  const text = cur ? chronLines(cur, nm) : null;
  const actors = new Set<string>(cur ? ('by' in cur ? (Array.isArray(cur.by) ? cur.by : [cur.by]) : []) : []);
  const targets = new Set<string>(cur ? [(cur as any).target, (cur as any).player, (cur as any).a, (cur as any).b].filter(Boolean) : []);
  const midIdx = new Set<number>(cur ? [(cur as any).idx, ...((cur as any).mid ?? [])].filter(x => typeof x === 'number') : []);
  const ids = room.players.map(p => p.userId).filter(id => id in fin.start);
  return (
    <div ref={box} className="flex flex-col" style={{ gap: 10, padding: 12, borderRadius: 20, background: 'linear-gradient(180deg, rgba(40,30,100,.55), rgba(14,12,34,.9))', border: `1.5px solid ${ACCENT}66` }} data-testid="one-chronicle">
      <p className="font-display font-black text-center" style={{ fontSize: 16, margin: 0, color: MOON }}>{S.chronTitle}</p>
      <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
        {ids.map(id => {
          const role = board.seats[id]!;
          const changed = before.seats[id] !== role;
          const ring = actors.has(id) ? ACCENT : targets.has(id) ? MOON : undefined;
          return (
            <div key={`${id}-${i}`} className="flex flex-col items-center" style={{ width: 66, gap: 3 }}>
              <RoleCard role={role} size="sm" ring={ring} anim={changed ? 'oneSwap .9s both' : undefined} testId={`one-chron-${id}`} />
              <span className="font-mono truncate w-full text-center" style={{ fontSize: 10, color: ring ? '#fff' : C.mute }}><TableName userId={id} name={nm(id)} /></span>
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-center" style={{ gap: 8 }}>
        <span className="font-mono" style={{ fontSize: 10.5, color: C.mute }}>{S.middle}:</span>
        {board.mid.map((r, k) => <RoleCard key={`${k}-${i}`} role={r} size="xs" ring={midIdx.has(k) ? MOON : undefined} anim={before.mid[k] !== r ? 'oneSwap .9s both' : undefined} />)}
      </div>
      <div key={i} style={{ minHeight: 78, padding: '10px 12px', borderRadius: 14, background: 'rgba(255,255,255,.07)', animation: 'oneRise .45s both' }} data-testid="one-chron-caption">
        {text ? (<>
          <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0, color: '#fff', lineHeight: 1.4 }}>{text.icon} {text.head}</p>
          {text.lines.map((l, k) => <p key={k} className="font-display font-bold" style={{ fontSize: 13, margin: '4px 0 0', color: MOON }}>→ {l}</p>)}
        </>) : <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: '14px 0 0', color: C.mute }}>{i < 0 ? S.chronStart : steps.length === 0 ? S.chronNothing : S.chronEnd}</p>}
      </div>
      <div className="flex items-center justify-center" style={{ gap: 10 }}>
        <button onClick={() => { setPlaying(false); setI(x => Math.max(-1, x - 1)); }} aria-label="უკან" className="font-display font-black" style={{ width: 38, height: 34, borderRadius: 12, background: 'rgba(255,255,255,.1)', color: '#fff' }}>{S.chronPrev}</button>
        <button onClick={() => { if (i >= steps.length) setI(-1); setPlaying(p => !p); }} data-testid="one-chron-play" className="font-display font-black" style={{ minWidth: 70, height: 34, borderRadius: 12, background: ACCENT, color: '#fff' }}>{playing ? S.chronPause : S.chronPlay}</button>
        <button onClick={() => { setPlaying(false); setI(x => Math.min(steps.length, x + 1)); }} aria-label="წინ" className="font-display font-black" style={{ width: 38, height: 34, borderRadius: 12, background: 'rgba(255,255,255,.1)', color: '#fff' }}>{S.chronNext}</button>
      </div>
      <div className="flex justify-center" style={{ gap: 5 }}>
        {Array.from({ length: steps.length + 1 }, (_, k) => <button key={k} aria-label={`${k}`} onClick={() => { setPlaying(false); setI(k - 1); }} style={{ width: k - 1 === i ? 18 : 7, height: 7, borderRadius: 4, background: k - 1 === i ? MOON : 'rgba(255,255,255,.25)' }} />)}
      </div>
    </div>
  );
}

/** Every player: the starting card, the final one, dead or alive, winner or not. */
function CardsBoard({ room, fin, meId }: { room: OneState; fin: OneFinal; meId: string }) {
  const nm = nmOf(room);
  const rows = room.players.filter(p => p.userId in fin.start);
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="one-cards-board">
      <div className="flex items-center font-mono" style={{ fontSize: 10.5, color: C.mute, padding: '0 8px', gap: 8 }}><span style={{ flex: 1 }} /><span style={{ width: 62, textAlign: 'center' }}>{S.start}</span><span style={{ width: 20 }} /><span style={{ width: 62, textAlign: 'center' }}>{S.final}</span></div>
      {rows.map(p => {
        const dead = fin.dead.includes(p.userId), won = fin.verdict.winners.includes(p.userId);
        return (
          <div key={p.userId} className="flex items-center" style={{ gap: 8, padding: '6px 8px', borderRadius: 14, background: p.userId === meId ? `${ACCENT}22` : 'rgba(255,255,255,.06)', border: `1px solid ${won ? MOON : 'rgba(255,255,255,.1)'}` }} data-testid="one-final-row" data-won={won ? '1' : '0'}>
            <span className="font-display font-bold truncate" style={{ flex: 1, fontSize: 13, color: '#fff' }}>{dead ? S.deadMark + ' ' : ''}<TableName userId={p.userId} name={nm(p.userId)} />{won ? ` ${S.winMark}` : ''}</span>
            <RoleCard role={fin.start[p.userId]!} size="xs" dim />
            <span style={{ color: C.mute }}>→</span>
            <RoleCard role={fin.end[p.userId]!} size="xs" ring={won ? MOON : undefined} />
          </div>
        );
      })}
      <div className="flex items-center justify-center" style={{ gap: 8, marginTop: 4 }}>
        <span className="font-mono" style={{ fontSize: 10.5, color: C.mute }}>{S.middle}:</span>
        {fin.midStart.map((r, k) => (
          <span key={k} className="flex items-center" style={{ gap: 3 }}><RoleCard role={r} size="xs" dim /><span style={{ color: C.mute, fontSize: 11 }}>→</span><RoleCard role={fin.midEnd[k]!} size="xs" /></span>
        ))}
      </div>
    </div>
  );
}

function Story({ fin }: { fin: OneFinal }) {
  const st = fin.story;
  if (st.state === 'off' || st.state === 'failed') return null;
  return (
    <div style={{ padding: '12px 14px', borderRadius: 18, background: 'linear-gradient(160deg, rgba(255,224,138,.14), rgba(40,30,100,.5))', border: `1px solid ${MOON}66` }} data-testid="one-story">
      <p className="font-display font-black" style={{ fontSize: 14, margin: '0 0 6px', color: MOON }}>{S.storyTitle}</p>
      {st.state === 'pending' ? <p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: C.mute, animation: 'oneTwinkle 1.6s infinite' }}>{S.storyPending}</p>
        : <><p className="font-display" style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0, color: '#fff' }}>{st.text}</p><p className="font-mono" style={{ fontSize: 10, margin: '6px 0 0', color: C.mute }}>{S.storyAi}</p></>}
    </div>
  );
}

const sidesOf = (fin: OneFinal, end: Record<string, OneRole>): Array<'town' | 'mafia' | 'informant' | 'jester'> => {
  const v = fin.verdict;
  const out: Array<'town' | 'mafia' | 'informant' | 'jester'> = [];
  if (v.town) out.push('town');
  if (v.mafia) out.push('mafia'); else if (v.winners.some(id => end[id] === 'informant')) out.push('informant');
  if (v.winners.some(id => end[id] === 'jester')) out.push('jester');
  return out;
};

export function Results({ room, meId, isHost, spectator, onRematch, onLobby, onExit }: { room: OneState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onLobby: () => void; onExit: () => void }) {
  const fin = room.final;
  const iWon = !!fin && fin.verdict.winners.includes(meId);
  useEffect(() => { if (fin && !spectator) { if (iWon) sfx.fanfare(); else sfx.unsold(); } }, [!!fin]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => (fin ? room.players.filter(p => fin.verdict.winners.includes(p.userId)).map((p: Player) => {
    const won = fin.verdict.winners.includes(p.userId);
    return { userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: won ? 1 : 2, score: null, extra: `${ROLE[fin.start[p.userId]!].emoji} → ${ROLE[fin.end[p.userId]!].emoji} ${ROLE[fin.end[p.userId]!].name}` };
  }) : []), [room.players, fin]);
  if (!fin) return null;
  const playing = room.me.playing;
  return (
    <div className="flex flex-col" style={{ gap: 12 }} data-testid="one-results">
      <div className="text-center" style={{ padding: '12px 10px', borderRadius: 18, background: 'linear-gradient(135deg, rgba(255,224,138,.22), rgba(124,92,224,.25))', border: `1.5px solid ${MOON}88` }}>
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: MOON }} data-testid="one-verdict">{sideLabel(sidesOf(fin, fin.end))}</p>
        {playing && <p className="font-display font-bold" style={{ fontSize: 14, margin: '4px 0 0', color: iWon ? TOWN : RED }} data-testid="one-iwon">{iWon ? S.youWon : S.youLost}</p>}
      </div>
      <GameResults title={S.title} accent={ACCENT} rows={rows} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onLobby={onLobby} onExit={onExit} rematchLabel={S.again} shareTitle={S.shareTitle}
        more={null}>
        <CardsBoard room={room} fin={fin} meId={meId} />
        <Chronicle room={room} fin={fin} />
        <Story fin={fin} />
      </GameResults>
    </div>
  );
}
