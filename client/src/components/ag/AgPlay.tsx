/** Every phase of a game in play. What is secret arrives only for its owner; this screen shows what it was sent. */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { TableName } from '@/components/ui/tableUi';
import { BottomSheet } from '@/components/ui/kit';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { useAgStore } from '@/store/agStore';
import type { AgState, AgEstate, AgTrick } from '@/types/ag';
import { S, WORK, STAGE, EVENT, seasonName } from './agStrings';
import { Peasant, Aristocrat, Dozer, Sack, SealRing, Village, Cow, Hoe, GrapeBunch, FieldScene, King, Fox, Weather, SealStamp, Confetti } from './agArt';
import { WorkGame, useWork } from './AgWork';
import { C, Panel, Btn, Mute, Head, useLeft } from './agUi';

const act = (event: string, data?: Record<string, unknown>) => { void useAgStore.getState().act(event, data); };
const nameOf = (room: AgState, id: string | null | undefined): string => room.players.find(p => p.userId === id)?.nickname ?? room.final?.people.find(p => p.id === id)?.name ?? '?';
const isLord = (room: AgState, id: string) => room.estates.some(e => e.lord === id);
const myEstate = (room: AgState): AgEstate | undefined => (room.me.estate === null ? undefined : room.estates.find(e => e.id === room.me.estate));

function Face({ room, id, size = 36 }: { room: AgState; id: string; size?: number }) {
  const p = room.players.find(x => x.userId === id);
  if (!p) return null;
  return <span style={{ display: 'flex', flexShrink: 0, opacity: p.connected && !p.left ? 1 : 0.4 }}><PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} /></span>;
}
/** «თავადი ნიკა» / «ხიხო მარი», staff names painted as everywhere. */
function Who({ room, id, plain }: { room: AgState; id: string; plain?: boolean }) {
  return <>{plain ? '' : `${isLord(room, id) ? S.lord : S.peasant} `}<TableName userId={id} name={nameOf(room, id)} />{id === room.myUserId ? ` (${S.you})` : ''}</>;
}

/** A person in a list: face, who, one line about him, and whatever can be done. */
function Row({ room, id, sub, right, tone, testId, onClick, icon }: { room: AgState; id: string; sub?: ReactNode; right?: ReactNode; tone?: 'red' | 'gold'; testId?: string; onClick?: () => void; icon?: ReactNode }) {
  return (
    <div data-testid={testId} data-user={id} onClick={onClick} className="flex items-center" style={{ gap: 8, padding: '6px 8px', minHeight: 52, borderRadius: 14, cursor: onClick ? 'pointer' : undefined, background: tone === 'red' ? '#3b1c13' : C.card, border: tone === 'red' ? `1.5px solid ${C.red}` : tone === 'gold' ? `2px solid ${C.gold}` : `1px solid ${C.line}` }}>
      {icon ?? <Face room={room} id={id} />}
      <span style={{ flex: 1, minWidth: 0 }}>
        <span className="block font-display font-bold truncate" style={{ fontSize: 14 }}><Who room={room} id={id} /></span>
        {sub && <span className="block" style={{ fontSize: 12, lineHeight: 1.35, color: tone === 'red' ? C.redInk : C.mute }}>{sub}</span>}
      </span>
      {right}
    </div>
  );
}

/** The two (or three) estates and their barns, always in sight. */
function Estates({ room }: { room: AgState }) {
  const auction = !!room.auction && ['pitch', 'bid', 'sold', 'roles'].includes(room.phase);
  return (
    <div className="grid" data-testid="ag-estates" style={{ gridTemplateColumns: `repeat(${room.estates.length},minmax(0,1fr))`, gap: 6 }}>
      {room.estates.map(e => (
        <div key={e.id} data-testid={`ag-estate-${e.id}`} style={{ padding: '4px 8px', borderRadius: 12, minWidth: 0, background: 'rgba(0,0,0,.32)', border: room.me.estate === e.id ? `2px solid ${C.gold}` : `1px solid ${C.line}` }}>
          <p className="font-display font-bold truncate" style={{ margin: 0, fontSize: 12 }}>🎩 <TableName userId={e.lord} name={nameOf(room, e.lord)} />{e.swapped ? ' 🔄' : ''}</p>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 900, color: C.gold, whiteSpace: 'nowrap' }}>
            {auction ? <>💰 {e.gold} <span style={{ fontWeight: 500, color: C.mute }}>· 👥 {e.peasants.length}</span></>
              : <>🌾 {e.harvest}{room.quota ? <span style={{ fontWeight: 500, color: C.mute }}> / {room.quota}</span> : <span style={{ fontWeight: 500, color: C.mute }}> · 👥 {e.peasants.length}</span>}</>}
          </p>
          {e.discontent !== null && (
            <div data-testid="ag-discontent" title="უკმაყოფილება" style={{ height: 5, borderRadius: 5, background: '#3b2d1c', overflow: 'hidden' }}><div style={{ height: '100%', width: `${e.discontent}%`, background: C.red }} /></div>
          )}
        </div>
      ))}
    </div>
  );
}

const Waiting = ({ text, art }: { text: string; art?: ReactNode }) => <Panel style={{ textAlign: 'center' }}>{art && <div className="flex justify-center">{art}</div>}<Mute style={{ fontSize: 14 }}>{text}</Mute></Panel>;

function ReadyBtn({ room }: { room: AgState }) {
  if (!room.me.playing) return null;
  const all = room.players.filter(p => !p.left && p.connected);
  return <Btn tone="gold" testId="ag-ready" disabled={room.me.ready} onClick={() => act('ready')}>{room.me.ready ? `ველოდებით… ${all.filter(p => p.ready).length}/${all.length}` : 'მზად ვარ ✓'}</Btn>;
}

function TaskCard({ room }: { room: AgState }) {
  const task = room.me.task;
  if (!task) return null;
  return (
    <Panel tone="parch" testId="ag-task" style={{ border: `3px dashed ${C.red}` }}>
      <p className="font-display font-black" style={{ margin: 0, fontSize: 12.5, color: '#a12f29' }}>🤫 საიდუმლო დავალება — შეუმჩნევლად!</p>
      <p style={{ margin: '4px 0 8px', fontSize: 15, fontWeight: 700, lineHeight: 1.45 }}>{task.text}</p>
      {task.caught ? <p style={{ margin: 0, fontWeight: 800, color: '#a12f29' }}>🚨 დაგიჭირეს!</p>
        : task.claimed ? <p style={{ margin: 0, fontWeight: 800, color: '#2c6b2c' }}>✓ შესრულებულად მონიშნე — თუ სეზონის ბოლომდე არ დაგიჭერენ, +10</p>
          : <Btn tone="green" testId="ag-claim" onClick={() => act('claim')} style={{ width: '100%' }}>შევასრულე ✓</Btn>}
    </Panel>
  );
}

const TraitCard = ({ room }: { room: AgState }) => room.me.trait ? (
  <Panel testId="ag-trait" style={{ textAlign: 'center' }}>
    <Mute style={{ fontSize: 12 }}>🤫 შენი ფარული ხასიათი (თავადებმა არ იციან)</Mute>
    <p className="font-display font-black" style={{ margin: '2px 0', fontSize: 18, color: C.gold }}>{room.me.trait.name}</p>
    <Mute>{room.me.trait.effect}</Mute>
  </Panel>
) : null;

