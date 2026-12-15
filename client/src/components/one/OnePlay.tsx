import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { useOneStore } from '@/store/oneStore';
import type { OneState, OneInfo, OneRole } from '@/types/one';
import { S, ROLE, STEP_WAKE, ACT_PROMPT, noteText } from './oneStrings';
import { C, ACCENT, MOON, RED, TOWN, Moon, Stars, RoleCard, TimeBar, fmtSecs, useLeft } from './oneUi';

/** The length a phase had when it began (the time left the first time this screen saw it): the bar's full width. */
function useTotal(key: string, left: number): number {
  const r = useRef({ key, total: left });
  if (r.current.key !== key) r.current = { key, total: left };
  if (left > r.current.total) r.current.total = left;
  return Math.max(1, r.current.total);
}

type Player = OneState['players'][number];
export const nmOf = (room: OneState) => (id: string): string => room.players.find(p => p.userId === id)?.nickname ?? '?';
const card = (extra?: object) => ({ borderRadius: 16, background: 'rgba(255,255,255,0.07)', border: `1px solid ${C.line}`, padding: '10px 12px', ...extra });

function Btn({ children, onClick, disabled, tone = 'main', testId, style }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'main' | 'ghost' | 'red'; testId?: string; style?: object }) {
  const bg = tone === 'main' ? `linear-gradient(135deg,${ACCENT},#7c5ce0)` : tone === 'red' ? `linear-gradient(135deg,${RED},#e11d48)` : 'rgba(255,255,255,0.08)';
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} className="font-display font-black active:scale-95 transition-transform disabled:opacity-40"
      style={{ minHeight: 46, padding: '0 16px', borderRadius: 14, fontSize: 14.5, color: '#fff', background: bg, border: `1.5px solid ${tone === 'ghost' ? C.line : 'rgba(255,255,255,.25)'}`, ...style }}>{children}</button>
  );
}

/** One player as a tappable chip: face, name, and a small mark. */
function Chip({ p, on, mark, onClick, disabled, testId, dim }: { p: Player; on?: boolean; mark?: ReactNode; onClick?: () => void; disabled?: boolean; testId?: string; dim?: boolean }) {
  return (
    <button onClick={onClick} disabled={disabled || !onClick} data-testid={testId} aria-pressed={on}
      className="relative flex flex-col items-center active:scale-95 transition-transform"
      style={{ width: 84, padding: '8px 4px 6px', borderRadius: 16, opacity: dim || !p.connected ? 0.55 : 1, background: on ? `${ACCENT}33` : 'rgba(255,255,255,0.06)', border: `2px solid ${on ? ACCENT : 'rgba(255,255,255,.12)'}`, boxShadow: on ? `0 0 18px ${ACCENT}77` : undefined }}>
      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={40} />
      <span className="font-display font-bold truncate w-full text-center" style={{ fontSize: 12, marginTop: 3, color: '#fff' }}><TableName userId={p.userId} name={p.nickname} /></span>
      {mark && <span className="absolute" style={{ right: 4, top: 2, fontSize: 14 }}>{mark}</span>}
    </button>
  );
}

// ── The deal ────────────────────────────────────────────────────────────────────

export function Deal({ room, stateAt }: { room: OneState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const mine = room.me.notes.find(n => n.i.k === 'start')?.i as Extract<OneInfo, { k: 'start' }> | undefined;
  const secs = Math.ceil(left / 1000);
  const total = useTotal(`deal:${room.id}`, room.left);
  return (
    <div className="flex flex-col items-center text-center" style={{ gap: 10, padding: '18px 16px' }} data-testid="one-deal">
      <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: MOON }}>{mine ? S.dealTitle : S.phDeal}</p>
      {mine ? (
        <>
          <RoleCard role={mine.role} size="lg" testId="one-my-card" anim="oneFlip .7s both" ring={ROLE[mine.role].color} />
          <p className="font-display font-bold" style={{ fontSize: 14.5, margin: 0, color: '#fff' }}>{ROLE[mine.role].name}</p>
          <p className="font-mono" style={{ fontSize: 12, margin: 0, maxWidth: 300, color: C.mute, lineHeight: 1.5 }}>{ROLE[mine.role].long}</p>
          <p className="font-mono" style={{ fontSize: 12.5, margin: 0, color: MOON }}>{S.dealSub(secs)}</p>
        </>
      ) : <><RoleCard role={null} size="lg" /><p className="font-mono" style={{ fontSize: 12.5, color: C.mute }}>{S.dealSpec}</p></>}
      <div style={{ width: 240 }}><TimeBar left={left} total={total} /></div>
    </div>
  );
}

