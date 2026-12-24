import { useEffect, useMemo, useRef, useState } from 'react';
import { GameResults } from '@/components/ui/GameResults';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import type { GspState, GspFinal } from '@/types/gsp';
import { S } from './gspStrings';
import { gspAudio } from './gspAudio';
import { C, Panel, Village, useTypewriter } from './gspUi';
import { nmOf } from './GspPlay';

/** The chronicle, replayed night by night: the rumor in its bubble, who said it, who heard it (and was silenced), then the votes of the day. */
function Chronicle({ room, fin }: { room: GspState; fin: GspFinal }) {
  const nm = nmOf(room);
  const byId = useMemo(() => new Map(room.players.map(p => [p.userId, p])), [room.players]);
  const N = fin.nights.length;
  const [k, setK] = useState(1);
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
    if (k >= N) { setPlaying(false); return; }
    const t = window.setTimeout(() => { setK(x => x + 1); gspAudio.pop(); }, 3600);
    return () => window.clearTimeout(t);
  }, [k, playing, seen, N]);
  const shownNights = fin.nights.slice(0, k);
  return (
    <div ref={box} className="flex flex-col" style={{ gap: 10 }} data-testid="gsp-chronicle" data-shown={k} data-total={N}>
      <p className="font-display font-black text-center" style={{ fontSize: 16, margin: '2px 0 0', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.4)' }}>{S.chronTitle}</p>
      {shownNights.map((nr, idx) => {
        const day = fin.days.find(d => d.day === nr.n);
        const newest = idx === k - 1;
        return (
          <Panel key={nr.n} style={{ animation: newest ? 'gspPop .5s both' : undefined }}>
            <div data-testid="gsp-chron-night" data-n={nr.n}>
              <p className="font-display font-black" style={{ fontSize: 12.5, margin: '0 0 6px', color: C.orange }}>🌙 {S.chronNight(nr.n)}</p>
              {nr.rumors.length === 0 && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.chronNone}</p>}
              {nr.rumors.map((r, i) => (
                <div key={i} style={{ margin: '0 0 8px', padding: '8px 10px', borderRadius: 14, background: '#fffdf2', border: '2px solid #ffb703', animation: newest ? `gspRise .4s ${0.3 + i * 0.5}s both` : undefined }}>
                  <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0, lineHeight: 1.45 }}>💬 {S.boardRumorLead} {r.text}</p>
                  <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: C.mute, lineHeight: 1.5 }}>🗣 {S.chronBy}: <b style={{ color: C.red }}>{nm(r.by)}</b> · 🤐 {S.chronHeard}: {r.listeners.map(id => <span key={id} style={{ whiteSpace: 'nowrap', marginRight: 6 }}>{byId.get(id) ? <span style={{ display: 'inline-flex', verticalAlign: 'middle', marginRight: 3 }}><PlayerAvatar name={nm(id)} avatar={byId.get(id)!.avatar} avatarUrl={byId.get(id)!.avatarUrl} frame={byId.get(id)!.frame} size={16} /></span> : null}{nm(id)}</span>)}</p>
                </div>
              ))}
              {nr.silenced.length > 0 && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.heardBy}: {nr.silenced.map(nm).join(', ')}</p>}
              {day && <p className="font-display font-bold" style={{ fontSize: 12.5, margin: '6px 0 0', color: day.expelled ? (day.gossiper ? C.green : C.red) : C.mute }}>☀️ {S.dayOf(day.day)} — {day.expelled ? S.expelledOn(nm(day.expelled), !!day.gossiper) : S.noExpel}</p>}
            </div>
          </Panel>
        );
      })}
      <div className="flex items-center justify-center" style={{ gap: 10 }}>
        <button onClick={() => { setPlaying(false); setK(x => Math.max(1, x - 1)); }} aria-label="უკან" className="font-display font-black" style={{ width: 48, height: 44, borderRadius: 12, background: '#fffdf3', color: C.ink, border: `2px solid ${C.line}` }}>⏮</button>
        <button onClick={() => { if (k >= N) setK(1); setPlaying(p => !p); }} data-testid="gsp-chron-play" className="font-display font-black" style={{ minWidth: 80, height: 44, borderRadius: 12, background: C.orange, color: '#3a2000', border: '2px solid #c77700' }}>{playing ? S.chronPause : S.chronPlay}</button>
        <button onClick={() => { setPlaying(false); setK(x => Math.min(N, x + 1)); }} aria-label="წინ" className="font-display font-black" style={{ width: 48, height: 44, borderRadius: 12, background: '#fffdf3', color: C.ink, border: `2px solid ${C.line}` }}>⏭</button>
        <button onClick={() => { setPlaying(false); setK(N); }} data-testid="gsp-chron-all" className="font-display font-bold" style={{ height: 44, padding: '0 12px', borderRadius: 12, background: '#fffdf3', color: C.ink, border: `2px solid ${C.line}`, fontSize: 12.5 }}>{S.chronAll}</button>
      </div>
    </div>
  );
}

