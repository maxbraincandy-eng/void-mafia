import { useCourtStore } from '@/store/courtStore';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import type { CourtState, CourtRole } from '@/types/court';
import { S, ROLE, PHASE, SIDE } from './courtStrings';
import { C, Panel, Parch, Btn, Label, Gavel, TimeBar, fmtSecs, useLeft } from './courtUi';
import { isSpeech } from './courtFloor';

const REACTIONS = ['👏', '🔥', '😮', '😂', '❤️', '🎉'];
const nameOf = (room: CourtState, id: string | null | undefined): string => room.players.find(p => p.userId === id)?.nickname ?? '?';

function Face({ room, id, size = 34 }: { room: CourtState; id: string; size?: number }) {
  const p = room.players.find(x => x.userId === id);
  if (!p) return null;
  return <span style={{ display: 'flex', opacity: p.connected && !p.left ? 1 : 0.4 }}><PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} /></span>;
}

/** Who is who this round; whoever has the floor glows. */
function Cast({ room }: { room: CourtState }) {
  const r = room.roles!;
  const list: Array<[CourtRole, string]> = [['prosecutor', r.prosecutor], ['defendant', r.defendant], ['lawyer', r.lawyer], ...(r.judge ? [['judge', r.judge] as [CourtRole, string]] : [])];
  const floor = room.objection ? [room.objection.by] : room.speakers;
  return (
    <div className="grid" data-testid="court-cast" style={{ gridTemplateColumns: `repeat(${list.length},minmax(0,1fr))`, gap: 6 }}>
      {list.map(([role, id]) => (
        <div key={role} data-testid={`court-cast-${role}`} data-speaking={floor.includes(id) ? '1' : '0'} className="flex flex-col items-center text-center" style={{ padding: '6px 2px', borderRadius: 12, background: 'rgba(20,11,5,.7)', border: `1.5px solid ${ROLE[role].color}66`, minWidth: 0, animation: floor.includes(id) ? 'courtGlow 1.4s infinite' : undefined }}>
          <Face room={room} id={id} />
          <span className="font-display font-bold truncate w-full" style={{ fontSize: 12, marginTop: 2 }}>{nameOf(room, id)}</span>
          <span className="truncate w-full" style={{ fontSize: 10.5, color: ROLE[role].color }}>{floor.includes(id) ? '🎙 ' : ''}{ROLE[role].name}</span>
        </div>
      ))}
    </div>
  );
}

function CaseCard({ room }: { room: CourtState }) {
  return (
    <Parch testId="court-case">
      <p className="font-display font-black" style={{ fontSize: 11.5, letterSpacing: '.08em', margin: 0, color: '#8a5a1f' }}>📜 {S.caseTitle} №{room.round}</p>
      <p className="font-display font-bold" style={{ fontSize: 15, lineHeight: 1.5, margin: '3px 0 0' }}>{S.accused(nameOf(room, room.roles?.defendant))}: {room.case}</p>
    </Parch>
  );
}

function RoleCard({ role }: { role: CourtRole }) {
  const m = ROLE[role];
  return (
    <Parch testId="court-rolecard" style={{ textAlign: 'center', padding: '16px 14px', animation: 'courtIn .5s both', border: `3px solid ${m.color}` }}>
      <p style={{ fontSize: 46, margin: 0, lineHeight: 1.1 }}>{m.emoji}</p>
      <p className="font-display font-black" style={{ fontSize: 22, margin: '4px 0' }}>{m.name}</p>
      <p style={{ fontSize: 13.5, lineHeight: 1.6, margin: 0 }}>{m.long}</p>
    </Parch>
  );
}