// ── The night ───────────────────────────────────────────────────────────────────

const others = (room: OneState, meId: string): Player[] => room.players.filter(p => p.userId !== meId);

function MidPick({ onPick, picked, disabled }: { onPick: (i: number) => void; picked?: number[]; disabled?: boolean }) {
  return (
    <div className="flex justify-center" style={{ gap: 12 }}>
      {[0, 1, 2].map(i => (
        <button key={i} disabled={disabled} onClick={() => onPick(i)} data-testid={`one-mid-${i}`} className="flex flex-col items-center active:scale-95 transition-transform" style={{ gap: 4 }}>
          <RoleCard role={null} size="sm" ring={picked?.includes(i) ? MOON : undefined} />
          <span className="font-mono" style={{ fontSize: 10.5, color: picked?.includes(i) ? MOON : C.mute }}>№{i + 1}</span>
        </button>
      ))}
    </div>
  );
}

/** The choice of the one whose step it is. Nobody else is ever sent this. */
function ActionPanel({ room, meId }: { room: OneState; meId: string }) {
  const act = room.me.act!;
  const { act: send } = useOneStore.getState();
  const [tab, setTab] = useState<'player' | 'mid'>('player');
  const [picked, setPicked] = useState<string[]>([]);
  const [mids, setMids] = useState<number[]>([]);
  const list = others(room, meId);
  if (act.done) return <p className="font-display font-bold text-center" style={{ fontSize: 14, margin: 0, color: TOWN }} data-testid="one-act-done">{S.actDone} <span className="font-mono" style={{ color: C.mute, fontSize: 11.5 }}>· {S.actDoneWait}</span></p>;
  const players = (onPick: (id: string) => void, sel: string[] = []) => (
    <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
      {list.map(p => <Chip key={p.userId} p={p} on={sel.includes(p.userId)} onClick={() => onPick(p.userId)} testId={`one-target-${p.userId}`} />)}
    </div>
  );
  let body: ReactNode = null;
  if (act.kind === 'lone' || act.kind === 'drunk') body = <MidPick onPick={i => { void send({ mid: i }); }} />;
  else if (act.kind === 'pickpocket') body = players(id => { void send({ target: id }); });
  else if (act.kind === 'intriguer') {
    body = (<>
      {players(id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id].slice(-2))), picked)}
      <div className="flex items-center justify-center" style={{ gap: 10 }}>
        <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{S.actIntrigPicked(picked.length)}</span>
        <Btn disabled={picked.length !== 2} onClick={() => { void send({ a: picked[0], b: picked[1] }); }} testId="one-act-confirm">{S.actConfirm}</Btn>
      </div>
    </>);
  } else {
    body = (<>
      <div className="flex justify-center" style={{ gap: 8 }}>
        {(['player', 'mid'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)} aria-pressed={tab === t} data-testid={`one-det-${t}`} className="font-display font-bold"
            style={{ padding: '6px 12px', borderRadius: 12, fontSize: 12.5, color: tab === t ? '#1b1545' : '#fff', background: tab === t ? MOON : 'rgba(255,255,255,0.08)' }}>{t === 'player' ? S.actDetPlayer : S.actDetMid}</button>
        ))}
      </div>
      {tab === 'player' ? players(id => { void send({ player: id }); }) : (<>
        <MidPick picked={mids} onPick={i => setMids(m => (m.includes(i) ? m.filter(x => x !== i) : [...m, i].slice(-2)))} />
        <div className="flex justify-center"><Btn disabled={mids.length !== 2} onClick={() => { void send({ mid: mids }); }} testId="one-act-confirm">{S.actConfirm}</Btn></div>
      </>)}
    </>);
  }
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid={`one-act-${act.kind}`}>
      <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, color: '#fff', lineHeight: 1.45 }}>{ACT_PROMPT[act.kind]}</p>
      {body}
      <p className="font-mono text-center" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{S.timeoutNote}</p>
    </div>
  );
}