function Roles({ room }: { room: AgState }) {
  const lord = room.me.role === 'lord';
  const e = myEstate(room);
  return (
    <>
      <Panel style={{ textAlign: 'center' }} tone="gold">
        <Village height={84} />
        <div className="flex justify-center ag-pop" style={{ marginTop: -34 }}>{!room.me.playing ? <Peasant size={96} hat="scarf" /> : lord ? <Aristocrat size={104} /> : <Peasant size={104} hat="knit" />}</div>
        <Head style={{ fontSize: 22 }}>{!room.me.playing ? 'მაყურებელი ხარ' : lord ? 'შენ თავადი ხარ!' : 'შენ გლეხი ხარ, ხიხო!'}</Head>
        <Mute>{!room.me.playing ? 'უყურე, უსმინე და სცენაზე ხმა მიეცი.' : lord ? (room.auction ? 'ახლა ბაზარზე გლეხები უნდა შეიძინო. მოუსმინე — და ნუ დაუჯერებ.' : 'გლეხები შენია. აკვირდი, აღვიძებდე და ტომრები შეამოწმე.')
          : room.auction ? 'ბაზარზე 10 წამი გექნება, თავი რომ შეაქო. ტყუილიც შეიძლება.' : `შენი ბატონია თავადი ${nameOf(room, e?.lord)}.`}</Mute>
      </Panel>
      <TraitCard room={room} />
      <TaskCard room={room} />
      <ReadyBtn room={room} />
    </>
  );
}

function Auction({ room }: { room: AgState }) {
  const a = room.auction!;
  const stateAt = useAgStore(s => s.stateAt);
  const secs = Math.ceil(useLeft(room.left, stateAt) / 1000);
  const me = myEstate(room), lord = room.me.role === 'lord';
  if (room.phase === 'sold' && a.last) {
    const e = room.estates[a.last.estate]!;
    return (
      <Panel tone="gold" testId="ag-sold" style={{ textAlign: 'center' }}>
        <div className="flex justify-center ag-pop"><Peasant size={120} /></div>
        <Head style={{ fontSize: 24 }}><Who room={room} id={a.last.peasant} /></Head>
        <p className="font-display font-black ag-pop" style={{ margin: '8px 0 0', fontSize: 16 }}>→ თავად <TableName userId={e.lord} name={nameOf(room, e.lord)} />-ს {a.last.price ? `· ${a.last.price} ოქრო` : '· უფასოდ'}</p>
      </Panel>
    );
  }
  if (!a.lot) return <Waiting text="ბაზარი იხსნება…" />;
  const selling = a.lot === room.myUserId;
  const top = a.bidder !== null ? room.estates[a.bidder] : null;
  const mine = lord && me && top?.id === me.id;
  const offer = (inc: number) => a.bid + inc;
  return (
    <>
      <Panel testId="ag-lot" style={{ textAlign: 'center' }} tone={selling ? 'gold' : undefined}>
        <Mute style={{ fontSize: 12 }}>გლეხი {a.at}/{a.total}</Mute>
        <div className="flex justify-center"><Peasant size={96} hat={a.at % 2 ? 'straw' : 'scarf'} /></div>
        <Head style={{ fontSize: 21 }}><Who room={room} id={a.lot} /></Head>
        <Mute>ფარული ხასიათი: {selling ? <b style={{ color: C.gold }}>{room.me.trait?.name}</b> : '❓'}</Mute>
        <p style={{ margin: '8px 0 0', padding: '8px 10px', borderRadius: 14, background: C.parch, color: C.parchInk, fontWeight: 800, fontSize: 14 }}>
          {selling ? '🎙 ილაპარაკე! თავი შეაქე — ტყუილიც შეიძლება!' : room.phase === 'pitch' ? '🎙 უსმინეთ: გლეხი თავს აქებს…' : '💰 ვაჭრობაა!'}
        </p>
      </Panel>
      <Panel testId="ag-bid-now">
        <div className="flex items-center" style={{ gap: 10 }}>
          {top ? <Face room={room} id={top.lord} size={40} /> : <Aristocrat size={40} />}
          <span style={{ flex: 1, minWidth: 0 }}>
            <span className="block font-display font-bold truncate" style={{ fontSize: 14 }}>{top ? <Who room={room} id={top.lord} /> : 'ფასი ჯერ არავის უთქვამს'}</span>
            <Mute style={{ fontSize: 12 }}>⏳ {secs} წამი</Mute>
          </span>
          <span className="font-display font-black" style={{ fontSize: 26, color: C.gold }}>{a.bid || '—'}</span>
        </div>
      </Panel>
      {lord && me && (
        me.room ? (
          <>
            <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              {[5, 15].map(inc => <Btn key={inc} tone="gold" testId={`ag-bid-${inc}`} disabled={!!mine || offer(inc) > me.gold} onClick={() => act('bid', { amount: offer(inc) })}>+{inc} → {offer(inc)}</Btn>)}
            </div>
            <Btn testId="ag-pass" disabled={!!mine || a.passed} onClick={() => act('pass')}>{mine ? '✓ ყველაზე მაღალი ფასი შენია' : a.passed ? 'უარი თქვი' : 'არ მინდა ეს ზარმაცი'}</Btn>
          </>
        ) : <Waiting text="შენი მამული სავსეა — დანარჩენებს აცალე." />
      )}
      {me && me.peasants.length > 0 && (
        <Panel style={{ padding: 8 }}>
          <Mute style={{ fontSize: 12, marginBottom: 4 }}>{lord ? 'შენი გლეხები' : 'შენი მამული'}</Mute>
          <div className="flex flex-wrap" style={{ gap: 8 }}>{me.peasants.map(id => <span key={id} className="flex items-center" style={{ gap: 4, fontSize: 12.5 }}><Face room={room} id={id} size={28} /><Who room={room} id={id} plain /></span>)}</div>
        </Panel>
      )}
    </>
  );
}

function Assign({ room }: { room: AgState }) {
  const e = myEstate(room), lord = room.me.role === 'lord';
  const work = WORK[room.work!];
  return (
    <>
      <Panel tone="parch" testId="ag-whim" style={{ textAlign: 'center' }}>
        <p className="font-display font-black" style={{ margin: 0, fontSize: 13, color: '#8a5a1f' }}>☝️ {S.whim} ამ სეზონში</p>
        <p style={{ margin: '4px 0 0', fontSize: 17, fontWeight: 900, lineHeight: 1.4 }}>{room.whim}</p>
      </Panel>
      {lord && e ? (
        <>
          <Head>აირჩიე ბრიგადირი (+25%)</Head>
          {e.peasants.map(id => <Row key={id} room={room} id={id} testId="ag-foreman" tone={e.foreman === id ? 'gold' : undefined} sub={e.foreman === id ? '⭐ ბრიგადირია' : 'შეეხე, რომ დანიშნო'} onClick={() => act('foreman', { peasant: id })} right={<span style={{ fontSize: 24 }}>{e.foreman === id ? '⭐' : '☆'}</span>} />)}
        </>
      ) : (
        <>
          <Waiting art={<Aristocrat size={72} />} text={room.me.role === 'peasant' ? 'ბატონი ბრიგადირს ირჩევს. ახლავე მოელაქუცე!' : 'თავადები განკარგულებას გასცემენ…'} />
          <TraitCard room={room} />
        </>
      )}
      <Mute style={{ textAlign: 'center' }}>შემდეგ: {work.icon} {work.title}</Mute>
      <TaskCard room={room} />
    </>
  );
}