function Hand({ room, pickable }: { room: CourtState; pickable: boolean }) {
  if (!room.me.hand.length) return null;
  return (
    <Panel testId="court-hand">
      <Label>🗂 {pickable ? S.pickMine : S.hand}</Label>
      <div className="flex flex-col" style={{ gap: 8 }}>
        {room.me.hand.map(c => (
          <button key={c.id} disabled={!pickable || c.used} onClick={() => { void useCourtStore.getState().pick(c.id); }} data-testid="court-card" data-used={c.used ? '1' : '0'} className="text-left font-display font-bold"
            style={{ minHeight: 52, padding: '8px 12px', borderRadius: 12, fontSize: 13.5, lineHeight: 1.45, color: C.parchInk, background: 'linear-gradient(160deg,#fbf0d2,#e6cd97)', border: pickable && !c.used ? '2.5px solid #f7dc95' : '1.5px solid #b98b3f', opacity: c.used ? 0.45 : 1, textDecoration: c.used ? 'line-through' : undefined }}>
            🔍 {c.text}
          </button>
        ))}
      </div>
      <p style={{ fontSize: 12, color: C.mute, margin: '6px 0 0' }}>{S.handNote}</p>
    </Panel>
  );
}

function Prep({ room }: { room: CourtState }) {
  const me = room.me;
  if (!me.side) return <Panel testId="court-waiting"><p style={{ fontSize: 13.5, margin: 0, lineHeight: 1.6 }}>⏳ {S.waitSides}</p></Panel>;
  return (
    <>
      <Hand room={room} pickable={false} />
      {me.witnessCard && (
        <Panel testId="court-witnesscard">
          <Label>🕵️ {S.witnessTitle}</Label>
          <Parch><p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0 }}>{me.witnessCard.text}</p></Parch>
          <p style={{ fontSize: 12, color: C.mute, margin: '8px 0 6px', lineHeight: 1.5 }}>{S.witnessNote}</p>
          <div className="flex flex-wrap" style={{ gap: 6 }}>
            {me.witnessChoices.map(id => (
              <Btn key={id} tone={me.witnessCard!.target === id ? 'gold' : 'ghost'} testId="court-witness-pick" onClick={() => { void useCourtStore.getState().callWitness(id); }} style={{ fontSize: 13, minHeight: 44, padding: '6px 12px' }}>{nameOf(room, id)}</Btn>
            ))}
          </div>
        </Panel>
      )}
      <Btn testId="court-ready" tone={me.ready ? 'green' : 'gold'} disabled={me.ready} onClick={() => { void useCourtStore.getState().ready(); }}>{me.ready ? S.readyOn : S.ready}</Btn>
    </>
  );
}

