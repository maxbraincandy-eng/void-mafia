import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import { useOneStore } from '@/store/oneStore';
import type { OneState, OneInfo, OneRole } from '@/types/one';
import { S, ROLE, STEP_HEAD, ACT_PROMPT, noteText } from './oneStrings';
import { C, ACCENT, MOON, RED, TOWN, Moon, Stars, RoleCard, TimeBar, fmtSecs, useLeft } from './oneUi';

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
      <div style={{ width: 240 }}><TimeBar left={left} total={10_000} /></div>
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
  return (
    <div className="relative flex-1 min-h-0 overflow-y-auto" data-testid="one-night" data-step={role}>
      <Stars />
      <div className="relative flex flex-col items-center" style={{ gap: 8, padding: '40px 16px 120px' }}>
        <Moon size={acting ? 70 : 112} />
        <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: MOON, textShadow: '0 2px 16px rgba(0,0,0,.6)' }}>{S.nightSleep}</p>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{acting ? S.yourTurn : S.nightSub}</p>
        <div className="flex items-center" style={{ gap: 5, margin: '4px 0' }} aria-label={S.step(room.step + 1, room.steps)}>
          {Array.from({ length: room.steps }, (_, i) => <span key={i} style={{ width: i === room.step ? 22 : 8, height: 8, borderRadius: 4, background: i < room.step ? 'rgba(167,139,250,.5)' : i === room.step ? MOON : 'rgba(255,255,255,.18)', transition: 'all .3s' }} />)}
        </div>
        <p className="font-display font-bold" style={{ fontSize: 15, margin: 0, color: '#fff' }} data-testid="one-step-head">{STEP_HEAD[role]}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={room.settings.step * 1000} /></div>
        <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>{fmtSecs(left)} წმ</p>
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
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-day">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '8px 16px 130px' }}>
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
  const n = room.players.filter(p => p.voted).length;
  return (
    <div className="flex-1 min-h-0 overflow-y-auto" data-testid="one-vote">
      <div className="flex flex-col items-center" style={{ gap: 10, padding: '8px 16px 130px' }}>
        <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: RED }}>🗳 {S.voteTitle}</p>
        <p className="font-mono text-center" style={{ fontSize: 12, margin: 0, color: C.mute, maxWidth: 320 }}>{canPlay ? S.voteSub : S.voteSpec}</p>
        <div style={{ width: 260 }}><TimeBar left={left} total={45_000} hot={left < 10_000} /></div>
        <p className="font-mono" style={{ fontSize: 12, margin: 0, color: C.mute }}>{fmtSecs(left)} · {S.votedN(n, here.length)}</p>
        <div className="flex flex-wrap justify-center" style={{ gap: 8 }}>
          {room.players.map(p => {
            const me = p.userId === meId;
            return <Chip key={p.userId} p={p} on={room.me.vote === p.userId} mark={p.voted ? '✓' : undefined} dim={p.left}
              onClick={canPlay && !me ? () => { void vote(p.userId); } : undefined} testId={`one-vote-${p.userId}`} />;
          })}
        </div>
        {canPlay && <p className="font-display font-bold" style={{ fontSize: 13, margin: 0, color: room.me.vote ? TOWN : C.mute }}>{room.me.vote ? `${S.voted} · ${S.change}` : ''}</p>}
      </div>
    </div>
  );
}

// ── The reveal: every vote, then the count, then the dead ───────────────────────

export function Reveal({ room }: { room: OneState }) {
  const r = room.reveal;
  const nm = nmOf(room);
  const byTarget = useMemo(() => (r ? Object.entries(r.counts).sort((a, b) => b[1] - a[1]) : []), [r]);
  if (!r) return null;
  const T1 = r.votes.length * 0.32 + 0.5, T2 = T1 + 1.4;
  const max = Math.max(1, ...Object.values(r.counts));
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
        <div className="flex flex-wrap justify-center" style={{ gap: 14, marginTop: 6 }}>
          {r.none && <p className="font-display font-black" style={{ fontSize: 16, color: TOWN, animation: `onePop .6s ${T2}s both`, margin: 0 }} data-testid="one-nobody">{S.noDeaths}</p>}
          {r.dead.map((d, i) => (
            <div key={d.id} className="flex flex-col items-center" style={{ gap: 4, animation: `onePop .6s ${T2 + i * 0.5}s both` }} data-testid="one-dead">
              <div className="relative">
                <RoleCard role={d.role} size="md" ring={RED} anim={`oneFlip .8s ${T2 + i * 0.5 + 0.3}s both`} />
                <span className="absolute" style={{ right: -10, top: -12, fontSize: 28, animation: `oneSkull .6s ${T2 + i * 0.5 + 0.6}s both` }}>💀</span>
              </div>
              <span className="font-display font-black" style={{ fontSize: 13, color: '#fff' }}><TableName userId={d.id} name={nm(d.id)} /></span>
              {d.hunterOf && <span className="font-mono text-center" style={{ fontSize: 11, color: MOON, maxWidth: 130 }}>{S.diedHunter(nm(d.hunterOf))}</span>}
            </div>
          ))}
        </div>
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
