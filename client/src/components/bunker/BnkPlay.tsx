import { useMemo, useRef, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { useBnkStore } from '@/store/bnkStore';
import type { BnkState, BnkPlayer, BnkCat, BnkSpecial } from '@/types/bnk';
import { S, CAT, CAT_ORDER, SPECIAL, PHASE_LABEL, PHASE_EMOJI } from './bnkStrings';
import { C, ACCENT, GREEN, RED, TimeBar, fmtSecs, useLeft, Trefoil, Dust, HazardBar, CardChip, MyCard, Panel } from './bnkUi';

export const nmOf = (room: BnkState) => (id: string): string => room.players.find(p => p.userId === id)?.nickname ?? '?';
const playerOf = (room: BnkState, id: string): BnkPlayer | undefined => room.players.find(p => p.userId === id);

/** The time the phase (or the turn) started with: the bar's full length. */
export function usePhaseTotal(room: BnkState): number {
  const key = `${room.id}:${room.phase}:${room.round}:${room.speaker?.index ?? 0}`;
  const ref = useRef<{ key: string; total: number }>({ key: '', total: 1 });
  if (ref.current.key !== key) ref.current = { key, total: Math.max(1000, room.left) };
  return ref.current.total;
}

export function Btn({ children, onClick, disabled, tone = 'main', testId, style }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'main' | 'ghost' | 'red' | 'green'; testId?: string; style?: object }) {
  const bg = tone === 'main' ? `linear-gradient(135deg,#ffd24a,${ACCENT})` : tone === 'red' ? 'linear-gradient(135deg,#ff6b5e,#d63a2e)' : tone === 'green' ? 'linear-gradient(135deg,#9af0a2,#3fbf5a)' : 'rgba(255,255,255,0.09)';
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} className="font-display font-black active:scale-95 transition-transform disabled:opacity-40"
      style={{ minHeight: 46, padding: '0 18px', borderRadius: 14, fontSize: 14.5, color: tone === 'ghost' || tone === 'red' ? '#fff' : '#1a1400', background: bg, border: `1.5px solid ${tone === 'ghost' ? C.line : 'rgba(255,255,255,.35)'}`, ...style }}>{children}</button>
  );
}

// ── One player on the table ─────────────────────────────────────────────────────

export type TileMode = 'view' | 'pick';
function Tile({ p, room, meId, mode, picked, allowed, onTap, counts }: { p: BnkPlayer; room: BnkState; meId: string; mode: TileMode; picked: boolean; allowed: boolean; onTap: () => void; counts?: number }) {
  const speaking = room.speaker?.id === p.userId;
  const out = !p.alive;
  const pick = mode === 'pick';
  return (
    <button onClick={onTap} disabled={pick && !allowed} data-testid={`bnk-tile-${p.nickname}`} data-alive={p.alive ? '1' : '0'} aria-pressed={picked}
      className="relative flex flex-col items-center text-left active:scale-[0.97] transition-transform"
      style={{ padding: '9px 6px 7px', borderRadius: 16, minWidth: 0, opacity: out ? 0.5 : p.connected && !p.left ? 1 : 0.55, filter: out ? 'grayscale(.9)' : undefined,
        background: picked ? 'rgba(245,179,1,.22)' : speaking ? 'rgba(126,224,129,.14)' : 'rgba(255,255,255,0.06)',
        border: `2px solid ${picked ? ACCENT : speaking ? GREEN : pick && allowed ? 'rgba(245,179,1,.45)' : 'rgba(255,255,255,.12)'}`,
        boxShadow: picked ? `0 0 18px ${ACCENT}77` : speaking ? `0 0 16px ${GREEN}55` : (pick && allowed) ? '0 0 10px rgba(245,179,1,.35)' : undefined, animation: pick && allowed && !picked ? 'bnkGlow 2.2s infinite' : undefined }}>
      <div className="relative">
        <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={42} />
        {out && <span className="absolute" style={{ right: -6, bottom: -4, fontSize: 16 }}>⛔</span>}
        {speaking && <span className="absolute" style={{ right: -6, bottom: -4, fontSize: 15 }}>{S.speaking}</span>}
      </div>
      <span className="font-display font-bold truncate w-full text-center" style={{ fontSize: 12, marginTop: 4, color: '#fff' }}><TableName userId={p.userId} name={p.nickname} /></span>
      <div className="flex flex-wrap justify-center" style={{ gap: 3, marginTop: 4, minHeight: 20, width: '100%' }}>
        {p.shown.slice(0, out ? 7 : 7).map((c, i) => <span key={i} title={`${CAT[c.cat].name}: ${c.text}`} style={{ fontSize: 13, lineHeight: 1, padding: '2px 3px', borderRadius: 7, background: `${CAT[c.cat].color}2a`, border: `1px solid ${CAT[c.cat].color}77` }}>{CAT[c.cat].emoji}</span>)}
        {p.shown.length === 0 && <span className="font-mono" style={{ fontSize: 12, color: 'rgba(255,255,255,.4)' }}>🔒</span>}
      </div>
      {p.shown[0] && !out && <span className="font-mono truncate w-full text-center" style={{ fontSize: 12, color: CAT.prof.color, marginTop: 3 }}>{p.shown.find(c => c.cat === 'prof')?.text.split(' · ')[0] ?? ''}</span>}
      {room.phase === 'vote' || room.phase === 'revote' ? (p.voted && !(picked && pick) && <span className="absolute font-black" style={{ left: 5, top: 3, fontSize: 12, color: GREEN }}>{S.votedMark}</span>) : null}
      {room.phase === 'reveal' && p.picked && p.alive && <span className="absolute font-black" style={{ left: 5, top: 3, fontSize: 12, color: GREEN }}>{S.pickedMark}</span>}
      {(room.phase === 'discussion' || room.phase === 'intro' || room.phase === 'outcome') && p.ready && <span className="absolute font-black" style={{ left: 5, top: 3, fontSize: 12, color: GREEN }}>{S.readyMark}</span>}
      {counts !== undefined && counts > 0 && <span className="absolute font-display font-black" style={{ right: 5, top: 3, fontSize: 12, color: '#1a1400', background: ACCENT, borderRadius: 9, padding: '0 6px' }}>{counts}</span>}
      {picked && pick && <span className="absolute font-display font-black" style={{ left: 4, top: 3, fontSize: 12, color: '#1a1400', background: ACCENT, borderRadius: 8, padding: '0 6px' }}>🗳 {S.voteMark}</span>}
      {p.userId === meId && <span className="absolute font-mono" style={{ left: 5, bottom: 4, fontSize: 12, color: ACCENT }}>{S.you.replace(' · ', '')}</span>}
      {p.bot && <span className="absolute" style={{ right: 4, bottom: 4, fontSize: 12, opacity: 0.6 }}>🤖</span>}
    </button>
  );
}