export function NoteLine({ n, room, fresh }: { n: { s: number; i: OneInfo }; room: OneState; fresh?: boolean }) {
  const t = noteText(n.i, nmOf(room));
  return (
    <div className="flex items-center" style={{ gap: 10, ...card({ padding: '8px 10px' }), animation: fresh ? 'oneRise .5s both' : undefined }} data-testid={`one-note-${n.i.k}`}>
      <span style={{ fontSize: 20 }}>{t.icon}</span>
      <span className="font-display font-bold flex-1" style={{ fontSize: 13, color: '#fff', lineHeight: 1.35 }}>{t.text}{t.role ? <> <b style={{ color: ROLE[t.role].color }}>{ROLE[t.role].name}</b></> : null}</span>
      {t.role && <RoleCard role={t.role} size="xs" anim="oneFlip .6s .15s both" />}
    </div>
  );
}

export function Night({ room, stateAt, meId, canPlay }: { room: OneState; stateAt: number; meId: string; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const role = room.stepRole!;
  const mine = room.me.notes.filter(n => n.s === room.step && n.i.k !== 'start');
  const acting = canPlay && !!room.me.act;
  const list = room.stepList.length ? room.stepList : [role];
  const total = room.settings.step * 1000;
  // Overall progress of the night (smooth): finished steps + the part of this one that has passed.
  const frac = Math.min(1, (room.step + 1 - Math.min(1, left / total)) / list.length);
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="one-night" data-step={role}>
      <Stars />
      <div className="relative flex flex-col items-center" style={{ gap: 8, padding: '14px 16px 120px' }}>
        <Moon size={acting ? 64 : 96} />
        <p className="font-display font-black text-center" style={{ fontSize: 19, margin: 0, color: MOON, textShadow: '0 2px 16px rgba(0,0,0,.6)', lineHeight: 1.25 }} data-testid="one-step-head" key={role}>
          <span style={{ animation: 'oneRise .45s both', display: 'inline-block' }}>{S.nightWho(STEP_WAKE[role])}</span>
        </p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: acting ? MOON : C.mute }}>{acting ? S.yourTurn : S.nightSub}</p>
        <div className="w-full" style={{ maxWidth: 320, marginTop: 6 }} data-testid="one-night-progress" aria-label={S.step(room.step + 1, list.length)}>
          <div className="flex items-center justify-between" style={{ gap: 4 }}>
            {list.map((r, i) => {
              const now = i === room.step, done = i < room.step;
              return (
                <span key={r} className="flex flex-col items-center" style={{ flex: 1, gap: 2, opacity: done ? 0.5 : now ? 1 : 0.4 }}>
                  <span style={{ fontSize: now ? 22 : 16, lineHeight: 1, filter: now ? `drop-shadow(0 0 8px ${MOON})` : undefined, transition: 'all .3s' }}>{ROLE[r].emoji}</span>
                  <span style={{ width: 5, height: 5, borderRadius: 3, background: done ? ACCENT : now ? MOON : 'rgba(255,255,255,.3)' }} />
                </span>
              );
            })}
          </div>
          <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,.14)', overflow: 'hidden', marginTop: 4 }}>
            <div style={{ height: '100%', width: `${frac * 100}%`, background: `linear-gradient(90deg,${ACCENT},${MOON})`, transition: 'width .3s linear' }} />
          </div>
          <p className="font-mono text-center" style={{ fontSize: 11, margin: '4px 0 0', color: C.mute }}>{S.step(room.step + 1, list.length)} · {fmtSecs(left)} წმ</p>
        </div>
        {(acting || mine.length > 0) && (
          <div className="w-full flex flex-col" style={{ gap: 10, maxWidth: 420, marginTop: 8, padding: 12, borderRadius: 20, background: 'rgba(20,16,48,.82)', border: `1.5px solid ${ACCENT}`, boxShadow: `0 0 30px ${ACCENT}44` }} data-testid="one-my-step">
            {acting && <ActionPanel room={room} meId={meId} />}
            {mine.map((n, i) => <NoteLine key={`${n.s}-${i}`} n={n} room={room} fresh />)}
          </div>
        )}
      </div>
    </div>
  );
}

