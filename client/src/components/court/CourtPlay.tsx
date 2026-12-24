import { TableName } from '@/components/ui/tableUi';
import { useEffect, useState, type ReactNode } from 'react';
import { useCourtStore } from '@/store/courtStore';
import { useTableChat } from '@/store/tableChat';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import type { CourtState, CourtRole } from '@/types/court';
import { S, ROLE, SIDE, task } from './courtStrings';
import { C, Panel, Parch, Btn, Label, Gavel } from './courtUi';
import { isSpeech } from './courtFloor';

const REACTIONS = ['👏', '🔥', '😮', '😂', '❤️', '🎉'];
const nameOf = (room: CourtState, id: string | null | undefined): string => room.players.find(p => p.userId === id)?.nickname ?? '?';
const floorIds = (room: CourtState): string[] => (room.objection ? [room.objection.by] : room.speakers);

function Face({ room, id, size = 24 }: { room: CourtState; id: string; size?: number }) {
  const p = room.players.find(x => x.userId === id);
  if (!p) return null;
  return <span style={{ display: 'flex', flexShrink: 0, opacity: p.connected && !p.left ? 1 : 0.4 }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} /></span>;
}

/** Who is who, in one low strip (two to a row from four people); whoever has the floor glows. */
function Cast({ room }: { room: CourtState }) {
  const r = room.roles!;
  const w = room.witness?.id;
  const list: Array<{ key: string; id: string; title: string; color: string }> = [
    { key: 'prosecutor', id: r.prosecutor, title: ROLE.prosecutor.name, color: ROLE.prosecutor.color },
    { key: 'defendant', id: r.defendant, title: ROLE.defendant.name, color: ROLE.defendant.color },
    { key: 'lawyer', id: r.lawyer, title: ROLE.lawyer.name, color: ROLE.lawyer.color },
    ...(w ? [{ key: 'witness', id: w, title: 'მოწმე', color: '#c9b896' }] : []),
    ...(r.judge ? [{ key: 'judge', id: r.judge, title: ROLE.judge.name, color: ROLE.judge.color }] : []),
  ];
  const floor = floorIds(room);
  return (
    <div className="grid" data-testid="court-cast" style={{ gridTemplateColumns: `repeat(${list.length > 3 ? 2 : list.length},minmax(0,1fr))`, gap: 5 }}>
      {list.map(x => (
        <div key={x.key} data-testid={`court-cast-${x.key}`} data-speaking={floor.includes(x.id) ? '1' : '0'} className="flex items-center" style={{ gap: 6, padding: '3px 6px', borderRadius: 10, background: 'rgba(20,11,5,.7)', border: `1.5px solid ${x.color}55`, minWidth: 0, animation: floor.includes(x.id) ? 'courtGlow 1.4s infinite' : undefined }}>
          <Face room={room} id={x.id} />
          <span style={{ minWidth: 0 }}>
            <span className="block font-display font-bold truncate" style={{ fontSize: 12, lineHeight: 1.2 }}><TableName userId={x.id} name={nameOf(room, x.id)} /></span>
            <span className="block truncate" style={{ fontSize: 10.5, lineHeight: 1.2, color: x.color }}>{floor.includes(x.id) ? '🎙 ' : ''}{x.title}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

/** The case file: open while it is being read, one line afterwards (a tap opens it again). */
function CaseFileCard({ room, fixed }: { room: CourtState; fixed: boolean }) {
  const [open, setOpen] = useState(false);
  const c = room.case!;
  const shown = fixed || open;
  return (
    <Parch testId="court-case" style={{ padding: '6px 12px' }}>
      <button onClick={() => setOpen(o => !o)} disabled={fixed} aria-expanded={shown} data-testid="court-case-toggle" className="flex items-center w-full text-left" style={{ minHeight: 44, gap: 8, color: C.parchInk }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className={`block font-display font-black ${shown ? '' : 'truncate'}`} style={{ fontSize: 14.5, lineHeight: 1.3 }}>📜 {c.title}</span>
          <span className="block truncate" style={{ fontSize: 12, color: '#7a5320' }}>{S.accusedIs(nameOf(room, room.roles?.defendant))}</span>
        </span>
        {!fixed && <span style={{ fontSize: 12, color: '#7a5320', flexShrink: 0 }}>{shown ? S.less : S.more} {shown ? '▴' : '▾'}</span>}
      </button>
      {shown && (
        <div data-testid="court-story" style={{ paddingBottom: 6 }}>
          <p style={{ fontSize: 14, lineHeight: 1.55, margin: '2px 0 8px' }}>{c.story}</p>
          <p className="font-display font-black" style={{ fontSize: 12, margin: '0 0 2px', color: '#8a5a1f' }}>{S.facts}</p>
          <ul style={{ margin: 0, paddingLeft: 18, listStyle: 'disc' }}>{c.facts.map(f => <li key={f} style={{ fontSize: 13, lineHeight: 1.45 }}>{f}</li>)}</ul>
        </div>
      )}
    </Parch>
  );
}

/** One line: who I am and what to do now. */
function Task({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const role = room.me.role;
  if (spectator || !role) return <p data-testid="court-task" style={{ fontSize: 12.5, margin: 0, color: C.mute, textAlign: 'center' }}>👁 {S.watcher}</p>;
  const isWitness = room.witness?.id === room.myUserId && (room.phase === 'witness' || room.phase === 'ask');
  const floor = floorIds(room).includes(room.myUserId);
  const meta = ROLE[role];
  return (
    <p data-testid="court-task" style={{ fontSize: 13, lineHeight: 1.45, margin: 0, padding: '6px 10px', borderRadius: 10, background: `${meta.color}22`, borderLeft: `4px solid ${meta.color}` }}>
      <b style={{ color: meta.color }}>{meta.emoji} {isWitness ? 'მოწმე' : meta.name}.</b> {task(role, room.phase, floor, room.side === room.me.side)}
    </p>
  );
}

function Prompts({ room }: { room: CourtState }) {
  if (!room.me.prompts.length || room.phase === 'case' || room.phase === 'verdict') return null;
  return (
    <div data-testid="court-prompts" style={{ padding: '6px 10px', borderRadius: 10, border: `1px dashed ${C.line}`, background: 'rgba(0,0,0,.25)' }}>
      <p style={{ fontSize: 12, margin: 0, color: C.goldHi }}>{room.me.role === 'juror' ? S.weigh : S.prompts}</p>
      {room.me.prompts.map(p => <p key={p} style={{ fontSize: 12.5, lineHeight: 1.45, margin: '2px 0 0' }}>• {p}</p>)}
    </div>
  );
}

function WitnessSecret({ room }: { room: CourtState }) {
  const w = room.me.witness;
  if (!w || room.phase === 'verdict') return null;
  return (
    <Parch testId="court-secret" style={{ border: '3px dashed #c2413a' }}>
      <p className="font-display font-black" style={{ fontSize: 12.5, margin: 0, color: '#a12f29' }}>🤫 {S.witnessSecret}: {room.witness?.name}</p>
      <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: '4px 0 0' }}><b>{S.sawLabel}:</b> {w.saw}</p>
      <p style={{ fontSize: 13.5, lineHeight: 1.5, margin: '4px 0 0' }}><b>{S.leanLabel}:</b> {w.lean}</p>
    </Parch>
  );
}

function Hand({ room, pickable }: { room: CourtState; pickable: boolean }) {
  const [open, setOpen] = useState(false);
  const hand = room.me.hand;
  if (!hand.length) return null;
  const free = hand.filter(c => !c.used);
  const used = hand.length - free.length;
  const folded = !pickable && room.phase !== 'prep' && !open;
  return (
    <div data-testid="court-hand">
      {room.phase !== 'prep' && !pickable
        ? <button onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="court-hand-toggle" className="w-full text-left font-display font-bold" style={{ minHeight: 44, padding: '0 10px', borderRadius: 10, fontSize: 13, color: C.goldHi, background: 'rgba(0,0,0,.3)', border: `1px solid ${C.line}` }}>🗂 {S.hand} ({free.length}) {open ? '▴' : '▾'}</button>
        : <Label>🗂 {S.hand}</Label>}
      {!folded && (
        <div className="flex flex-col" style={{ gap: 6, marginTop: room.phase !== 'prep' && !pickable ? 6 : 0 }}>
          {free.map(c => (
            <button key={c.id} disabled={!pickable} onClick={() => { void useCourtStore.getState().pick(c.id); }} data-testid="court-card" data-reply={c.reply ? '1' : '0'} className="text-left"
              style={{ minHeight: 52, padding: '6px 10px', borderRadius: 12, color: C.parchInk, background: 'linear-gradient(160deg,#fbf0d2,#e6cd97)', border: c.reply ? '3px solid #2d639f' : pickable ? '2px solid #f7dc95' : '1.5px solid #b98b3f', opacity: 1 }}>
              {c.reply && <span className="block font-display font-black" style={{ fontSize: 11, color: '#2d639f' }}>{S.replyMark}</span>}
              <span className="block font-display font-bold" style={{ fontSize: 13.5, lineHeight: 1.4 }}>{c.text}</span>
              <span className="block" style={{ fontSize: 12, lineHeight: 1.4, color: '#7a5320' }}>→ {c.hint}</span>
            </button>
          ))}
          {used > 0 && <p data-testid="court-used" style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.used(used)}</p>}
          {room.phase === 'prep' && <p style={{ fontSize: 12, margin: 0, color: C.mute }}>{S.handNote}</p>}
        </div>
      )}
    </div>
  );
}

/** The accusation and, under it, the answer. */
function Exchange({ room }: { room: CourtState }) {
  const c = room.card;
  if (!c) return null;
  const box = (label: string, text: string, color: string, big: boolean): ReactNode => (
    <div style={{ padding: big ? '8px 12px' : '5px 10px', borderRadius: 12, color: C.parchInk, background: 'linear-gradient(160deg,#fbf0d2,#e6cd97)', borderLeft: `5px solid ${color}`, opacity: big ? 1 : 0.85 }}>
      <p className="font-display font-black" style={{ fontSize: 11, margin: 0, color }}>{label}</p>
      <p className="font-display font-bold" style={{ fontSize: big ? 15 : 12.5, lineHeight: 1.4, margin: 0 }}>{text}</p>
    </div>
  );
  return (
    <div data-testid="court-evidence" className="flex flex-col" style={{ gap: 4, animation: 'courtIn .4s both' }}>
      {c.side === 'prosecution' && c.text && box(`🔍 ${S.accusation}`, c.text, '#a12f29', true)}
      {c.side === 'defense' && c.against && <div data-testid="court-against">{box(`🔍 ${S.accusation}`, c.against, '#a12f29', !c.text)}</div>}
      {c.side === 'defense' && c.text && box(`↳ ${S.answer}`, c.text, '#2d639f', true)}
    </div>
  );
}

/** What is being said at the table, right under the speaker: a bot's words and the last written lines. */
function Bubbles({ room }: { room: CourtState }) {
  const lines = useTableChat(s => s.lines[`court:${room.id}`]);
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, []);
  const recent = (lines ?? []).filter(l => now - l.at < 10_000).slice(-2);
  const items = [...(room.say ? [{ k: `say:${room.step}:${room.say.id}`, name: nameOf(room, room.say.id), text: room.say.text }] : []), ...recent.map(l => ({ k: `c${l.n}`, name: l.name, text: l.text }))];
  if (!items.length) return null;
  return (
    <div className="flex flex-col" style={{ gap: 4 }} data-testid="court-bubbles">
      {items.map(i => <p key={i.k} style={{ fontSize: 13, lineHeight: 1.45, margin: 0, padding: '6px 10px', borderRadius: '4px 14px 14px 14px', background: 'rgba(255,255,255,.1)', wordBreak: 'break-word' }}><b style={{ color: C.goldHi }}>{i.name}:</b> {i.text}</p>)}
    </div>
  );
}

function Speech({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const st = useCourtStore.getState();
  const me = room.myUserId, role = room.me.role;
  const floor = floorIds(room);
  const mine = !spectator && floor.includes(me);
  const canObject = !spectator && !room.objected && !!room.me.side && !!room.side && room.me.side !== room.side;
  const canCut = !spectator && role === 'judge' && !room.cut;
  return (
    <>
      {room.objection && (
        <div role="status" data-testid="court-objection" className="text-center" style={{ padding: '6px 12px', borderRadius: 14, background: 'linear-gradient(180deg,#e0605a,#8f231e)', border: '2px solid #f7dc95', animation: 'courtStamp .5s both' }}>
          <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: '#fff' }}>{S.object}</p>
          <p style={{ fontSize: 12, margin: 0, color: '#fff' }}>{S.objectionBy(nameOf(room, room.objection.by))}</p>
        </div>
      )}
      <Exchange room={room} />
      <p className="font-display font-black text-center" data-testid="court-floor" style={{ fontSize: 15, margin: 0, color: mine ? C.goldHi : C.ink }}>🎙 {mine ? S.yourTurn : S.speaking(floor.map(id => nameOf(room, id)).join(', '))}</p>
      <Bubbles room={room} />
      {(mine || canObject || canCut) && (
        <div className="flex" style={{ gap: 8 }}>
          {mine && <Btn testId="court-done" onClick={() => { void st.done(); }} style={{ flex: 1 }}>{S.done} ✓</Btn>}
          {canObject && <Btn tone="red" testId="court-object" onClick={() => { void st.object(); }} style={{ flex: 1 }}>✋ {S.object}</Btn>}
          {canCut && <Btn tone="ghost" testId="court-cut" onClick={() => { void st.cut(); }} style={{ flex: 1 }}>{S.cut}</Btn>}
        </div>
      )}
      {!spectator && role === 'juror' && !floor.includes(me) && (
        <div className="flex justify-between" data-testid="court-reactions" aria-label={S.reactions}>
          {REACTIONS.map(e => <button key={e} onClick={() => { void st.react(e); }} className="active:scale-90 transition-transform" style={{ width: 44, height: 44, borderRadius: 22, fontSize: 20, background: 'rgba(255,255,255,.08)', border: `1px solid ${C.line}` }}>{e}</button>)}
        </div>
      )}
    </>
  );
}

/** The one button of a long screen stays in reach on a short phone. */
const Stick = ({ children }: { children: ReactNode }) => <div className="flex flex-col" style={{ position: 'sticky', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)', zIndex: 5 }}>{children}</div>;

/** „საქმის მასალები“: everything put before the court, in order. */
function Materials({ room, startOpen }: { room: CourtState; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  useEffect(() => { setOpen(startOpen); }, [startOpen]);
  const list = room.timeline;
  return (
    <div data-testid="court-materials">
      <button onClick={() => setOpen(o => !o)} aria-expanded={open} data-testid="court-materials-toggle" className="w-full text-left font-display font-bold" style={{ minHeight: 44, padding: '0 10px', borderRadius: 10, fontSize: 13, color: C.goldHi, background: 'rgba(0,0,0,.3)', border: `1px solid ${C.line}` }}>{S.materials(list.length)} {open ? '▴' : '▾'}</button>
      {open && (
        <Panel style={{ marginTop: 6, padding: '8px 10px' }}>
          {!list.length && <p style={{ fontSize: 12.5, margin: 0, color: C.mute }}>{S.nothing}</p>}
          {list.map((e, i) => {
            const color = e.side === 'prosecution' ? ROLE.prosecutor.color : e.side === 'defense' ? ROLE.lawyer.color : C.mute;
            const label = e.kind === 'card' ? (e.side === 'prosecution' ? `🔍 ${S.accusation}` : `↳ ${S.answer}`) : e.kind === 'witness' ? '👁 მოწმის ჩვენება' : e.kind === 'question' ? '❓ კითხვა მოწმეს' : e.kind === 'protest' ? `✋ ${S.protest}` : `🎙 ${e.side ? SIDE[e.side] : ''}`;
            return (
              <div key={i} data-testid="court-entry" data-kind={e.kind} style={{ padding: '4px 0 4px 8px', marginBottom: 4, borderLeft: `3px solid ${color}` }}>
                <p style={{ fontSize: 11, margin: 0, color }}>{label} · {e.who}</p>
                {e.text && <p style={{ fontSize: 12.5, lineHeight: 1.45, margin: 0 }}>{e.text}</p>}
              </div>
            );
          })}
        </Panel>
      )}
    </div>
  );
}

function Verdict({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const v = room.verdict!;
  const gains = Object.entries(v.points).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div key={room.step} data-testid="court-verdict" data-guilty={v.guilty ? '1' : '0'} className="text-center">
        <Gavel size={90} />
        <p className="font-display font-black" style={{ display: 'inline-block', fontSize: 24, margin: '6px 0 0', padding: '4px 16px', borderRadius: 12, color: v.guilty ? '#ff8d86' : '#86e3a5', border: `4px double ${v.guilty ? '#ff8d86' : '#86e3a5'}`, background: 'rgba(0,0,0,.35)', animation: 'courtStamp .6s .8s both' }}>{v.guilty ? S.guiltyStamp : S.innocentStamp}</p>
        {v.tie && <p style={{ fontSize: 12.5, color: C.mute, margin: '4px 0 0' }}>{v.byJudge ? S.tieJudge : S.tieFree}</p>}
      </div>
      <Parch testId="court-punishment" style={{ textAlign: 'center', animation: 'courtIn .5s 1.2s both' }}>
        <p className="font-display font-black" style={{ fontSize: 12, margin: 0, color: '#8a5a1f' }}>⚖️ {S.punishment(nameOf(room, v.punished))}</p>
        <p className="font-display font-black" style={{ fontSize: 15, lineHeight: 1.5, margin: '2px 0 0' }}>{v.punishment}</p>
      </Parch>
      {!spectator && room.me.playing && <Btn testId="court-next" disabled={room.me.ready} onClick={() => { void useCourtStore.getState().ready(); }}>{room.me.ready ? S.nextOn : S.next}</Btn>}
      {v.votes.length > 0 && (
        <div className="flex flex-wrap justify-center" style={{ gap: 6 }}>
          {v.votes.map(x => <span key={x.from} style={{ fontSize: 12, padding: '4px 10px', borderRadius: 14, background: x.guilty ? 'rgba(194,65,58,.45)' : 'rgba(61,154,95,.45)' }}><TableName userId={x.from} name={nameOf(room, x.from)} />: {x.guilty ? S.guilty : S.innocent}</span>)}
        </div>
      )}
      {gains.length > 0 && <Panel style={{ padding: '6px 10px' }}><Label>{S.points}</Label><div className="flex flex-wrap" style={{ gap: 8 }}>{gains.map(([id, n]) => <span key={id} style={{ fontSize: 12.5 }}><TableName userId={id} name={nameOf(room, id)} /> <b style={{ color: C.goldHi }}>+{n}</b></span>)}</div></Panel>}
    </>
  );
}

export function CourtPlay({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const st = useCourtStore.getState();
  const jurors = room.players.filter(p => p.role === 'juror' && !p.left);
  const voteBtns = (selected: boolean | null) => (
    <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      <Btn tone="red" testId="court-guilty" onClick={() => { void st.vote(true); }} style={{ minHeight: 64, outline: selected === true ? '3px solid #f7dc95' : undefined }}>🔒 {S.guilty}</Btn>
      <Btn tone="green" testId="court-innocent" onClick={() => { void st.vote(false); }} style={{ minHeight: 64, outline: selected === false ? '3px solid #f7dc95' : undefined }}>🕊 {S.innocent}</Btn>
    </div>
  );
  const reading = room.phase === 'case';
  const readers = room.players.filter(p => p.connected && !p.left);
  const deciding = room.phase === 'vote' || room.phase === 'tiebreak';
  const myRole = room.me.role as CourtRole | null;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '0 12px 96px', gap: 8 }}>
      <CaseFileCard room={room} fixed={reading} />
      {reading && !spectator && myRole && (
        <>
          <Task room={room} spectator={spectator} />
          <p data-testid="court-rolecard" style={{ fontSize: 12.5, lineHeight: 1.5, margin: 0, color: C.mute }}>{ROLE[myRole].long}</p>
          <Stick><Btn testId="court-read" disabled={room.me.ready} onClick={() => { void st.ready(); }}>{room.me.ready ? S.readOn(readers.filter(p => p.ready).length, readers.length) : S.read}</Btn></Stick>
        </>
      )}
      <Cast room={room} />
      {!reading && room.phase !== 'verdict' && <Task room={room} spectator={spectator} />}
      <WitnessSecret room={room} />

      {room.phase === 'prep' && <>
        <Hand room={room} pickable={false} />
        {room.me.side && <Stick><Btn testId="court-ready" tone={room.me.ready ? 'green' : 'gold'} disabled={room.me.ready} onClick={() => { void st.ready(); }}>{room.me.ready ? S.readyOn : S.ready}</Btn></Stick>}
      </>}
      {isSpeech(room.phase) && <Speech room={room} spectator={spectator} />}
      {room.phase === 'pick' && <>
        <Exchange room={room} />
        {!spectator && room.me.side === room.side ? <Hand room={room} pickable /> : <Panel><p style={{ fontSize: 13.5, margin: 0 }}>🗂 {S.pickWait(SIDE[room.side!])}</p></Panel>}
      </>}
      {room.phase === 'vote' && (
        <Panel testId="court-vote">
          {!spectator && myRole === 'juror' ? <>
            <Label>{S.voteAsk}</Label>
            {voteBtns(room.me.vote)}
            {room.me.vote !== null && <p style={{ fontSize: 12, color: C.mute, margin: '8px 0 0' }}>{S.voteSent}</p>}
          </> : <p style={{ fontSize: 13.5, margin: 0 }}>🗳 {S.voteWait(jurors.filter(p => p.voted).length, jurors.length)}</p>}
        </Panel>
      )}
      {room.phase === 'tiebreak' && <Panel testId="court-tiebreak">{!spectator && myRole === 'judge' ? <><Label>⚖️ {S.tieAsk}</Label>{voteBtns(null)}</> : <p style={{ fontSize: 13.5, margin: 0 }}>⚖️ {S.tieWait}</p>}</Panel>}
      {room.phase === 'verdict' && room.verdict && <Verdict room={room} spectator={spectator} />}
      <Prompts room={room} />
      {room.phase !== 'prep' && room.phase !== 'pick' && room.phase !== 'verdict' && !reading && <Hand room={room} pickable={false} />}
      {!reading && room.phase !== 'prep' && <Materials room={room} startOpen={deciding} />}
      <div className="flex flex-wrap" style={{ gap: '4px 12px', padding: '4px 2px' }} data-testid="court-scores">
        {room.players.map(p => <span key={p.userId} style={{ fontSize: 12, color: C.mute, opacity: p.left || !p.connected ? 0.45 : 1 }}>{p.nickname}{p.userId === room.myUserId ? S.you : ''} <b style={{ color: C.goldHi }}>{p.score}</b></span>)}
      </div>
    </div>
  );
}