export function PlayersGrid({ room, meId, mode = 'view', allowed, picked, onTap, counts }: { room: BnkState; meId: string; mode?: TileMode; allowed?: string[]; picked?: string | null; onTap: (p: BnkPlayer) => void; counts?: Record<string, number> }) {
  return (
    <div className="grid" style={{ gridTemplateColumns: `repeat(${room.players.length <= 4 ? 2 : 3}, minmax(0, 1fr))`, gap: 7 }} data-testid="bnk-grid">
      {room.players.map(p => <Tile key={p.userId} p={p} room={room} meId={meId} mode={mode} picked={picked === p.userId} allowed={!allowed || allowed.includes(p.userId)} onTap={() => onTap(p)} counts={counts?.[p.userId]} />)}
    </div>
  );
}

// ── My cards ────────────────────────────────────────────────────────────────────

export function MyCards({ room, canOpen }: { room: BnkState; canOpen: boolean }) {
  const { reveal } = useBnkStore.getState();
  if (!room.me.playing || room.me.cards.length === 0) return null;
  return (
    <div data-testid="bnk-mine">
      <p className="font-display font-black" style={{ fontSize: 13, margin: '0 2px 6px', color: ACCENT }}>{S.mineTitle}</p>
      <div className="flex overflow-x-auto" style={{ gap: 8, margin: '0 -12px', padding: '2px 12px 8px', scrollPaddingInline: 12, scrollSnapType: 'x proximity' }}>
        {room.me.cards.map(c => <MyCard key={c.cat} cat={c.cat} text={c.text} shown={c.shown} canOpen={canOpen && room.me.mustPick} onOpen={() => { void reveal(c.cat); }} label={{ hidden: S.hidden, open: S.open, btn: S.openBtn, blind: S.blindCard }} testId={`bnk-card-${c.cat}`} />)}
      </div>
    </div>
  );
}

// ── The phase panels ────────────────────────────────────────────────────────────

export function Setup() {
  return (
    <div className="flex flex-col items-center text-center" style={{ gap: 12, padding: '36px 20px' }} data-testid="bnk-setup">
      <div style={{ animation: 'bnkSpin 6s linear infinite' }}><Trefoil size={84} /></div>
      <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT }}>{S.setupTitle}</p>
      <p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: C.mute }}>{S.setupSub}</p>
    </div>
  );
}