/** Everybody: his role, whether and how he was expelled. */
function RolesBoard({ room, fin, meId }: { room: GspState; fin: GspFinal; meId: string }) {
  const rows = room.players.filter(p => p.userId in fin.roles);
  const heard = (id: string): number => fin.nights.filter(n => n.silenced.includes(id)).length;
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="gsp-roles-board">
      <p className="font-display font-black text-center" style={{ fontSize: 14, margin: '2px 0 0', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.4)' }}>{S.rolesBoard}</p>
      {rows.map(p => {
        const won = fin.winners.includes(p.userId), o = fin.out.find(x => x.id === p.userId), r = fin.roles[p.userId]!, h = heard(p.userId);
        return (
          <div key={p.userId} className="flex items-center" style={{ gap: 10, padding: '8px 10px', borderRadius: 14, background: p.userId === meId ? '#fff0c2' : C.cream, color: C.ink, border: `2px solid ${won ? C.orange : 'rgba(43,29,14,.12)'}` }} data-testid={`gsp-final-${p.userId}`} data-role={r}>
            <span style={{ display: 'flex', filter: o ? 'grayscale(.7)' : undefined }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} /></span>
            <span className="flex-1 min-w-0">
              <span className="font-display font-bold block truncate" style={{ fontSize: 13.5 }}>{o ? `${S.deadMark} ` : ''}<TableName userId={p.userId} name={p.nickname} />{won ? ` ${S.winMark}` : ''}</span>
              <span className="font-mono block" style={{ fontSize: 12, color: r === 'gossiper' ? C.red : C.green }}>{r === 'gossiper' ? `🗣 ${S.roleGossiper}` : `🏡 ${S.roleVillager}`}</span>
            </span>
            {h > 0 && <span className="font-mono" style={{ fontSize: 12, color: C.mute }} title={S.heardBy}>🤐 ×{h}</span>}
          </div>
        );
      })}
    </div>
  );
}

function VotesByDay({ room, fin }: { room: GspState; fin: GspFinal }) {
  const nm = nmOf(room);
  const line = (votes: Record<string, string>) => Object.entries(votes).map(([from, to]) => `${nm(from)} → ${nm(to)}`).join(' · ');
  if (fin.days.length === 0) return null;
  return (
    <div className="flex flex-col" style={{ gap: 8 }} data-testid="gsp-votes-by-day">
      <p className="font-display font-black text-center" style={{ fontSize: 14, margin: '2px 0 0', color: '#fff', textShadow: '0 1px 3px rgba(0,0,0,.4)' }}>{S.votesTitle}</p>
      {fin.days.map(d => (
        <Panel key={d.day} style={{ padding: '8px 10px' }}>
          <p className="font-display font-black" style={{ fontSize: 12.5, margin: '0 0 3px', color: C.orange }}>{S.dayOf(d.day)} — {d.expelled ? S.expelledOn(nm(d.expelled), !!d.gossiper) : S.noExpel}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute, lineHeight: 1.5 }}>{line(d.votes)}</p>
          {d.runoff && <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: C.red, lineHeight: 1.5 }}>⚖️ {S.runoffLabel}: {line(d.runoff.votes)}</p>}
        </Panel>
      ))}
    </div>
  );
}