// ── The day ─────────────────────────────────────────────────────────────────────

export function NotesList({ room }: { room: OneState }) {
  const notes = room.me.notes;
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="one-notes">
      {notes.length === 0 ? <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{S.notesNone}</p> : notes.map((n, i) => <NoteLine key={i} n={n} room={room} />)}
    </div>
  );
}

export function Day({ room, stateAt, canPlay, onNotes }: { room: OneState; stateAt: number; canPlay: boolean; onNotes: () => void }) {
  const left = useLeft(room.left, stateAt);
  const here = room.players.filter(p => p.connected && !p.left);
  const nReady = here.filter(p => p.ready).length;
  const { ready } = useOneStore.getState();
  const voteIn = room.voteIn === null ? null : Math.max(0, room.voteIn - (Date.now() - stateAt));
  const warn = voteIn === null && left > 0 && left <= 10_000;
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-day">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '8px 16px 130px' }}>
        {voteIn !== null ? (
          <p className="font-display font-black text-center" style={{ fontSize: 17, margin: 0, padding: '8px 14px', borderRadius: 14, color: '#1b1545', background: `linear-gradient(135deg,${MOON},#f5b942)`, animation: 'onePop .4s both' }} role="status" data-testid="one-all-ready">{S.allReady(Math.max(1, Math.ceil(voteIn / 1000)))}</p>
        ) : warn ? (
          <p className="font-display font-black text-center" style={{ fontSize: 16, margin: 0, padding: '8px 14px', borderRadius: 14, color: '#fff', background: `linear-gradient(135deg,${RED},#e11d48)`, animation: 'oneShake .5s both' }} role="status" data-testid="one-day-warn">{S.dayWarn(Math.ceil(left / 1000))}</p>
        ) : null}
        <p className="font-display font-black" style={{ fontSize: 40, margin: 0, color: MOON, lineHeight: 1 }} data-testid="one-day-timer">{fmtSecs(left)}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={room.settings.day * 1000} hot={left < 20_000} /></div>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 320 }}>{S.daySub}</p>
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
          {room.players.map(p => <Chip key={p.userId} p={p} mark={p.ready ? '✓' : undefined} dim={p.left} />)}
        </div>
        {canPlay && (
          <div className="flex flex-col items-center w-full" style={{ gap: 8, maxWidth: 360 }}>
            <Btn tone="ghost" onClick={onNotes} testId="one-notes-btn" style={{ width: '100%' }}>{S.notesBtn}</Btn>
            <Btn tone={room.me.ready ? 'ghost' : 'main'} onClick={() => { void ready(!room.me.ready); }} testId="one-ready" style={{ width: '100%' }}>{room.me.ready ? S.readyOn : S.readyBtn}</Btn>
            <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{S.readyN(nReady, here.length)}</p>
          </div>
        )}
        <p className="font-mono text-center" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>💬 ↘</p>
      </div>
    </div>
  );
}

// ── The vote ────────────────────────────────────────────────────────────────────

export function Vote({ room, stateAt, meId, canPlay }: { room: OneState; stateAt: number; meId: string; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { vote } = useOneStore.getState();
  const here = room.players.filter(p => p.connected && !p.left);
  const n = here.filter(p => p.voted).length;
  const waiting = here.filter(p => !p.voted);
  const total = useTotal(`vote:${room.id}`, room.left);
  const allIn = here.length > 0 && waiting.length === 0;
  const nm = nmOf(room);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-vote">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '8px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: RED }}>🗳 {S.voteTitle}</p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 320 }}>{canPlay ? S.voteSub : S.voteSpec}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={total} hot={left < 10_000} /></div>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{fmtSecs(left)} · {S.votedN(n, here.length)}</p>
        {allIn && <p className="font-display font-black text-center" style={{ fontSize: 14, margin: 0, color: MOON, animation: 'onePop .4s both' }} role="status" data-testid="one-all-voted">{S.allVoted}</p>}
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
          {room.players.map(p => {
            const me = p.userId === meId;
            return <Chip key={p.userId} p={p} on={room.me.vote === p.userId} mark={room.me.vote === p.userId ? '🗳' : p.voted ? '✓' : undefined} dim={p.left}
              onClick={canPlay && !me ? () => { void vote(p.userId); } : undefined} testId={`one-vote-${p.userId}`} />;
          })}
        </div>
        {canPlay && (
          <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, padding: '7px 12px', borderRadius: 12, color: room.me.vote ? '#0b3b36' : '#fff', background: room.me.vote ? TOWN : 'rgba(255,255,255,.1)' }} role="status" data-testid="one-vote-status">
            {room.me.vote ? <>{S.voteSaved(nm(room.me.vote))} <span style={{ fontWeight: 600, opacity: 0.8 }}>· {S.change}</span></> : S.voteNone}
          </p>
        )}
        {waiting.length > 0 && n > 0 && (
          <p className="font-mono text-center" style={{ fontSize: 11, margin: 0, color: C.mute, maxWidth: 330 }} data-testid="one-not-voted">{S.notVotedYet}: {waiting.map(p => p.nickname).join(', ')}</p>
        )}
      </div>
    </div>
  );
}