/** The catastrophe and the bunker: the dramatic reveal, line by line. */
export function ScenarioBody({ room, animate }: { room: BnkState; animate?: boolean }) {
  const sc = room.scenario;
  if (!sc) return null;
  const d = (i: number) => (animate ? { animation: `bnkType .7s ${0.25 + i * 0.5}s both` } : {});
  return (
    <div className="flex flex-col" style={{ gap: 10 }}>
      <div className="text-center" style={d(0)}>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: RED, letterSpacing: 3 }}>☢ {S.catastrophe.toUpperCase()} ☢</p>
        <p className="font-display font-black" style={{ fontSize: 24, margin: '4px 0 0', color: ACCENT, lineHeight: 1.15 }} data-testid="bnk-sc-title">{sc.title}</p>
      </div>
      <p className="font-display" style={{ fontSize: 14, lineHeight: 1.6, margin: 0, color: '#fff', ...d(1) }}>{sc.description}</p>
      <Panel style={{ ...d(2) }} glow="rgba(255,107,94,.5)"><p className="font-mono" style={{ fontSize: 12, margin: '0 0 3px', color: RED }}>🌍 {S.outside}</p><p className="font-display" style={{ fontSize: 13, lineHeight: 1.5, margin: 0, color: '#fff' }}>{sc.outside}</p></Panel>
      <Panel style={{ ...d(3) }} glow="rgba(245,179,1,.4)">
        <div className="flex items-center justify-between" style={{ marginBottom: 6 }}>
          <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: ACCENT }}>🚪 {S.bunker}</p>
          <span className="font-mono" style={{ fontSize: 12, color: '#fff', background: 'rgba(245,179,1,.2)', padding: '2px 8px', borderRadius: 10 }}>⏳ {S.introYears(sc.years)}</span>
        </div>
        <p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.55, margin: '0 0 4px', color: '#fff' }}><b style={{ color: C.mute }}>{S.bunkerSize}:</b> {sc.bunker.size}</p>
        <p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.55, margin: '0 0 4px', color: '#fff' }}><b style={{ color: C.mute }}>{S.supplies}:</b> {sc.bunker.supplies}</p>
        <p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.55, margin: '0 0 4px', color: '#fff' }}><b style={{ color: C.mute }}>{S.facilities}:</b> {sc.bunker.facilities.join(' · ')}</p>
        <p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.55, margin: 0, color: '#ffb4ab' }}><b>⚠ {S.problem}:</b> {sc.bunker.problem}</p>
      </Panel>
    </div>
  );
}

export function Intro({ room, stateAt, canPlay }: { room: BnkState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const total = usePhaseTotal(room);
  const { ready } = useBnkStore.getState();
  const humans = room.players.filter(p => p.connected && !p.left);
  const n = humans.filter(p => p.ready).length;
  return (
    <div className="relative" data-testid="bnk-intro" style={{ padding: '10px 16px 24px' }}>
      <Dust />
      <div className="relative flex flex-col" style={{ gap: 12 }}>
        <div className="flex justify-center"><Trefoil size={64} /></div>
        <ScenarioBody room={room} animate />
        <div style={{ animation: 'bnkType .6s 2.6s both', position: 'sticky', bottom: 62, margin: '0 46px', padding: '7px 10px 6px', borderRadius: 18, background: 'rgba(12,15,11,.94)', border: '1px solid rgba(245,179,1,.35)', backdropFilter: 'blur(6px)' }} className="flex flex-col items-center" >
          <div className="w-full"><TimeBar left={left} total={total} /></div>
          <p className="font-mono" style={{ fontSize: 12, margin: '5px 0 6px', color: C.mute }}>{fmtSecs(left)} წმ · {S.introWait(n, humans.length)}</p>
          {canPlay && <Btn onClick={() => { void ready(!room.me.ready); }} tone={room.me.ready ? 'ghost' : 'main'} testId="bnk-intro-ready" style={{ minWidth: 170 }}>{room.me.ready ? '✓ ' : ''}{S.introReady}</Btn>}
        </div>
      </div>
    </div>
  );
}

export function RevealPanel({ room, stateAt, canPlay }: { room: BnkState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const total = usePhaseTotal(room);
  const waiting = room.players.filter(p => p.alive && p.connected && !p.left && !p.picked && !p.bot).length;
  return (
    <Panel glow="rgba(245,179,1,.35)" testId="bnk-reveal">
      <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: ACCENT }}>{room.round === 1 ? S.revealTitle1 : S.revealTitle}</p>
      <p className="font-mono" style={{ fontSize: 12, margin: '3px 0 8px', color: C.mute }}>{canPlay && room.me.alive ? (room.me.mustPick ? S.revealSub : S.revealDone) : S.revealWait(waiting)}</p>
      <TimeBar left={left} total={total} />
    </Panel>
  );
}