function Ready({ room }: { room: AgState }) {
  const work = WORK[room.work!];
  const e = myEstate(room);
  return (
    <>
      <Panel tone="gold" testId="ag-howto" style={{ textAlign: 'center' }}>
        <p style={{ margin: 0, fontSize: 30 }}>{work.icon}</p>
        <Head>{work.title}</Head>
        <p style={{ margin: '8px 0 0', fontSize: 19, fontWeight: 900, lineHeight: 1.45 }}>{room.me.role === 'peasant' ? work.how : room.me.role === 'lord' ? 'ხიხოს თვალი გეჭიროს: ჩაეძინება — დაუძახე!' : 'გლეხები შრომას იწყებენ'}</p>
        {e?.foreman === room.myUserId && <p style={{ margin: '8px 0 0', color: C.gold, fontWeight: 800 }}>⭐ შენ ბრიგადირი ხარ: +25%</p>}
      </Panel>
      <div style={{ padding: '0 20px' }}>{room.work === 'milk' ? <Cow /> : room.work === 'hoe' ? <div className="flex justify-center"><Hoe size={150} /></div> : <div className="flex justify-center" style={{ gap: 12 }}><GrapeBunch ripe size={100} /><GrapeBunch ripe={false} size={100} /></div>}</div>
    </>
  );
}

function Ranking({ room, limit }: { room: AgState; limit?: number }) {
  // My own row follows my own taps, so it never lags behind the big number above it.
  const own = useWork(room);
  if (!room.ranking.length) return null;
  const work = WORK[room.work!];
  const mineAt = room.ranking.findIndex(r => r.id === room.myUserId);
  const show = room.ranking.map((r, i) => ({ ...r, i })).filter(r => !limit || r.i < limit || r.i === mineAt);
  return (
    <Panel testId="ag-ranking" style={{ padding: '6px 12px' }}>
      {show.map(row => row.id === room.myUserId && row.units !== null && own && room.phase === 'work' ? { ...row, units: own.units } : row).map(r => (
        <div key={r.id} className="flex items-center" style={{ gap: 8, minHeight: 26, color: r.id === room.myUserId ? C.gold : C.ink }}>
          <span style={{ width: 22, fontSize: 13 }}>{['🥇', '🥈', '🥉'][r.i] ?? r.i + 1}</span>
          <span className="truncate" style={{ flex: 1, minWidth: 0, fontSize: 13.5, fontWeight: 700 }}><Who room={room} id={r.id} /></span>
          <b style={{ fontSize: 13.5 }}>{r.units === null ? '🤫' : room.work === 'milk' ? `${(r.units / 10).toFixed(1)} ლ` : `${r.units} ${work.unit}`}</b>
        </div>
      ))}
    </Panel>
  );
}

/** Three phrases to shout at the chosen one. */
function Shouts({ room, target }: { room: AgState; target: string }) {
  const stateAt = useAgStore(s => s.stateAt);
  const wait = useLeft(room.me.shoutWait, stateAt);
  const dozing = !!room.players.find(p => p.userId === target)?.dozing;
  return (
    <div className="flex flex-col" data-testid="ag-shouts" style={{ gap: 6 }}>
      <Mute>📣 დაუძახე: <b style={{ color: C.gold }}><Who room={room} id={target} /></b>{!dozing && wait > 0 ? ` · ${Math.ceil(wait / 1000)} წმ` : ''}</Mute>
      {room.me.shouts.map((p, i) => <Btn key={p.id} testId="ag-shout" tone={dozing && i === 0 ? 'gold' : 'wood'} disabled={!dozing && wait > 0} onClick={() => act('shout', { target, phrase: p.id })} style={{ minHeight: 46, fontSize: 13.5, fontWeight: 800 }}>{p.text}</Btn>)}
    </div>
  );
}

const TRICK_UI: Array<[AgTrick, string, string]> = [['wasps', '🐝', 'კრაზანები'], ['goat', '🐐', 'თხა'], ['fog', '🌫', 'ნისლი']];

function LordField({ room }: { room: AgState }) {
  const e = myEstate(room)!;
  const [picked, setPicked] = useState<string | null>(null);
  const stateAt = useAgStore(s => s.stateAt);
  const trickWait = useLeft(room.me.trickWait, stateAt);
  const player = (id: string) => room.players.find(p => p.userId === id);
  const sleeper = e.peasants.find(id => player(id)?.dozing);
  const target = picked && player(picked)?.dozing ? picked : sleeper ?? (picked && e.peasants.includes(picked) ? picked : e.peasants[0]);
  const rivals = room.estates.filter(x => x.id !== e.id).flatMap(x => x.peasants).filter(id => !player(id)?.left);
  return (
    <>
      <div className="flex flex-col" data-testid="ag-mine" style={{ gap: 6 }}>
        {e.peasants.map(id => {
          const p = player(id);
          if (!p || p.left) return null;
          return (
            <Row key={id} room={room} id={id} testId="ag-worker" onClick={() => setPicked(id)} tone={p.dozing ? 'red' : target === id ? 'gold' : undefined}
              icon={p.dozing ? <Dozer size={40} /> : undefined}
              sub={p.dozing ? 'ნაქსოვი ქუდით სძინავს!' : p.trick === 'goat' ? '🐐 თხას ებრძვის' : p.trick === 'wasps' ? '🐝 კრაზანებს იგერიებს' : p.trick === 'fog' ? '🌫 ნისლშია' : e.foreman === id ? '⭐ ბრიგადირი შრომობს' : 'შრომობს'}
              right={<span style={{ fontSize: 24 }}>{p.dozing ? '💤' : WORK[room.work!].icon}</span>} />
          );
        })}
      </div>
      {target && <Shouts room={room} target={target} />}
      {rivals.length > 0 && (
        <Panel testId="ag-tricks" style={{ padding: 8 }}>
          <Mute style={{ marginBottom: 4 }}>😈 მეტოქის გლეხებს ხრიკი მოუწყვე{trickWait > 0 ? ` · ${Math.ceil(trickWait / 1000)} წმ` : ''}</Mute>
          {rivals.map(id => (
            <div key={id} className="flex items-center" style={{ gap: 6, marginTop: 4 }}>
              <span className="truncate" style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700 }}><Who room={room} id={id} /></span>
              {TRICK_UI.map(([kind, icon, label]) => <Btn key={kind} testId={`ag-trick-${kind}`} label={label} disabled={trickWait > 0} onClick={() => act('trick', { peasant: id, kind })} style={{ width: 48, minHeight: 44, padding: 0, fontSize: 20 }}>{icon}</Btn>)}
            </div>
          ))}
        </Panel>
      )}
    </>
  );
}

/** Everybody of these estates at work (the sleepers asleep). */
function Field({ room, ids }: { room: AgState; ids: string[] }) {
  const people = ids.map(id => room.players.find(p => p.userId === id)).filter(p => !!p && !p.left).map(p => ({ id: p!.userId, name: p!.nickname, dozing: p!.dozing }));
  return people.length ? <FieldScene work={room.work!} people={people} /> : null;
}

function Work({ room }: { room: AgState }) {
  if (room.me.role === 'peasant') return <><WorkGame room={room} /><Ranking room={room} limit={3} /></>;
  if (room.me.role === 'lord') return <><Field room={room} ids={myEstate(room)!.peasants} /><LordField room={room} /><Ranking room={room} /></>;
  return (
    <>
      {room.estates.map(e => <Field key={e.id} room={room} ids={e.peasants} />)}
      <Ranking room={room} />
    </>
  );
}

/** The fox's hole at a moment: the same sum as the server's (agService.foxAt). */
const FOX_MS = 1100;
const foxAt = (seed: number, t: number): number => { const k = Math.floor(Math.max(0, t) / FOX_MS); return (seed + k * 5 + Math.floor(k / 3)) % 6; };