/** "🎙 მთხრობელის შეჯამება": a spinner while it is written (up to ~12 s), then the text types out; nothing at all if there is none. */
export const RECAP_WAIT_MS = 12_000;
function Recap({ fin }: { fin: GspFinal }) {
  const st = fin.recap;
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    if (st.state !== 'pending') return;
    const t = window.setTimeout(() => setGaveUp(true), RECAP_WAIT_MS);
    return () => window.clearTimeout(t);
  }, [st.state]);
  const text = st.state === 'ready' && st.text ? st.text : '';
  const tw = useTypewriter(text, { maxMs: 9000 });
  if (st.state === 'off' || st.state === 'failed') return null;
  if (st.state === 'pending' && gaveUp) return null;
  return (
    <div style={{ padding: '12px 14px', borderRadius: 18, background: '#fff3c4', border: '2px solid #f0b53a', color: C.ink, animation: 'gspFade 1s both' }} data-testid="gsp-recap" data-state={st.state}>
      <p className="font-display font-black" style={{ fontSize: 15, margin: '0 0 8px' }}>{S.recapTitle}</p>
      {st.state === 'pending' ? (
        <p className="font-mono flex items-center" style={{ fontSize: 12.5, margin: 0, color: C.mute, gap: 10 }} data-testid="gsp-recap-pending" role="status">
          <span aria-hidden style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid #f0b53a55', borderTopColor: C.orange, display: 'inline-block', animation: 'gspSpin .9s linear infinite' }} />{S.recapPending}
        </p>
      ) : (
        <>
          <p className="font-display" onClick={tw.skip} style={{ fontSize: 13.5, lineHeight: 1.7, margin: 0, minHeight: 40 }} data-testid="gsp-recap-text">{tw.shown}<span aria-hidden style={{ opacity: tw.done ? 0 : 0.8 }}>▍</span></p>
          <p className="font-mono" style={{ fontSize: 12, margin: '8px 0 0', color: C.mute }}>{S.recapAi}</p>
        </>
      )}
    </div>
  );
}

export function Results({ room, meId, isHost, spectator, onRematch, onLobby, onExit }: { room: GspState; meId: string; isHost: boolean; spectator: boolean; onRematch: () => void; onLobby: () => void; onExit: () => void }) {
  const fin = room.final;
  const iWon = !!fin && fin.winners.includes(meId);
  const rows = useMemo(() => (fin ? room.players.filter(p => p.userId in fin.roles).map(p => {
    const won = fin.winners.includes(p.userId);
    return { userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: won ? 1 : 2, score: null, extra: fin.roles[p.userId] === 'gossiper' ? `🗣 ${S.roleGossiper}` : `🏡 ${S.roleVillager}` };
  }) : []), [room.players, fin]);
  if (!fin) return null;
  const playing = room.me.playing;
  const v = fin.winner === 'villagers';
  return (
    <div className="relative flex flex-col" style={{ gap: 12 }} data-testid="gsp-results">
      <div className="relative text-center overflow-hidden" style={{ padding: '14px 10px 4px', borderRadius: 22, background: v ? 'linear-gradient(135deg,#fff3a8,#b9f0a8)' : 'linear-gradient(135deg,#ffd3de,#ffe9a8)', border: `3px solid ${v ? '#3fae5a' : '#ff5d8f'}`, color: C.ink }}>
        <p className="relative font-display font-black" style={{ fontSize: 20, margin: 0 }} data-testid="gsp-verdict-final" data-winner={fin.winner}>{v ? S.winVillagers : S.winGossipers}</p>
        {playing && <p className="relative font-display font-bold" style={{ fontSize: 14, margin: '4px 0 0', color: iWon ? C.green : C.red }} data-testid="gsp-iwon">{iWon ? S.youWon : S.youLost}</p>}
        {playing && fin.roles[meId] && <p className="relative font-mono" style={{ fontSize: 12, margin: '4px 0 0' }} data-testid="gsp-my-final-role">{S.yourRole}: {fin.roles[meId] === 'gossiper' ? `🗣 ${S.roleGossiper}` : `🏡 ${S.roleVillager}`}</p>}
        <Village night={false} height={70} />
      </div>
      <GameResults title={S.title} accent="#ff9f1c" rows={rows} mine={meId} isHost={isHost} spectator={spectator} onRematch={onRematch} onLobby={onLobby} onExit={onExit} rematchLabel={S.again} shareTitle={S.shareTitle} returnSecs={180} noPodium more={null}>
        <RolesBoard room={room} fin={fin} meId={meId} />
        <Chronicle room={room} fin={fin} />
        <VotesByDay room={room} fin={fin} />
        <Recap fin={fin} />
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.4)' }}>{S.resultsFoot}</p>
      </GameResults>
    </div>
  );
}