export function TurnPanel({ room, stateAt, meId, canPlay }: { room: BnkState; stateAt: number; meId: string; canPlay: boolean }) {
  const sp = room.speaker;
  const left = useLeft(room.left, stateAt);
  const total = usePhaseTotal(room);
  const { endTurn } = useBnkStore.getState();
  const p = sp ? playerOf(room, sp.id) : undefined;
  if (!sp || !p) return null;
  const mine = sp.id === meId && canPlay;
  const tone = sp.kind === 'last' ? RED : sp.kind === 'defense' ? ACCENT : GREEN;
  const head = sp.kind === 'last' ? S.lastNow : sp.kind === 'defense' ? S.defenseNow : S.speakerNow;
  const hint = sp.kind === 'last' ? S.lastHint : sp.kind === 'defense' ? S.defenseHint : S.speechHint;
  const tied = room.tie?.tied ?? [];
  const lineup = sp.kind === 'speech' ? room.players.filter(q => q.alive).map(q => q.userId) : sp.kind === 'defense' ? tied : room.outcome?.out ?? [];
  const nextId = lineup[sp.index + 1];
  const nextP = nextId ? playerOf(room, nextId) : undefined;
  return (
    <Panel glow={`${tone}88`} testId="bnk-turn" style={{ textAlign: 'center' }}>
      <p className="font-mono" style={{ fontSize: 12, margin: 0, color: tone, letterSpacing: 1.5 }}>{head.toUpperCase()} · {S.speakerOf(sp.index + 1, sp.total)}</p>
      {sp.kind === 'defense' && room.tally?.first && (
        <p className="font-display font-bold" style={{ fontSize: 12, margin: '4px 0 0', color: C.mute }}>{S.tieTitle} {S.tieSub(room.tie?.slots ?? 1)} {tied.map(id => nmOf(room)(id)).join(', ')}</p>
      )}
      <div className="flex flex-col items-center" style={{ gap: 6, margin: '10px 0 6px', animation: 'bnkPop .5s both' }} key={sp.id}>
        <div style={{ borderRadius: '50%', boxShadow: `0 0 0 3px ${tone}, 0 0 26px ${tone}88`, animation: 'bnkGlow 1.6s infinite' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={74} /></div>
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: '#fff' }}><TableName userId={p.userId} name={p.nickname} /></p>
        <div className="flex flex-wrap justify-center" style={{ gap: 4, maxWidth: 330 }}>{p.shown.map((c, i) => <CardChip key={i} cat={c.cat} text={c.text} full />)}</div>
      </div>
      <p className="font-mono" style={{ fontSize: 12, margin: '2px 0 8px', color: mine ? '#fff' : C.mute }}>{mine ? S.speakerMe : hint}</p>
      <TimeBar left={left} total={total} hot={left < 6000} />
      <p className="font-display font-black" style={{ fontSize: 22, margin: '4px 0 0', color: left < 6000 ? RED : '#fff' }}>{fmtSecs(left)}</p>
      {mine && <Btn onClick={() => { void endTurn(); }} testId="bnk-end-turn" style={{ marginTop: 8, minWidth: 170 }}>{S.speakerDone}</Btn>}
      <p className="font-mono" style={{ fontSize: 12, margin: '8px 0 0', color: C.mute }} data-testid="bnk-next">{nextP ? S.nextUp(nextP.nickname) : sp.kind === 'last' ? S.lastOne : ''}</p>
    </Panel>
  );
}