/** The whole village at once: the king, hail, the fox, a fire. */
function Happening({ room }: { room: AgState }) {
  const ev = room.event!;
  const meta = EVENT[ev.kind];
  const stateAt = useAgStore.getState().stateAt;
  const anchor = useRef<{ step: number; at: number } | null>(null);
  if (!anchor.current || anchor.current.step !== room.step) anchor.current = { step: room.step, at: stateAt - ev.elapsed };
  const start = anchor.current.at;
  const [t, setT] = useState(() => Date.now() - start);
  const [flash, setFlash] = useState<string | null>(null);
  const over = room.phase === 'aftermath';
  useEffect(() => { if (over) return; const i = window.setInterval(() => setT(Date.now() - start), 100); return () => window.clearInterval(i); }, [start, over]);
  const tap = (cell?: number) => {
    try { navigator.vibrate?.(10); } catch { /* an iPhone */ }
    void useAgStore.getState().eventTap(Math.round(Date.now() - start), cell).then(f => setFlash(f));
  };
  const kingHere = ev.kind === 'king' && t >= ev.arriveAt;
  const kingGone = ev.kind === 'king' && t > ev.arriveAt + ev.window;
  const playingNow = room.me.playing && !over;
  return (
    <>
      <Panel tone="parch" testId="ag-event" style={{ textAlign: 'center' }}>
        <p className="ag-pop font-display font-black" style={{ margin: 0, fontSize: 22 }}>{meta.icon} {meta.title}</p>
        <p style={{ margin: '4px 0 0', fontSize: 14, fontWeight: 700 }}>{over ? (ev.result?.every(r => r.ok) ? 'ყველამ გაართვა თავი!' : ev.result?.some(r => r.ok) ? 'ზოგმა შეძლო, ზოგმა ვერა…' : 'ვერავინ მოასწრო…') : meta.ask}</p>
      </Panel>
      {!over && (ev.kind === 'hail' || ev.kind === 'fire') && <Weather kind={ev.kind} />}
      {!over && ev.kind === 'king' && (
        <div data-testid="ag-king" data-here={kingHere ? '1' : '0'} className="flex flex-col items-center justify-center" style={{ minHeight: 150, borderRadius: 16, background: kingHere ? 'radial-gradient(circle,#7a5a1f,#2b2113)' : '#2b2113', border: `1px solid ${C.line}` }}>
          {kingHere && !kingGone ? <span className="ag-pop"><King /></span> : <Mute style={{ fontSize: 15 }}>{kingGone ? 'მეფე ჩაიარა' : '🥁 მოლოდინი…'}</Mute>}
        </div>
      )}
      {!over && ev.kind === 'fox' && (
        <div className="grid" data-testid="ag-holes" style={{ gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
          {[0, 1, 2, 3, 4, 5].map(i => {
            const here = foxAt(ev.seed, t) === i;
            return (
              <button key={i} type="button" data-testid={`ag-hole-${i}`} data-fox={here ? '1' : '0'} aria-label={here ? 'მელა' : 'ცარიელი ხვრელი'} disabled={!playingNow} onPointerDown={e => { e.preventDefault(); tap(i); }}
                className="flex items-end justify-center" style={{ minHeight: 88, borderRadius: 14, background: 'radial-gradient(60% 40% at 50% 80%,#120b05 60%,transparent 62%),#4a3419', border: `1px solid ${C.line}` }}>
                {here && <span className="ag-pop" style={{ marginBottom: 10 }}><Fox size={62} /></span>}
              </button>
            );
          })}
        </div>
      )}
      {playingNow && ev.kind !== 'fox' && (
        <Btn tone="gold" testId="ag-event-btn" disabled={ev.kind === 'king' && ev.bowed} onClick={() => tap()} style={{ minHeight: 84, fontSize: 22 }}>{meta.button}</Btn>
      )}
      {playingNow && <p role="status" style={{ margin: 0, minHeight: 20, textAlign: 'center', fontSize: 14, fontWeight: 800, color: C.gold }}>{ev.kind === 'king' && ev.bowed ? (ev.mine > 0 ? '✓ დროულად დაიხარე' : flash === 'early' ? '😳 ნაადრევად დაიხარე!' : 'დაიხარე…') : ev.mine > 0 ? `შენი წვლილი: ${ev.mine}` : ''}</p>}
      <Panel testId="ag-event-teams" style={{ padding: '8px 12px' }}>
        {ev.teams.map(team => {
          const e = room.estates[team.estate]!, res = ev.result?.find(r => r.estate === team.estate);
          return (
            <div key={team.estate} style={{ margin: '4px 0' }}>
              <div className="flex justify-between" style={{ gap: 8, fontSize: 13, fontWeight: 800 }}>
                <span className="truncate">🎩 {nameOf(room, e.lord)}</span>
                <span style={{ flexShrink: 0, color: res ? (res.ok ? C.green : C.redInk) : C.ink }}>{res ? (res.ok ? `✓ +${res.points} 🌾` : `✗ ${res.points} 🌾`) : `${Math.min(team.count, team.goal)}/${team.goal}`}</span>
              </div>
              <div style={{ height: 10, borderRadius: 9, background: '#3b2d1c', overflow: 'hidden' }}><div style={{ height: '100%', width: `${Math.min(100, team.count / team.goal * 100)}%`, background: res && !res.ok ? C.red : 'linear-gradient(90deg,#f2c96d,#fff0c4)' }} /></div>
            </div>
          );
        })}
      </Panel>
    </>
  );
}

/** A bot has no voice: what it says stands in a bubble. */
function Bubble({ room }: { room: AgState }) {
  const say = room.say;
  if (!say) return null;
  return (
    <div key={say.n} data-testid="ag-bubble" className="ag-pop flex items-start" style={{ gap: 8 }}>
      <Face room={room} id={say.who} size={40} />
      <div style={{ flex: 1, minWidth: 0, padding: '8px 12px', borderRadius: '4px 16px 16px 16px', background: C.parch, color: C.parchInk }}>
        <p style={{ margin: 0, fontSize: 11.5, fontWeight: 800, color: '#8a5a1f' }}>{nameOf(room, say.who)}</p>
        <p style={{ margin: 0, fontSize: 15, fontWeight: 800, lineHeight: 1.45, whiteSpace: 'pre-line' }}>{say.text}</p>
      </div>
    </div>
  );
}

function Share({ room }: { room: AgState }) {
  if (room.me.role !== 'peasant') {
    return <Waiting art={<Sack size={110} full />} text={room.me.role === 'lord' ? 'გლეხები ტომრებთან ფუსფუსებენ… მალე ბეღლის ჯამს ნახავ. რას აბარებენ — ვერ გაიგებ.' : 'გლეხები ჩაბარებას წყვეტენ.'} />;
  }
  const made = room.me.made, sel = room.me.share;
  const options: Array<[number, number, string]> = [[0, 0, 'ყველაფერს ვაბარებ'], [1, 0.25, 'ცოტას დავმალავ'], [2, 0.5, 'ნახევარს დავმალავ']];
  return (
    <>
      <Panel style={{ textAlign: 'center' }}>
        <div className="flex justify-center"><Sack size={96} full={!!sel} /></div>
        <Head>მოაგროვე {made}</Head>
        <Mute>საიდუმლოდ გადაწყვიტე. თავადი მხოლოდ ბეღლის საერთო ჯამს ნახავს.</Mute>
      </Panel>
      {options.map(([choice, part, label]) => (
        <Btn key={choice} testId={`ag-share-${choice}`} tone={sel === choice ? 'gold' : 'wood'} onClick={() => act('share', { choice })} style={{ minHeight: 58 }}>
          {label}<span style={{ display: 'block', fontSize: 12, fontWeight: 600, opacity: 0.85 }}>ბეღელში {made - Math.round(made * part)} · ტომარაში {Math.round(made * part)}</span>
        </Btn>
      ))}
    </>
  );
}

function SearchResult({ room, e }: { room: AgState; e: { peasant: string; caught: boolean; found: number } }) {
  return (
    <Panel testId="ag-search-result" tone={e.caught ? 'red' : 'gold'} style={{ textAlign: 'center' }}>
      <p className="ag-pop" style={{ margin: 0, fontSize: 34 }}>{e.caught ? '🚨' : '😇'}</p>
      <p className="font-display font-black" style={{ margin: 0, fontSize: 16, lineHeight: 1.45 }}><Who room={room} id={e.peasant} /> {e.caught ? `დაიჭირე: ${e.found} კალათი ბეღელს დაუბრუნდა!` : 'სუფთა აღმოჩნდა — გამოწვევა გელის!'}</p>
    </Panel>
  );
}

function Report({ room }: { room: AgState }) {
  const e = myEstate(room), role = room.me.role;
  const [ask, setAsk] = useState<string | null>(null);
  if (role === 'lord' && e) {
    const busy = !e || (!room.me.searched && !room.me.trusted);
    return (
      <>
        <Panel tone="gold" testId="ag-barn" style={{ textAlign: 'center' }}>
          <Mute>ამ სეზონში ბეღელში შემოვიდა</Mute>
          <p className="font-display font-black" style={{ margin: 0, fontSize: 40, color: C.gold }}>{e.seasonBarn}</p>
          <Mute>🎙 ჰკითხე: „რამდენი მოაგროვე, ხიხო?“ — შეიძლება მოგატყუონ.</Mute>
        </Panel>
        {room.me.searched ? <SearchResult room={room} e={room.me.searched} /> : room.me.trusted ? <Waiting text="ენდე გლეხებს. ღმერთმა ქნას!" /> : <Mute style={{ textAlign: 'center' }}>სეზონში ერთი ტომრის გაჩხრეკა შეგიძლია</Mute>}
        {e.peasants.map(id => {
          const offer = room.me.bribes.find(b => b.peasant === id);
          return (
            <div key={id} className="flex flex-col" style={{ gap: 4 }}>
              <Row room={room} id={id} testId="ag-report-row" sub={room.players.find(p => p.userId === id)?.marked ? '🔖 ქურდად მონიშნული' : offer?.status === 'yes' ? `🤝 ქრთამი აიღე: ${offer.amount}` : 'რას ამბობს?'}
                right={busy && offer?.status !== 'yes' ? <Btn testId="ag-search" tone={ask === id ? 'red' : 'wood'} onClick={() => { if (ask === id) { act('search', { peasant: id }); setAsk(null); } else setAsk(id); }} style={{ minHeight: 44, fontSize: 13 }}>{ask === id ? 'ნამდვილად?' : '🔍 ჩხრეკა'}</Btn> : null} />
              {offer?.status === 'offer' && busy && (
                <Panel tone="parch" testId="ag-bribe-offer" style={{ padding: 8 }}>
                  <p style={{ margin: '0 0 6px', fontWeight: 800, fontSize: 13.5 }}>🤫 „ბატონო, აჰა {offer.amount} კალათი — და ტომარას ნუ შეხედავ“</p>
                  <div className="flex" style={{ gap: 8 }}>
                    <Btn tone="green" testId="ag-bribe-yes" onClick={() => act('bribe_answer', { peasant: id, accept: true })} style={{ flex: 1 }}>ვიღებ</Btn>
                    <Btn tone="red" testId="ag-bribe-no" onClick={() => act('bribe_answer', { peasant: id, accept: false })} style={{ flex: 1 }}>არა!</Btn>
                  </div>
                </Panel>
              )}
            </div>
          );
        })}
        {busy && <Btn testId="ag-trust" onClick={() => act('trust')}>🤝 ვენდობი, არავის ვჩხრეკ</Btn>}
      </>
    );
  }
  if (role === 'peasant' && e) {
    const offer = room.me.bribe;
    return (
      <>
        <Panel tone="parch" style={{ textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>🎙 უთხარი ბატონს, რამდენი მოაგროვე!</p>
          <p style={{ margin: '4px 0 0', fontSize: 13 }}>(სიმართლე აუცილებელი არ არის)</p>
        </Panel>
        <Panel style={{ textAlign: 'center' }} testId="ag-my-sack">
          <div className="flex justify-center"><Sack size={80} full={room.me.sack > 0} /></div>
          <Mute>სინამდვილეში მოაგროვე <b style={{ color: C.ink }}>{room.me.made}</b> · ტომარაში გაქვს <b style={{ color: C.gold }}>{room.me.sack}</b></Mute>
        </Panel>
        {offer ? <Waiting text={offer.status === 'offer' ? `ქრთამი შეთავაზებულია (${offer.amount}) — ბატონი ფიქრობს…` : offer.status === 'yes' ? '🤝 ბატონმა ქრთამი აიღო. ტომარა ხელუხლებელია!' : '🙅 ბატონმა ქრთამი არ აიღო.'} />
          : room.me.sack >= 5 && (
            <div className="flex flex-col" style={{ gap: 6 }}>
              <Mute style={{ textAlign: 'center' }}>ქრთამი ტომრიდან (ბატონს პირადად ერგება)</Mute>
              <div className="flex" style={{ gap: 8 }}>{[5, 10, 20].map(n => <Btn key={n} testId={`ag-bribe-${n}`} disabled={n > room.me.sack} onClick={() => act('bribe', { amount: n })} style={{ flex: 1 }}>🤫 {n}</Btn>)}</div>
            </div>
          )}
      </>
    );
  }
  return (
    <>
      <Waiting art={<Aristocrat size={80} />} text="გლეხები ანგარიშს აბარებენ. ვის დაუჯერებს ბატონი?" />
      {room.estates.map(x => <Row key={x.id} room={room} id={x.lord} sub={`ბეღელში: ${x.seasonBarn}`} />)}
    </>
  );
}

function Penalty({ room }: { room: AgState }) {
  const p = room.penalty;
  if (!p) return null;
  const swap = room.phase === 'swap';
  const chooser = swap ? room.me.role === 'peasant' && room.me.estate === p.estate : p.peasant === room.myUserId;
  const performer = p.lord === room.myUserId;
  return (
    <>
      <Panel tone={swap ? 'red' : 'gold'} testId={swap ? 'ag-swap' : 'ag-penalty'} style={{ textAlign: 'center' }}>
        <div className="flex justify-center items-end" style={{ gap: 14 }}>
          {swap ? <><span className="ag-pop"><Aristocrat size={76} /></span><span style={{ fontSize: 30, alignSelf: 'center' }}>🔄</span><span className="ag-pop"><Peasant size={76} hat="knit" /></span></> : <Aristocrat size={80} />}
        </div>
        <Head style={{ fontSize: swap ? 22 : 17 }}>{swap ? 'აჯანყება! როლები გაიცვალა' : <><Who room={room} id={p.peasant!} /> სუფთა იყო!</>}</Head>
        <Mute style={{ fontSize: 14 }}>{swap ? <>ერთი წუთით <Who room={room} id={p.lord} /> გლეხია, გლეხები კი ბატონები.</> : <><Who room={room} id={p.lord} /> უნდა შეასრულოს გამოწვევა</>}</Mute>
      </Panel>
      {p.chosen ? (
        <Panel tone="parch" testId="ag-challenge" style={{ textAlign: 'center' }}>
          <p className="ag-pop" style={{ margin: 0, fontSize: 20, fontWeight: 900, lineHeight: 1.45 }}>{p.chosen}</p>
          <p style={{ margin: '6px 0 0', fontSize: 13 }}>{performer ? '🎙 შენ ასრულებ — ხმამაღლა!' : '👂 უსმინეთ ბატონს'}</p>
        </Panel>
      ) : chooser ? (
        <>
          <Head style={{ fontSize: 15 }}>აირჩიე, რა გააკეთოს ბატონმა</Head>
          {p.options.map(o => <Btn key={o.i} testId="ag-option" onClick={() => act('pick', { i: o.i })} style={{ fontSize: 14, fontWeight: 800 }}>{o.text}</Btn>)}
        </>
      ) : <Waiting text="გლეხი გამოწვევას ირჩევს…" />}
      {(swap ? chooser : chooser || performer) && p.chosen && <Btn tone="green" testId="ag-challenge-done" onClick={() => act('challenge_done')}>{performer ? 'შევასრულე ✓' : swap ? 'საკმარისია, ვაპატიეთ ✓' : 'შესრულდა ✓'}</Btn>}
      {swap && room.me.shouts.length > 0 && room.me.role === 'peasant' && (
        <div className="flex flex-col" style={{ gap: 6 }}>
          <Mute>📣 ახლა შენ დაუძახე ყოფილ ბატონს:</Mute>
          {room.me.shouts.map(q => <Btn key={q.id} testId="ag-shout" onClick={() => act('shout', { target: p.lord, phrase: q.id })} style={{ fontSize: 13.5 }}>{q.text}</Btn>)}
        </div>
      )}
    </>
  );
}

function Revolt({ room }: { room: AgState }) {
  if (!room.me.revolt) return <Waiting art={<div className="flex"><Peasant size={70} /><Peasant size={70} hat="scarf" /><Peasant size={70} hat="knit" /></div>} text="გლეხები ჩურჩულებენ… ბატონო, ფრთხილად!" />;
  const vote = room.me.revolt.vote;
  return (
    <Panel tone="red" testId="ag-revolt" style={{ textAlign: 'center' }}>
      <p style={{ margin: 0, fontSize: 36 }}>🔥</p>
      <Head>აჯანყება მოვაწყოთ?</Head>
      <Mute>ხმა ფარულია. უმრავლესობა თუ დაეთანხმება, ერთი წუთით ბატონი გლეხი გახდება.</Mute>
      <div className="flex" style={{ gap: 8, marginTop: 10 }}>
        <Btn tone={vote === true ? 'gold' : 'red'} testId="ag-revolt-yes" onClick={() => act('revolt', { yes: true })} style={{ flex: 1 }}>✊ კი!</Btn>
        <Btn tone={vote === false ? 'gold' : 'wood'} testId="ag-revolt-no" onClick={() => act('revolt', { yes: false })} style={{ flex: 1 }}>ბატონი გვიყვარს</Btn>
      </div>
    </Panel>
  );
}

function Stage({ room }: { room: AgState }) {
  const s = room.stage!;
  const meta = STAGE[s.type];
  const speaking = s.speaker === room.myUserId;
  const onStage = room.phase === 'speak' && s.speaker ? [s.speaker] : s.speakers;
  const prompt = (
    <Panel tone="parch" testId="ag-prompt" style={{ textAlign: 'center' }}>
      {s.type === 'shairoba' && <><p style={{ margin: 0, fontSize: 12, color: '#8a5a1f', fontWeight: 800 }}>შაირის თემა</p><p style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 900 }}>{s.theme}</p></>}
      {s.type === 'toast' && <><p style={{ margin: 0, fontSize: 13, fontWeight: 800 }}>{meta.ask}:</p><div className="flex flex-wrap justify-center" style={{ gap: 6, marginTop: 6 }}>{s.words.map(w => <span key={w} style={{ padding: '4px 12px', borderRadius: 99, background: '#6e2733', color: '#fff', fontWeight: 900, fontSize: 16 }}>{w}</span>)}</div></>}
      {s.type === 'excuse' && <><p style={{ margin: 0, fontSize: 22, fontWeight: 900 }}>„რატომ გეძინა?“</p><p style={{ margin: '4px 0 0', fontSize: 13 }}>{s.hint}</p></>}
      {s.type === 'animal' && (s.animal
        ? <><p style={{ margin: 0, fontSize: 13, fontWeight: 800 }}>{room.phase === 'verdict' ? 'ეს იყო' : '🤫 მხოლოდ შენ ხედავ — გამოსცე ხმა, სიტყვის გარეშე!'}</p><p style={{ margin: '4px 0 0', fontSize: 28, fontWeight: 900 }}>{s.animal}</p></>
        : <p style={{ margin: 0, fontSize: 16, fontWeight: 900 }}>{meta.ask}</p>)}
    </Panel>
  );
  return (
    <>
      <div data-testid="ag-stage" data-type={s.type} style={{ borderRadius: 18, padding: '10px 12px 14px', textAlign: 'center', background: 'radial-gradient(60% 90% at 50% 0%,rgba(255,224,140,.34),transparent 70%),#1d140b', border: `1px solid ${C.line}` }}>
        <Head>{meta.icon} {meta.name}</Head>
        <div className="flex justify-center items-start" style={{ gap: 18, marginTop: 8 }}>
          {onStage.map(id => (
            <div key={id} className="ag-pop flex flex-col items-center" style={{ minWidth: 0, maxWidth: 140, gap: 4 }}>
              <span style={{ borderRadius: 99, animation: room.phase === 'speak' ? 'agGlow 1.4s infinite' : undefined, display: 'flex' }}><Face room={room} id={id} size={72} /></span>
              <span className="font-display font-bold" style={{ fontSize: 14, lineHeight: 1.3 }}><Who room={room} id={id} /></span>
            </div>
          ))}
        </div>
        {room.phase === 'speak' && <p style={{ margin: '8px 0 0', fontSize: 14, fontWeight: 900, color: C.gold }}>{speaking ? '🎙 შენი ჯერია — ილაპარაკე!' : '👂 ჩუმად, სცენაზეა გამომსვლელი'}</p>}
        {room.phase === 'intro' && <p style={{ margin: '8px 0 0', fontSize: 14, color: C.mute }}>{speaking || s.speakers.includes(room.myUserId) ? 'მოემზადე, ახლავე გამოხვალ!' : meta.ask}</p>}
      </div>
      {prompt}
      {speaking && <Btn tone="gold" testId="ag-speak-done" onClick={() => act('speak_done')}>დავასრულე ✓</Btn>}
      {room.phase === 'vote' && (
        <div className="flex flex-col" data-testid="ag-vote" style={{ gap: 8 }}>
          {s.myVote !== null ? <Waiting text="ხმა მიცემულია ✓" />
            : !s.canVoteFor.length ? <Waiting text={s.type === 'animal' ? 'გამომსვლელის მამული გამოიცნობს.' : 'საკუთარ თავსა და მამულს ხმას ვერ მისცემ — დაელოდე.'} />
              : s.type === 'shairoba' ? <>
                {s.canVoteFor.map(id => <Btn key={id} tone="gold" testId="ag-vote-for" onClick={() => act('stage_vote', { choice: id })}>👏 {nameOf(room, id)}</Btn>)}
                <Btn testId="ag-vote-none" onClick={() => act('stage_vote', { choice: 'none' })}>არც ერთი არ მომეწონა</Btn>
              </> : s.type === 'animal' ? (
                <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>{s.options.map(o => <Btn key={o} testId="ag-vote-animal" onClick={() => act('stage_vote', { choice: o })} style={{ minHeight: 56 }}>{o}</Btn>)}</div>
              ) : (
                <div className="flex" style={{ gap: 8 }}>
                  <Btn tone="green" testId="ag-vote-yes" onClick={() => act('stage_vote', { choice: 'yes' })} style={{ flex: 1, minHeight: 60 }}>{s.type === 'excuse' ? '👍 ვიჯერებ' : '👏 ბრავო!'}</Btn>
                  <Btn tone="red" testId="ag-vote-no" onClick={() => act('stage_vote', { choice: 'no' })} style={{ flex: 1, minHeight: 60 }}>{s.type === 'excuse' ? '🤨 არ მჯერა' : '👎 სუსტია'}</Btn>
                </div>
              )}
          <Mute style={{ textAlign: 'center' }}>ხმა მისცა {s.voted}/{s.voters}</Mute>
        </div>
      )}
      {room.phase === 'verdict' && s.result && (
        <Panel tone="gold" testId="ag-verdict" style={{ textAlign: 'center' }}>
          <p className="ag-pop" style={{ margin: 0, fontSize: 34 }}>{s.result.passed ? '👏' : '🙈'}</p>
          <Head>{s.type === 'shairoba'
            ? s.result.winners.length > 1 ? 'ფრე! ორივე ყოჩაღია' : s.result.winners[0] ? <>გაიმარჯვა <Who room={room} id={s.result.winners[0]} /></> : 'არავინ მოეწონა ხალხს'
            : s.result.passed ? (s.type === 'animal' ? 'გამოიცნეს!' : s.type === 'excuse' ? 'დაუჯერეს!' : 'სადღეგრძელო მიღებულია!') : (s.type === 'animal' ? 'ვერ გამოიცნეს…' : s.type === 'excuse' ? 'ვერავინ დაიჯერა!' : 'სადღეგრძელო ჩავარდა')}</Head>
          {s.type === 'shairoba' && <Mute>{s.speakers.map(id => `${nameOf(room, id)}: ${s.result!.tally[id] ?? 0}`).join(' · ')} ხმა</Mute>}
          {(s.type === 'toast' || s.type === 'excuse') && <Mute>👍 {s.result.tally.yes ?? 0} · 👎 {s.result.tally.no ?? 0}</Mute>}
          {s.result.bonus.map((b, i) => <p key={i} style={{ margin: '4px 0 0', fontWeight: 900, color: C.gold }}>+{b.points} 🌾 თავად {nameOf(room, room.estates[b.estate]?.lord)}-ს</p>)}
        </Panel>
      )}
    </>
  );
}

function Season({ room }: { room: AgState }) {
  const s = room.summary;
  if (!s) return null;
  return (
    <>
      <div data-testid="ag-summary" style={{ textAlign: 'center' }}>
        <Village height={70} />
        <Head style={{ marginTop: 8 }}>{seasonName(room.season)} დასრულდა</Head>
      </div>
      {room.estates.map(e => {
        const gained = s.barns.find(b => b.estate === e.id)?.gained ?? 0;
        return <Row key={e.id} room={room} id={e.lord} sub={`ამ სეზონში +${gained}`} right={<b style={{ fontSize: 22, color: C.gold }}>🌾 {e.harvest}</b>} />;
      })}
      <Panel style={{ padding: '8px 12px' }}>
        {s.tasks.map((t, i) => <p key={i} style={{ margin: '2px 0', fontSize: 13, lineHeight: 1.45 }}>{t.ok ? '🤫✅' : '🤫❌'} <Who room={room} id={t.who} />: {t.task}{t.ok ? ' (+10)' : ''}</p>)}
        {s.dozed.length > 0 && <p style={{ margin: '4px 0 0', fontSize: 13 }}>💤 ჩაეძინა: {s.dozed.map(id => nameOf(room, id)).join(', ')}</p>}
        {s.caught.length > 0 && <p style={{ margin: '4px 0 0', fontSize: 13 }}>🚨 დაიჭირეს: {s.caught.map(id => nameOf(room, id)).join(', ')}</p>}
      </Panel>
      <ReadyBtn room={room} />
    </>
  );
}

function SealPhase({ room }: { room: AgState }) {
  const [sel, setSel] = useState<string | null>(null);
  const done = room.me.sealed !== null;
  if (room.me.role !== 'lord') {
    return (
      <>
        <Panel tone="gold" style={{ textAlign: 'center' }}><div className="flex justify-center ag-pop"><SealRing size={110} /></div><Head>თავადები ფიქრობენ…</Head><Mute>{room.test ? '🧪 სატესტო — ქოინი არ ირიცხება' : room.noCoin ? '🔒 დახურული ოთახი — ქოინი არ ირიცხება' : 'ვის დაუსვამენ ბეჭედს? ერთ გლეხს — ერთი ნამდვილი ქოინი.'}</Mute></Panel>
      </>
    );
  }
  if (done) return <Waiting art={<SealRing />} text={room.me.sealed ? `ბეჭედი დასმულია: ${nameOf(room, room.me.sealed)}${room.test || room.noCoin ? '' : ' (+1 ქოინი)'}` : 'ამჯერად არავინ დაგიჯილდოებია.'} />;
  const picked = room.me.sealChoices.find(c => c.id === sel);
  return (
    <>
      <div className="flex justify-center"><SealRing size={84} /></div>
      <Mute style={{ textAlign: 'center' }}>მხოლოდ ერთ, შენს გლეხს შეგიძლია ბეჭდის დასმა</Mute>
      {room.me.sealChoices.map(c => (
        <Row key={c.id} room={room} id={c.id} testId="ag-seal-row" tone={sel === c.id ? 'gold' : undefined} onClick={() => setSel(c.id)}
          sub={`🌾 ${c.produced} · 🎒 ${c.sack}${c.caught ? ` · 🚨 ${c.caught}` : ''}${c.dozes ? ` · 💤 ${c.dozes}` : ''}`} right={<span style={{ fontSize: 24 }}>{sel === c.id ? '🔏' : '○'}</span>} />
      ))}
      {!room.me.sealChoices.length && <Waiting text="შენს მამულში ბეჭდის მიმღები (რეალური ანგარიში) არ არის." />}
      {room.test && <Mute style={{ textAlign: 'center' }}>🧪 სატესტო — ქოინი არ ირიცხება</Mute>}
      <Btn tone="gold" testId="ag-seal" disabled={!picked} onClick={() => act('seal', { peasant: sel })}>{picked ? `🔏 ${nameOf(room, picked.id)}-ის ბეჭედი${room.test || room.noCoin ? '' : ' — +1 ქოინი'}` : 'აირჩიე გლეხი'}</Btn>
      <Btn testId="ag-seal-none" onClick={() => act('seal', { peasant: null })}>არავინ იმსახურებს</Btn>
    </>
  );
}

function Thanks({ room }: { room: AgState }) {
  const who = room.thanks?.who;
  if (!who) return null;
  const me = who === room.myUserId;
  const said = room.say?.who === who;
  return (
    <>
      <Confetti key={who} />
      <Panel tone="gold" testId="ag-thanks" style={{ textAlign: 'center' }}>
        <SealStamp key={who} />
        <div className="flex justify-center" style={{ marginTop: 6 }}><span className="ag-pop" style={{ display: 'flex', borderRadius: 99, animationDelay: '.6s' }}><Face room={room} id={who} size={72} /></span></div>
        <Head style={{ fontSize: 22 }}><Who room={room} id={who} /></Head>
        <p data-testid="ag-coin" style={{ margin: '6px 0 0', fontSize: 15, fontWeight: 900 }}>{room.test ? '🧪 სატესტო — ქოინი არ ირიცხება' : room.noCoin ? '🔒 დახურული ოთახი — ქოინი არ ირიცხება' : '🪙 +1 ნამდვილი ქოინი'}</p>
        <Mute>ბეჭედი: {room.thanks!.lords.map(id => `თავადი ${nameOf(room, id)}`).join(', ')}</Mute>
      </Panel>
      {me && !said && <Btn tone="gold" testId="ag-thank" onClick={() => act('thank')} style={{ minHeight: 60, fontSize: 18 }}>🙇 „მადლობა, ბატონო!“</Btn>}
      {me && said && <Btn testId="ag-thanks-done" onClick={() => act('thanks_done')}>დავასრულე ✓</Btn>}
    </>
  );
}

function Body({ room }: { room: AgState }) {
  switch (room.phase) {
    case 'roles': return <Roles room={room} />;
    case 'pitch': case 'bid': case 'sold': return <Auction room={room} />;
    case 'assign': return <Assign room={room} />;
    case 'ready': return <Ready room={room} />;
    case 'work': return <Work room={room} />;
    case 'share': return <Share room={room} />;
    case 'report': return <Report room={room} />;
    case 'penalty': case 'swap': return <Penalty room={room} />;
    case 'revolt': return <Revolt room={room} />;
    case 'intro': case 'speak': case 'vote': case 'verdict': return room.stage ? <Stage room={room} /> : null;
    case 'season': return <Season room={room} />;
    case 'seal': return <SealPhase room={room} />;
    case 'thanks': return <Thanks room={room} />;
    case 'event': case 'aftermath': return room.event ? <Happening room={room} /> : null;
    default: return null;
  }
}

/** The last thing that happened in the village, said under the barns. */
function Ticker({ room }: { room: AgState }) {
  const last = room.feed[room.feed.length - 1];
  const [gone, setGone] = useState(0);
  useEffect(() => { if (!last) return; const t = window.setTimeout(() => setGone(last.n), 6000); return () => window.clearTimeout(t); }, [last?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!last || gone === last.n || last.kind === 'say') return null;
  return <p key={last.n} data-testid="ag-feed" role="status" className="ag-in" style={{ margin: 0, padding: '5px 10px', borderRadius: 12, fontSize: 12.5, lineHeight: 1.4, background: 'rgba(0,0,0,.45)', border: `1px solid ${C.line}` }}>{last.text}</p>;
}

export function AgPlay({ room }: { room: AgState }) {
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '0 12px 20px', gap: 8 }}>
      <Estates room={room} />
      <Ticker room={room} />
      <div key={`${room.step}`} className="ag-in flex flex-col" style={{ gap: 8 }}><Bubble room={room} /><Body room={room} /></div>
    </div>
  );
}