function Speech({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const st = useCourtStore.getState();
  const me = room.myUserId, role = room.me.role;
  const floor = room.objection ? [room.objection.by] : room.speakers;
  const mine = !spectator && floor.includes(me);
  const canObject = !spectator && !room.objected && !!room.me.side && room.me.side !== room.side;
  const card = room.phase === 'evidence' ? room.played[room.played.length - 1] : null;
  return (
    <>
      {room.objection && (
        <div role="status" data-testid="court-objection" className="text-center" style={{ padding: '10px 12px', borderRadius: 16, background: 'linear-gradient(180deg,#e0605a,#8f231e)', border: '3px solid #f7dc95', animation: 'courtStamp .5s both' }}>
          <p className="font-display font-black" style={{ fontSize: 26, margin: 0, color: '#fff' }}>{S.object}</p>
          <p style={{ fontSize: 12.5, margin: 0, color: '#fff' }}>{S.objectionBy(nameOf(room, room.objection.by))}</p>
        </div>
      )}
      {card && <Parch testId="court-evidence" style={{ textAlign: 'center', animation: 'courtIn .4s both' }}><p style={{ fontSize: 30, margin: 0 }}>🔍</p><p className="font-display font-black" style={{ fontSize: 16, margin: '2px 0', lineHeight: 1.45 }}>{card.text}</p><p style={{ fontSize: 12, margin: 0, color: '#8a5a1f' }}>{SIDE[card.side]}</p></Parch>}
      <p className="font-display font-black text-center" data-testid="court-floor" style={{ fontSize: 17, margin: 0, color: mine ? C.goldHi : C.ink }}>🎙 {mine ? S.yourTurn : S.speaking(floor.map(id => nameOf(room, id)).join(', '))}</p>
      {mine && <Btn testId="court-done" onClick={() => { void st.done(); }}>{S.done} ✓</Btn>}
      {canObject && <Btn tone="red" testId="court-object" onClick={() => { void st.object(); }}>✋ {S.object}</Btn>}
      {!spectator && role === 'judge' && !room.cut && <Btn tone="ghost" testId="court-cut" onClick={() => { void st.cut(); }}>{S.cut}</Btn>}
      {!spectator && role === 'juror' && !floor.includes(me) && (
        <div className="flex justify-between" data-testid="court-reactions" aria-label={S.reactions}>
          {REACTIONS.map(e => <button key={e} onClick={() => { void st.react(e); }} className="active:scale-90 transition-transform" style={{ width: 44, height: 44, borderRadius: 22, fontSize: 20, background: 'rgba(255,255,255,.08)', border: `1px solid ${C.line}` }}>{e}</button>)}
        </div>
      )}
      <Hand room={room} pickable={false} />
    </>
  );
}

function Verdict({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const v = room.verdict!;
  const gains = Object.entries(v.points).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div key={room.step} data-testid="court-verdict" data-guilty={v.guilty ? '1' : '0'} className="text-center">
        <Gavel size={140} />
        <p className="font-display font-black" style={{ display: 'inline-block', fontSize: 27, margin: '10px 0 2px', padding: '6px 18px', borderRadius: 12, color: v.guilty ? '#ff8d86' : '#86e3a5', border: `4px double ${v.guilty ? '#ff8d86' : '#86e3a5'}`, background: 'rgba(0,0,0,.35)', animation: 'courtStamp .6s .8s both' }}>{v.guilty ? S.guiltyStamp : S.innocentStamp}</p>
        {v.tie && <p style={{ fontSize: 12.5, color: C.mute, margin: '4px 0 0' }}>{v.byJudge ? S.tieJudge : S.tieFree}</p>}
      </div>
      {v.votes.length > 0 && (
        <div className="flex flex-wrap justify-center" style={{ gap: 6 }}>
          {v.votes.map(x => <span key={x.from} style={{ fontSize: 12, padding: '5px 10px', borderRadius: 14, background: x.guilty ? 'rgba(194,65,58,.45)' : 'rgba(61,154,95,.45)' }}>{nameOf(room, x.from)}: {x.guilty ? S.guilty : S.innocent}</span>)}
        </div>
      )}
      <Parch testId="court-punishment" style={{ textAlign: 'center', animation: 'courtIn .5s 1.2s both' }}>
        <p className="font-display font-black" style={{ fontSize: 12, margin: 0, color: '#8a5a1f' }}>⚖️ {S.punishment(nameOf(room, v.punished))}</p>
        <p className="font-display font-black" style={{ fontSize: 16, lineHeight: 1.5, margin: '4px 0 0' }}>{v.punishment}</p>
      </Parch>
      {gains.length > 0 && <Panel><Label>{S.points}</Label><div className="flex flex-wrap" style={{ gap: 6 }}>{gains.map(([id, n]) => <span key={id} style={{ fontSize: 12.5 }}>{nameOf(room, id)} <b style={{ color: C.goldHi }}>+{n}</b></span>)}</div></Panel>}
      {!spectator && room.me.playing && <Btn testId="court-next" disabled={room.me.ready} onClick={() => { void useCourtStore.getState().ready(); }}>{room.me.ready ? S.nextOn : S.next}</Btn>}
    </>
  );
}

export function CourtPlay({ room, spectator }: { room: CourtState; spectator: boolean }) {
  const stateAt = useCourtStore(s => s.stateAt);
  const left = useLeft(room.left, stateAt);
  const st = useCourtStore.getState();
  const jurors = room.players.filter(p => p.role === 'juror' && !p.left);
  const voteBtns = (selected: boolean | null) => (
    <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 10 }}>
      <Btn tone="red" testId="court-guilty" onClick={() => { void st.vote(true); }} style={{ minHeight: 84, outline: selected === true ? '3px solid #f7dc95' : undefined }}>🔒 {S.guilty}</Btn>
      <Btn tone="green" testId="court-innocent" onClick={() => { void st.vote(false); }} style={{ minHeight: 84, outline: selected === false ? '3px solid #f7dc95' : undefined }}>🕊 {S.innocent}</Btn>
    </div>
  );
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '2px 12px 96px', gap: 10 }}>
      <CaseCard room={room} />
      <Cast room={room} />
      <div>
        <div className="flex items-baseline justify-between" style={{ gap: 8 }}>
          <p className="font-display font-black" data-testid="court-phase" style={{ fontSize: 15, margin: 0, color: C.goldHi }}>{PHASE[room.phase]}{room.phase === 'evidence' || room.phase === 'witness' ? ` — ${SIDE[room.side!]}` : ''}</p>
          <span className="font-mono" style={{ fontSize: 13, flexShrink: 0 }}>{fmtSecs(left)} წმ</span>
        </div>
        <TimeBar left={left} total={room.total} />
      </div>
      {room.me.secret && room.phase !== 'verdict' && <Parch testId="court-secret" style={{ border: '3px dashed #c2413a' }}><p className="font-display font-black" style={{ fontSize: 12, margin: 0, color: '#a12f29' }}>🤫 {S.witnessSecret}</p><p className="font-display font-bold" style={{ fontSize: 14, margin: '3px 0 0' }}>{room.me.secret}</p></Parch>}

      {room.phase === 'case' && <>
        <Gavel key={room.round} />
        {!spectator && room.me.role && <RoleCard role={room.me.role} />}
      </>}
      {room.phase === 'prep' && <Prep room={room} />}
      {isSpeech(room.phase) && <Speech room={room} spectator={spectator} />}
      {room.phase === 'pick' && (room.me.side === room.side && !spectator
        ? <Hand room={room} pickable />
        : <Panel><p style={{ fontSize: 14, margin: 0 }}>🗂 {S.pickWait(SIDE[room.side!])}</p></Panel>)}
      {room.phase === 'vote' && (
        <Panel testId="court-vote">
          {!spectator && room.me.role === 'juror' ? <>
            <Label>{S.voteAsk}</Label>
            {voteBtns(room.me.vote)}
            {room.me.vote !== null && <p style={{ fontSize: 12, color: C.mute, margin: '8px 0 0' }}>{S.voteSent}</p>}
          </> : <p style={{ fontSize: 14, margin: 0 }}>🗳 {S.voteWait(jurors.filter(p => p.voted).length, jurors.length)}</p>}
        </Panel>
      )}
      {room.phase === 'tiebreak' && <Panel testId="court-tiebreak">{!spectator && room.me.role === 'judge' ? <><Label>⚖️ {S.tieAsk}</Label>{voteBtns(null)}</> : <p style={{ fontSize: 14, margin: 0 }}>⚖️ {S.tieWait}</p>}</Panel>}
      {room.phase === 'verdict' && room.verdict && <Verdict room={room} spectator={spectator} />}
      {room.played.length > 0 && room.phase !== 'verdict' && (
        <Panel testId="court-played">
          <Label>{S.played}</Label>
          {room.played.map((c, i) => <p key={i} style={{ fontSize: 12.5, margin: '0 0 4px', lineHeight: 1.5 }}><span aria-hidden>{c.side === 'prosecution' ? '🔥' : '🛡'}</span> {c.text}</p>)}
        </Panel>
      )}
      <Panel style={{ padding: '8px 12px' }}>
        <div className="flex flex-wrap" style={{ gap: '4px 12px' }} data-testid="court-scores">
          {room.players.map(p => <span key={p.userId} style={{ fontSize: 12, color: C.mute, opacity: p.left || !p.connected ? 0.45 : 1 }}>{p.nickname}{p.userId === room.myUserId ? S.you : ''} <b style={{ color: C.goldHi }}>{p.score}</b></span>)}
        </div>
      </Panel>
    </div>
  );
}