export function DiscussionPanel({ room, stateAt, canPlay }: { room: BnkState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const total = usePhaseTotal(room);
  const { ready } = useBnkStore.getState();
  const who = room.players.filter(p => p.alive && p.connected && !p.left);
  const n = who.filter(p => p.ready).length;
  return (
    <Panel glow="rgba(76,196,255,.4)" testId="bnk-discussion" style={{ textAlign: 'center' }}>
      <p className="font-display font-black" style={{ fontSize: 17, margin: 0, color: '#8fd8ff' }}>💬 {S.discTitle}</p>
      <p className="font-mono" style={{ fontSize: 12, margin: '3px 0 8px', color: C.mute }}>{S.discSub}</p>
      <TimeBar left={left} total={total} />
      <p className="font-display font-black" style={{ fontSize: 24, margin: '4px 0' }}>{fmtSecs(left)}</p>
      <p className="font-mono" style={{ fontSize: 12, margin: '0 0 8px', color: C.mute }}>{S.discCount(n, who.length)}</p>
      {canPlay && room.me.alive && <Btn onClick={() => { void ready(!room.me.ready); }} tone={room.me.ready ? 'ghost' : 'green'} testId="bnk-ready">{room.me.ready ? S.discNotReady : S.discReady}</Btn>}
    </Panel>
  );
}

export function VotePanel({ room, stateAt, meId, canPlay }: { room: BnkState; stateAt: number; meId: string; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const total = usePhaseTotal(room);
  const revote = room.phase === 'revote';
  const mine = room.me.vote;
  const quota = room.tie?.slots ?? room.quota;
  const voters = room.players.filter(p => p.alive && p.connected && !p.left);
  const waiting = voters.filter(p => !p.voted);
  const names = waiting.slice(0, 3).map(p => p.nickname).join(', ') + (waiting.length > 3 ? ` +${waiting.length - 3}` : '');
  const hot = left < 6000;
  const iVote = canPlay && room.me.alive;
  return (
    <Panel glow="rgba(245,179,1,.45)" testId="bnk-vote" style={{ textAlign: 'center' }}>
      <div className="flex items-center justify-center" style={{ gap: 10 }}>
        <p className="font-display font-black" style={{ fontSize: 17, margin: 0, color: ACCENT }}>🗳 {revote ? S.revoteTitle : S.voteTitle}</p>
        <span className="font-display font-black" style={{ fontSize: 20, color: hot ? RED : '#fff' }} data-testid="bnk-vote-timer">{fmtSecs(left)}</span>
      </div>
      <p className="font-mono" style={{ fontSize: 12, margin: '3px 0 6px', color: C.mute }}>{revote ? S.revoteSub : S.voteSub}</p>
      <p className="font-display font-bold" style={{ fontSize: 13, margin: '0 0 8px', color: '#fff' }}>{S.voteLeave(quota)}</p>
      <TimeBar left={left} total={total} hot={hot} />
      {iVote && (
        <p className="font-display font-black" style={{ fontSize: 13.5, margin: '8px 0 0', padding: '6px 10px', borderRadius: 12, color: mine ? '#0e2a12' : C.mute, background: mine ? GREEN : 'rgba(255,255,255,.07)' }} data-testid="bnk-vote-mine">{mine ? S.voteMine(nmOf(room)(mine)) : S.voteNone}</p>
      )}
      <p className="font-mono" style={{ fontSize: 12, margin: '7px 0 0', color: waiting.length === 0 ? GREEN : C.mute }} data-testid="bnk-vote-wait">
        {S.voteCount(voters.length - waiting.length, voters.length)}{waiting.length === 0 ? ` · ${S.voteAll}` : ` · ${S.voteWaiting(names)}`}
      </p>
      {!iVote && <p className="font-mono" style={{ fontSize: 12, margin: '4px 0 0', color: C.mute }}>{S.voteSpectate}</p>}
    </Panel>
  );
}

const barW = (n: number, max: number): string => `${Math.max(8, Math.round((n / Math.max(1, max)) * 100))}%`;
function Bars({ room, votes, title }: { room: BnkState; votes: { votes: Array<{ from: string; to: string }>; counts: Record<string, number> }; title: string }) {
  const nm = nmOf(room);
  const rows = Object.entries(votes.counts).sort((a, b) => b[1] - a[1]);
  const max = rows[0]?.[1] ?? 1;
  return (
    <div className="flex flex-col" style={{ gap: 6 }}>
      <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{title}</p>
      {rows.length === 0 && <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>—</p>}
      {rows.map(([id, n], i) => (
        <div key={id} style={{ animation: `bnkRise .5s ${i * 0.35}s both` }}>
          <div className="flex items-center" style={{ gap: 8 }}>
            <span className="font-display font-bold truncate" style={{ width: 92, fontSize: 12.5, color: '#fff' }}>{nm(id)}</span>
            <div className="flex-1" style={{ height: 16, borderRadius: 8, background: 'rgba(255,255,255,.08)', overflow: 'hidden' }}><div style={{ ['--w' as any]: barW(n, max), height: '100%', borderRadius: 8, background: `linear-gradient(90deg,${ACCENT},#ff8a3c)`, animation: `bnkBar .8s ${0.2 + i * 0.35}s both` }} /></div>
            <span className="font-display font-black" style={{ width: 22, textAlign: 'right', fontSize: 13, color: ACCENT }}>{n}</span>
          </div>
          <p className="font-mono" style={{ fontSize: 12, margin: '1px 0 0 100px', color: 'rgba(255,255,255,.5)' }}>← {votes.votes.filter(v => v.to === id).map(v => nm(v.from)).join(', ')}</p>
        </div>
      ))}
    </div>
  );
}

/** The result of the vote, revealed together: the bars grow, then whoever leaves the bunker is shown, with everything they held. */
export function OutcomePanel({ room, stateAt, canPlay }: { room: BnkState; stateAt: number; canPlay: boolean }) {
  const o = room.outcome;
  const nm = nmOf(room);
  const left = useLeft(room.left, stateAt);
  const { ready } = useBnkStore.getState();
  const first = room.tally?.first, second = room.tally?.second;
  if (!o) return null;
  const who = room.players.filter(p => p.alive && p.connected && !p.left);
  const n = who.filter(p => p.ready).length;
  return (
    <Panel glow={o.out.length ? 'rgba(255,107,94,.55)' : 'rgba(255,255,255,.2)'} testId="bnk-outcome">
      <p className="font-display font-black text-center" style={{ fontSize: 17, margin: '0 0 8px', color: ACCENT }}>⚖️ {S.outcomeTitle}</p>
      <div className="flex flex-col" style={{ gap: 12 }}>
        <div className="flex flex-col items-center" style={{ gap: 8, animation: 'bnkRise .6s .5s both' }}>
          {o.out.length > 0 ? o.out.map(id => {
            const p = playerOf(room, id);
            return p ? (
              <div key={id} className="flex flex-col w-full" style={{ gap: 8, padding: '10px 12px', borderRadius: 16, background: 'rgba(255,107,94,.15)', border: '1.5px solid rgba(255,107,94,.6)', animation: 'bnkShake .7s .8s both' }} data-testid="bnk-out-row">
                <div className="flex items-center" style={{ gap: 10 }}>
                  <div style={{ animation: 'bnkOut 1.2s 1s both' }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={48} /></div>
                  <div className="min-w-0"><p className="font-display font-black truncate" style={{ fontSize: 16, margin: 0, color: '#fff' }}><TableName userId={p.userId} name={nm(id)} /></p><p className="font-mono" style={{ fontSize: 12, margin: 0, color: RED }}>⛔ {S.outcomeLeaves}</p></div>
                </div>
                <div style={{ animation: 'bnkRise .6s 1.6s both' }}>
                  <p className="font-mono" style={{ fontSize: 12, margin: '0 0 4px', color: C.mute }}>{S.outCards}</p>
                  <div className="flex flex-wrap" style={{ gap: 4 }} data-testid="bnk-out-cards">{p.shown.map((c, i) => <CardChip key={i} cat={c.cat} text={c.text} full />)}</div>
                </div>
              </div>
            ) : null;
          }) : <p className="font-display font-bold text-center" style={{ fontSize: 14, margin: 0, color: '#fff' }}>{o.kind === 'cancel' ? S.outcomeCancel : o.kind === 'carry' ? S.outcomeCarry(o.carried) : S.outcomeNone}</p>}
          {o.kind === 'random' && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.outcomeRandom}</p>}
          {o.out.length > 0 && o.carried > 0 && <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.carried(o.carried)}</p>}
        </div>
        <div className="flex flex-col items-center" style={{ gap: 6, animation: 'bnkRise .5s 2s both' }}>
          {canPlay && room.me.alive && <Btn onClick={() => { void ready(!room.me.ready); }} tone={room.me.ready ? 'ghost' : 'main'} testId="bnk-continue" style={{ minWidth: 190 }}>{room.me.ready ? '✓ ' : ''}{S.goOn}</Btn>}
          <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute }}>{o.out.length > 0 ? `${S.outLastWord} · ` : ''}{room.me.ready ? S.goOnWait(n, who.length) : S.goOnAuto(Math.ceil(left / 1000))}</p>
        </div>
        <div className="flex flex-col" style={{ gap: 10, paddingTop: 4, borderTop: '1px solid rgba(255,255,255,.1)' }}>
          {first && <Bars room={room} votes={first} title={o.tied.length ? S.phVote : S.outVotes} />}
          {second && <Bars room={room} votes={second} title={S.phRevote} />}
        </div>
      </div>
    </Panel>
  );
}