/** 🤫 my task · 🕵️ «დავიჭირე!» · ☝️ the whim · ⏭ the host's skip. */
export function Toolbar({ room, isHost }: { room: AgState; isHost: boolean }) {
  const [sheet, setSheet] = useState<'task' | 'catch' | 'whim' | null>(null);
  const [suspect, setSuspect] = useState<string | null>(null);
  const stateAt = useAgStore(s => s.stateAt);
  const catchWait = useLeft(room.catching?.wait ?? 0, stateAt);
  const whimWait = useLeft(room.me.whimWait, stateAt);
  useEffect(() => { setSheet(null); setSuspect(null); }, [room.phase]);
  const lord = room.me.role === 'lord' && !!room.whim;
  const open = (s: typeof sheet) => { setSuspect(null); setSheet(s); };
  const others = room.players.filter(p => !p.left && p.userId !== room.myUserId);
  const peasants = room.estates.flatMap(e => e.peasants).filter(id => id !== room.myUserId && room.players.some(p => p.userId === id && !p.left));
  // Icon over word: four of them share a narrow phone without breaking a word.
  const small = { flex: 1, minWidth: 0, minHeight: 50, padding: '3px 2px', fontSize: 11, lineHeight: 1.25, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' } as const;
  if (!room.me.playing && !isHost) return null;
  return (
    <div className="flex flex-shrink-0 mx-auto w-full" data-testid="ag-toolbar" style={{ maxWidth: 460, gap: 6, padding: '6px 12px calc(env(safe-area-inset-bottom, 0px) + 8px)' }}>
      {room.me.task && <Btn testId="ag-tool-task" onClick={() => open('task')} style={small}><span style={{ fontSize: 16 }}>🤫</span>დავალება</Btn>}
      {room.catching && <Btn testId="ag-tool-catch" tone="red" onClick={() => open('catch')} style={small}><span style={{ fontSize: 16 }}>🕵️</span>{S.catch}</Btn>}
      {lord && <Btn testId="ag-tool-whim" onClick={() => open('whim')} style={small}><span style={{ fontSize: 16 }}>☝️</span>ახირება</Btn>}
      {isHost && <Btn testId="ag-skip" label={S.skip} onClick={() => act('skip', { step: room.step })} style={{ ...small, flex: '0 0 52px', fontSize: 16 }}>⏭</Btn>}

      <BottomSheet open={sheet === 'task'} onClose={() => setSheet(null)} accent={C.gold} title="შენი დავალება" testId="ag-sheet-task"><TaskCard room={room} /></BottomSheet>
      <BottomSheet open={sheet === 'catch' && !!room.catching} onClose={() => setSheet(null)} accent={C.red} title={S.catch} testId="ag-sheet-catch">
        <div className="flex flex-col" style={{ gap: 6 }}>
          {catchWait > 0 && <Mute>დაელოდე {Math.ceil(catchWait / 1000)} წმ</Mute>}
          {!suspect ? <>
            <Mute>ვინ ასრულებდა საიდუმლო დავალებას?</Mute>
            {others.map(p => <Row key={p.userId} room={room} id={p.userId} testId="ag-suspect" onClick={() => setSuspect(p.userId)} />)}
          </> : <>
            <Mute>რა დავალება ჰქონდა <b style={{ color: C.ink }}>{nameOf(room, suspect)}</b>-ს? შეცდომა −3 🌾</Mute>
            {room.catching?.options.map(o => <Btn key={o.id} testId="ag-catch-task" disabled={catchWait > 0} onClick={() => { act('catch', { suspect, task: o.id }); setSheet(null); }} style={{ fontSize: 13.5, fontWeight: 700 }}>{o.text}</Btn>)}
          </>}
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === 'whim'} onClose={() => setSheet(null)} accent={C.gold} title={S.whim} testId="ag-sheet-whim">
        <div className="flex flex-col" style={{ gap: 6 }}>
          <Panel tone="parch" style={{ textAlign: 'center', fontWeight: 900 }}>{room.whim}</Panel>
          <Mute>ვინ დაარღვია? (−3 🌾){whimWait > 0 ? ` · დაელოდე ${Math.ceil(whimWait / 1000)} წმ` : ''}</Mute>
          {peasants.map(id => <Row key={id} room={room} id={id} right={<Btn testId="ag-violation" tone="red" disabled={whimWait > 0} onClick={() => { act('violation', { target: id }); setSheet(null); }} style={{ minHeight: 44, fontSize: 13 }}>დაარღვია!</Btn>} />)}
        </div>
      </BottomSheet>
    </div>
  );
}