// ── The vote reveal (who voted whom), then the death screen (who died, who won) ──

/** "გაგრძელება" for everybody, and how long until it goes on by itself. */
function ContinueBar({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { ready } = useOneStore.getState();
  const here = room.players.filter(p => p.connected && !p.left);
  const n = here.filter(p => p.ready).length;
  return (
    <div className="flex flex-col items-center w-full" style={{ gap: 6, maxWidth: 360, marginTop: 8 }} data-testid="one-continue">
      {canPlay && <Btn tone={room.me.ready ? 'ghost' : 'main'} onClick={() => { void ready(!room.me.ready); }} testId="one-continue-btn" style={{ width: '100%' }}>{room.me.ready ? S.continueOn : S.continueBtn}</Btn>}
      <p className="font-mono text-center" style={{ fontSize: 11, margin: 0, color: C.mute }}>{S.continueN(n, here.length)} · {S.autoIn(Math.ceil(left / 1000))}</p>
    </div>
  );
}

export function Reveal({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const r = room.reveal;
  const nm = nmOf(room);
  const byTarget = useMemo(() => (r ? Object.entries(r.counts).sort((a, b) => b[1] - a[1]) : []), [r]);
  if (!r) return null;
  const T1 = r.votes.length * 0.32 + 0.5;
  const max = Math.max(1, ...Object.values(r.counts));
  const silent = room.players.filter(p => !p.left && !r.votes.some(v => v.from === p.userId));
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-reveal">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '8px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 21, margin: 0, color: RED }}>🗳 {S.revealTitle}</p>
        <div className="w-full flex flex-col" style={{ gap: 4, maxWidth: 400 }}>
          {r.votes.map((v, i) => (
            <div key={v.from} className="flex items-center font-display font-bold" style={{ gap: 8, fontSize: 13, color: '#fff', padding: '4px 10px', borderRadius: 10, background: 'rgba(255,255,255,.06)', animation: `oneRise .35s ${i * 0.32}s both` }}>
              <span className="truncate" style={{ flex: 1, textAlign: 'right' }}><TableName userId={v.from} name={nm(v.from)} /></span><span style={{ color: RED }}>→</span><span className="truncate" style={{ flex: 1 }}><TableName userId={v.to} name={nm(v.to)} /></span>
            </div>
          ))}
          {silent.length > 0 && <p className="font-mono text-center" style={{ fontSize: 11, margin: '2px 0 0', color: C.mute, animation: `oneRise .35s ${r.votes.length * 0.32}s both` }}>{S.noVoteFrom}: {silent.map(p => p.nickname).join(', ')}</p>}
        </div>
        <div className="w-full flex flex-col" style={{ gap: 6, maxWidth: 400, animation: `oneRise .5s ${T1}s both` }}>
          {byTarget.map(([id, n]) => (
            <div key={id} className="flex items-center" style={{ gap: 8 }}>
              <span className="font-display font-bold truncate" style={{ width: 96, fontSize: 12.5, color: '#fff' }}><TableName userId={id} name={nm(id)} /></span>
              <div style={{ flex: 1, height: 14, borderRadius: 7, background: 'rgba(255,255,255,.08)', overflow: 'hidden' }}><div style={{ width: `${(n / max) * 100}%`, height: '100%', background: n >= 2 ? RED : C.mute, borderRadius: 7 }} /></div>
              <span className="font-display font-black" style={{ width: 46, fontSize: 13, color: n >= 2 ? RED : C.mute }}>{S.votes(n)}</span>
            </div>
          ))}
        </div>
        <div style={{ animation: `oneRise .5s ${T1 + 0.4}s both`, width: '100%', display: 'flex', justifyContent: 'center' }}><ContinueBar room={room} stateAt={stateAt} canPlay={canPlay} /></div>
      </div>
    </div>
  );
}

const SIDE = { town: S.winTown, mafia: S.winMafia, informant: S.winInformant, jester: S.winJester } as const;
export const sideLabel = (sides: Array<keyof typeof SIDE>): string => (sides.length ? sides.map(x => SIDE[x]).join(' · ') : S.winNobody);

export function Death({ room, stateAt, canPlay }: { room: OneState; stateAt: number; canPlay: boolean }) {
  const r = room.reveal;
  const nm = nmOf(room);
  if (!r) return null;
  const T2 = 0.3 + r.dead.length * 0.5 + 0.9;
  const iWon = !!r.verdict && r.verdict.winners.includes(room.myUserId);
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-death">
      <div className="flex flex-col items-center" style={{ gap: 12, padding: '10px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 21, margin: 0, color: RED }}>💀 {S.deathTitle}</p>
        <div className="flex flex-wrap justify-center" style={{ gap: 14, marginTop: 4 }}>
          {r.none && <p className="font-display font-black text-center" style={{ fontSize: 16, color: TOWN, animation: 'onePop .6s .3s both', margin: 0 }} data-testid="one-nobody">{S.noDeaths}</p>}
          {r.dead.map((d, i) => (
            <div key={d.id} className="flex flex-col items-center" style={{ gap: 4, animation: `onePop .6s ${0.3 + i * 0.5}s both` }} data-testid="one-dead">
              <div className="relative">
                <RoleCard role={d.role} size="md" ring={RED} anim={`oneFlip .8s ${0.6 + i * 0.5}s both`} />
                <span className="absolute" style={{ right: -10, top: -12, fontSize: 28, animation: `oneSkull .6s ${0.9 + i * 0.5}s both` }}>💀</span>
              </div>
              <span className="font-display font-black" style={{ fontSize: 13, color: '#fff' }}><TableName userId={d.id} name={nm(d.id)} /></span>
              {d.hunterOf && <span className="font-mono text-center" style={{ fontSize: 11, color: MOON, maxWidth: 130 }}>{S.diedHunter(nm(d.hunterOf))}</span>}
            </div>
          ))}
        </div>
        {r.verdict && (
          <div className="w-full text-center" style={{ maxWidth: 400, padding: '12px 10px', borderRadius: 18, background: 'linear-gradient(135deg, rgba(255,224,138,.22), rgba(124,92,224,.25))', border: `1.5px solid ${MOON}88`, animation: `onePop .6s ${T2}s both` }} data-testid="one-win-banner">
            <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: MOON }} data-testid="one-win-side">🏆 {sideLabel(r.verdict.sides)}</p>
            {canPlay && <p className="font-display font-bold" style={{ fontSize: 13.5, margin: '4px 0 0', color: iWon ? TOWN : RED }}>{iWon ? S.youWon : S.youLost}</p>}
          </div>
        )}
        <div style={{ animation: `oneRise .5s ${T2 + 0.5}s both`, width: '100%', display: 'flex', justifyContent: 'center' }}><ContinueBar room={room} stateAt={stateAt} canPlay={canPlay} /></div>
      </div>
    </div>
  );
}

export function useNightSound(room: OneState | null, onStep: (step: string | null) => void): void {
  const prev = useRef<string | null>(null);
  useEffect(() => {
    const k = room && room.status === 'play' ? `${room.phase}:${room.step}` : null;
    if (k === prev.current) return;
    prev.current = k;
    onStep(k);
  }, [room?.phase, room?.step, room?.status]); // eslint-disable-line react-hooks/exhaustive-deps
}