export function Ending({ room }: { room: BnkState }) {
  const nm = nmOf(room);
  return (
    <div className="relative flex flex-col items-center text-center" style={{ gap: 12, padding: '26px 16px' }} data-testid="bnk-ending">
      <Dust />
      <div style={{ animation: 'bnkSpin 8s linear infinite' }}><Trefoil size={70} /></div>
      <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT }}>{S.endingTitle}</p>
      <p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: C.mute, maxWidth: 300 }}>{S.endingSub}</p>
      <p className="font-display font-bold" style={{ fontSize: 13, margin: '6px 0 0', color: GREEN }}>{S.endingSurvivors}</p>
      <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
        {(room.ending?.survivors ?? []).map((id, i) => { const p = playerOf(room, id); return p ? <span key={id} className="flex items-center font-display font-bold" style={{ gap: 6, padding: '4px 10px 4px 4px', borderRadius: 20, fontSize: 13, background: 'rgba(126,224,129,.15)', border: `1px solid ${GREEN}88`, animation: `bnkPop .5s ${i * 0.2}s both` }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={26} />{nm(id)}</span> : null; })}
      </div>
    </div>
  );
}

// ── Sheets ──────────────────────────────────────────────────────────────────────

export function Sheet({ title, onClose, children, testId }: { title: string; onClose: () => void; children: ReactNode; testId?: string }) {
  return (
    <div className="fixed inset-0 z-[790] flex items-end justify-center" style={{ background: 'rgba(5,6,4,.72)' }} onClick={onClose} data-testid={testId}>
      <div className="w-full overflow-y-auto" style={{ maxWidth: 460, maxHeight: '86%', background: 'rgba(18,20,14,.99)', borderRadius: '22px 22px 0 0', padding: '14px 14px 24px', border: `1px solid ${ACCENT}66`, animation: 'bnkRise .3s both' }} onClick={e => e.stopPropagation()}>
        <div className="flex items-center" style={{ marginBottom: 8 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 16, margin: 0, color: ACCENT }}>{title}</p>
          <button onClick={onClose} aria-label="დახურვა" style={{ fontSize: 18, color: '#fff', width: 44, height: 44 }}>✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function InfoSheet({ room, onClose }: { room: BnkState; onClose: () => void }) {
  return <Sheet title={S.catInfo} onClose={onClose} testId="bnk-info"><ScenarioBody room={room} /></Sheet>;
}

export function LogSheet({ room, onClose }: { room: BnkState; onClose: () => void }) {
  const lines = [...room.log].reverse();
  return (
    <Sheet title={S.logTitle} onClose={onClose} testId="bnk-log">
      {lines.length === 0 ? <p className="font-mono" style={{ fontSize: 12.5, color: C.mute }}>{S.logEmpty}</p> : (
        <div className="flex flex-col" style={{ gap: 6 }}>{lines.map(l => <p key={l.n} className="font-display" style={{ fontSize: 12.5, lineHeight: 1.45, margin: 0, padding: '6px 10px', borderRadius: 12, background: 'rgba(255,255,255,.06)', color: '#fff' }}>{l.text}</p>)}</div>
      )}
    </Sheet>
  );
}

/** One player's revealed cards in full (everything, if they are out). */
export function PlayerSheet({ room, p, onMenu, onClose }: { room: BnkState; p: BnkPlayer; onMenu: () => void; onClose: () => void }) {
  return (
    <Sheet title={S.cardsOf(p.nickname)} onClose={onClose} testId="bnk-player-sheet">
      <div className="flex items-center" style={{ gap: 10, marginBottom: 10 }}>
        <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={44} />
        <div className="flex-1 min-w-0"><p className="font-display font-black truncate" style={{ fontSize: 15, margin: 0, color: '#fff' }}><TableName userId={p.userId} name={p.nickname} /></p>{!p.alive && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: RED }}>{S.out} · {S.outRound(p.outRound ?? 0)}</p>}</div>
        {!p.bot && <button onClick={onMenu} className="font-display font-bold" style={{ height: 44, padding: '0 14px', borderRadius: 12, fontSize: 13, color: '#fff', background: 'rgba(255,255,255,.12)', border: `1px solid ${C.line}` }}>{S.menuBtn}</button>}
      </div>
      <div className="flex flex-col" style={{ gap: 6 }}>
        {p.shown.length === 0 && <p className="font-mono" style={{ fontSize: 12.5, color: C.mute }}>{S.noneShown}</p>}
        {CAT_ORDER.map(cat => { const c = p.shown.find(x => x.cat === cat); if (!c) return null; const m = CAT[cat]; return (
          <div key={cat} className="flex items-start" style={{ gap: 8, padding: '7px 10px', borderRadius: 13, background: `${m.color}1c`, border: `1px solid ${m.color}55` }}>
            <span style={{ fontSize: 18 }}>{m.emoji}</span>
            <div><p className="font-mono" style={{ fontSize: 12, margin: 0, color: m.color }}>{m.name}</p><p className="font-display font-bold" style={{ fontSize: 13, lineHeight: 1.4, margin: 0, color: '#fff' }}>{c.text}</p></div>
          </div>); })}
      </div>
    </Sheet>
  );
}

/** The special card: what it does, what it needs, and the button. The server decides whether it works. */
export function SpecialSheet({ room, meId, onClose }: { room: BnkState; meId: string; onClose: () => void }) {
  const sp = room.me.special;
  const { special } = useBnkStore.getState();
  const [target, setTarget] = useState<string | null>(null);
  const [cat, setCat] = useState<BnkCat | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!sp) return null;
  const meta = SPECIAL[sp.kind as BnkSpecial];
  const selfPeek = sp.kind === 'peek' && room.settings.hideOwn;
  const others = room.players.filter(p => p.alive && (p.userId !== meId || selfPeek));
  const t = others.find(p => p.userId === target);
  const catsHere: BnkCat[] = meta.cat === 'mine' ? room.me.cards.filter(c => !c.shown).map(c => c.cat) : meta.cat === 'theirs' && t ? CAT_ORDER.filter(c => !t.shown.some(s => s.cat === c)) : [];
  const ready = (!meta.target || !!target) && (!meta.cat || !!cat);
  const noVote = (sp.kind === 'immunity' || sp.kind === 'double_vote' || sp.kind === 'veto') && room.quota <= 0;
  const voting = room.phase === 'vote' || room.phase === 'revote' || room.phase === 'outcome' || room.phase === 'last' || room.phase === 'ending';
  const use = async () => {
    setBusy(true); setErr(null);
    const ok = await special({ target: target ?? undefined, cat: cat ?? undefined });
    setBusy(false);
    if (ok) onClose(); else setErr(useBnkStore.getState().error ?? 'error');
  };
  return (
    <Sheet title={S.spTitle} onClose={onClose} testId="bnk-special">
      <div className="flex items-center" style={{ gap: 12, padding: '10px 12px', borderRadius: 16, background: 'rgba(245,179,1,.14)', border: `1.5px solid ${ACCENT}88` }}>
        <span style={{ fontSize: 34 }}>{meta.emoji}</span>
        <div><p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: ACCENT }} data-testid="bnk-special-name">{meta.name}</p><p className="font-display" style={{ fontSize: 12.5, lineHeight: 1.5, margin: '2px 0 0', color: '#fff' }}>{meta.desc}</p></div>
      </div>
      <p className="font-mono" style={{ fontSize: 12, margin: '8px 2px', color: C.mute }}>{sp.used ? S.spUsed : voting ? S.spNotNow : noVote ? S.noVoteRound : S.spOnce}</p>
      {!sp.used && !voting && !noVote && (<>
        {meta.target && (<>
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '6px 0 4px' }}>{S.spPickTarget}</p>
          <div className="flex flex-wrap" style={{ gap: 6 }}>{others.map(p => <button key={p.userId} onClick={() => { setTarget(p.userId); setCat(null); }} data-testid={`bnk-sp-target-${p.nickname}`} className="font-display font-bold" style={{ minHeight: 44, padding: '6px 12px', borderRadius: 12, fontSize: 13, color: target === p.userId ? '#1a1400' : '#fff', background: target === p.userId ? ACCENT : 'rgba(255,255,255,.09)', border: `1px solid ${target === p.userId ? ACCENT : C.line}` }}>{p.userId === meId ? `${S.blindMark} ${S.spSelf}` : p.nickname}</button>)}</div>
        </>)}
        {meta.cat && (meta.cat === 'mine' || target) && (<>
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '8px 0 4px' }}>{meta.cat === 'mine' ? S.spPickMine : S.spPickTheirs}</p>
          <div className="flex flex-wrap" style={{ gap: 6 }}>{catsHere.map(c => <button key={c} onClick={() => setCat(c)} data-testid={`bnk-sp-cat-${c}`} className="font-display font-bold" style={{ minHeight: 44, padding: '6px 12px', borderRadius: 12, fontSize: 13, color: cat === c ? '#1a1400' : '#fff', background: cat === c ? CAT[c].color : 'rgba(255,255,255,.09)', border: `1px solid ${cat === c ? CAT[c].color : C.line}` }}>{CAT[c].emoji} {CAT[c].name}</button>)}</div>
        </>)}
        {err && <p className="font-mono" style={{ fontSize: 12, color: RED, margin: '8px 0 0' }} role="alert">{err}</p>}
        <div style={{ marginTop: 12 }}><Btn onClick={() => { void use(); }} disabled={!ready || busy} testId="bnk-special-use" style={{ width: '100%' }}>⚡ {S.spUse}</Btn></div>
      </>)}
      {room.me.intel.length > 0 && (
        <div style={{ marginTop: 14 }} data-testid="bnk-intel">
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '0 0 4px' }}>{S.spIntel}</p>
          {room.me.intel.map((i, k) => <p key={k} className="font-display font-bold" style={{ fontSize: 12.5, margin: '0 0 4px', padding: '6px 10px', borderRadius: 12, background: 'rgba(76,196,255,.14)', color: '#fff' }}>🔍 {S.spIntelRow(nmOf(room)(i.target), CAT[i.cat].name, i.text)}</p>)}
        </div>
      )}
    </Sheet>
  );
}

export const topBarLabel = (room: BnkState): string => `${PHASE_EMOJI[room.phase]} ${PHASE_LABEL[room.phase]}`;
export const useMemoCounts = (room: BnkState): Record<string, number> | undefined => useMemo(() => (room.phase === 'outcome' || room.phase === 'last' ? room.tally?.second?.counts ?? room.tally?.first?.counts : undefined), [room.phase, room.tally]);
