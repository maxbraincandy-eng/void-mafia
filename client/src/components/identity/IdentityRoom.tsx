import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useIdentityStore, myId } from '@/store/identityStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, TableToasts, useTableToasts, TableName, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { VgSeatBar, VgWaiting } from '@/components/voicegames/vgEntry';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import type { IdentityState, IdPlayerView, AnswerKind, IdEntry } from '@/types/identity';
import { ACCENT, BLUE, RED, INK, MUTE, LINE, PANEL, SECRET_LINE, TEAMS, NameFace, TimeBar, useLeft } from './identityUi';

const TONE = toneOf(ACCENT);
const ANSWERS: Array<{ a: AnswerKind; label: string; color: string }> = [
  { a: 'yes', label: 'დიახ', color: ACCENT }, { a: 'no', label: 'არა', color: RED }, { a: 'partly', label: 'ნაწილობრივ', color: '#ffcf5c' }, { a: 'unknown', label: 'არ ვიცი', color: '#9aa8cc' },
];
const answerOf = (a: AnswerKind) => ANSWERS.find(x => x.a === a)!;
/** Ready-made questions. They are the same for everybody and know nothing about anybody's name. */
export const SUGGESTED = [
  'აქტიური ვარ VOID-ში?', 'ხშირად ვარ ონლაინ?', 'ადმინი ვარ?', 'ხშირად ვთამაშობ?', 'მაფიაში ძლიერი ვარ?', 'გამორჩეული ნიკი მაქვს?',
  'ნიკი ლათინური ასოებით წერია?', 'ნიკში ციფრი ან სიმბოლო მაქვს?', 'დიდი ხნის წევრი ვარ?', 'სპეციალური როლი ან ბეჯი მაქვს?', 'ქალი ვარ?',
  'ხმაში ბევრს ვლაპარაკობ?', 'ხუმარა ვარ?', 'კლანში ვარ?', 'ხშირად ვდებ პოსტებს?', 'ღამით ვაქტიურობ?',
];

const panel: CSSProperties = { background: PANEL, border: `1px solid ${LINE}`, borderRadius: 18, padding: 12 };
const btn = (bg: string, ink = '#04150f', extra: CSSProperties = {}): CSSProperties => ({ minHeight: 46, borderRadius: 14, background: bg, color: ink, fontSize: 14, padding: '8px 14px', border: '1px solid rgba(255,255,255,.14)', ...extra });
const PRIMARY = `linear-gradient(135deg,${ACCENT},#10b981)`;
const clock = (ms: number) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const nameIn = (room: IdentityState, id: string) => room.players.find(p => p.userId === id)?.nickname ?? 'მოთამაშე';
const Who = ({ room, id }: { room: IdentityState; id: string }) => <TableName userId={id} name={nameIn(room, id)} />;

function Tally({ room, answers }: { room: IdentityState; answers: Array<{ userId: string; a: AnswerKind }> }) {
  if (!answers.length) return <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: '6px 0 0' }}>პასუხი ჯერ არ არის</p>;
  const counts = ANSWERS.map(x => ({ ...x, n: answers.filter(y => y.a === x.a).length })).filter(x => x.n).sort((a, b) => b.n - a.n);
  const tie = counts.length > 1 && counts[0]!.n === counts[1]!.n;
  return (
    <div style={{ marginTop: 8 }}>
      <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: tie ? INK : counts[0]!.color }} data-testid="identity-majority">
        {tie ? 'აზრი გაიყო' : `უმრავლესობა: ${counts[0]!.label}`} <span style={{ fontSize: 12, color: MUTE }}>{counts.map(c => `${c.label} ${c.n}`).join(' · ')}</span>
      </p>
      <div className="flex flex-wrap" style={{ gap: 4, marginTop: 6 }}>
        {answers.map(a => <span key={a.userId} className="font-mono" style={{ fontSize: 12, padding: '3px 8px', borderRadius: 999, border: `1px solid ${answerOf(a.a).color}55`, color: INK }}><Who room={room} id={a.userId} />: <b style={{ color: answerOf(a.a).color }}>{answerOf(a.a).label}</b></span>)}
      </div>
    </div>
  );
}

function History({ room, entries }: { room: IdentityState; entries: IdEntry[] }) {
  if (!entries.length) return null;
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="identity-history">
      <p className="font-mono uppercase" style={{ fontSize: 12, letterSpacing: '.14em', color: MUTE, margin: '4px 0 0' }}>ისტორია</p>
      {[...entries].reverse().map((e, i) => (
        <div key={`${e.n}-${e.kind}-${i}`} style={{ ...panel, padding: '8px 10px', borderRadius: 14 }}>
          <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>#{e.n} · <Who room={room} id={e.by} /></p>
          {e.kind === 'question'
            ? <><p className="font-display font-bold" style={{ fontSize: 13.5, margin: '2px 0 0', overflowWrap: 'anywhere' }}>{e.q}</p><Tally room={room} answers={e.answers} /></>
            : <p className="font-display font-bold" style={{ fontSize: 13.5, margin: '2px 0 0', color: e.correct ? ACCENT : RED }}>{e.correct ? `✅ იდენტობა ნაპოვნია: ${e.name}` : e.name ? `✖ «${e.name}» — არასწორი` : '✖ არასწორი'}</p>}
        </div>
      ))}
    </div>
  );
}

/** Everybody and, where the viewer may know it, who they are. */
function Cast({ room, meId, onPick }: { room: IdentityState; meId: string; onPick: (p: IdPlayerView) => void }) {
  const team = room.settings.mode === 'team';
  return (
    <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))', gap: 6 }} data-testid="identity-cast">
      {room.players.filter(p => p.playing).map(p => {
        const asking = room.askerId === p.userId;
        return (
          <button key={p.userId} onClick={() => onPick(p)} className="flex items-center text-left min-w-0" data-testid={p.userId === meId ? 'identity-mine' : 'identity-other'}
            style={{ gap: 8, padding: '7px 8px', borderRadius: 14, background: asking ? 'rgba(52,211,153,.14)' : PANEL, border: `1px solid ${asking ? ACCENT : team ? TEAMS[p.team]!.border : LINE}`, opacity: p.left ? 0.4 : p.connected ? 1 : 0.6 }}>
            <NameFace name={p.identity} size={32} />
            <span className="min-w-0 flex-1">
              <span className="font-mono block truncate" style={{ fontSize: 12, color: team ? TEAMS[p.team]!.color : MUTE }}><TableName userId={p.userId} name={p.nickname} />{p.userId === meId ? ' (შენ)' : ''}</span>
              <span className="font-display font-black block truncate" style={{ fontSize: 14, color: p.identity ? '#fff' : ACCENT }}>{p.identity ?? '???'}</span>
              <span className="font-mono block" style={{ fontSize: 12, color: MUTE }}>{p.solved ? `✅ ${p.points} ქ.` : p.attempts ? `${p.attempts} ცდა` : p.left ? 'გავიდა' : ' '}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function GuessSheet({ onClose, onPicked }: { onClose: () => void; onPicked: (name: string) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<string[]>([]);
  const [sure, setSure] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    const t = window.setTimeout(() => { void useIdentityStore.getState().search(q).then(r => { if (live) setHits(r); }); }, 250);
    return () => { live = false; window.clearTimeout(t); };
  }, [q]);
  return (
    <div className="fixed inset-0 z-[760] flex flex-col justify-start" style={{ background: 'rgba(2,4,12,.86)', padding: 'calc(env(safe-area-inset-top, 0px) + 12px) 12px 12px' }} onClick={onClose}>
      <div className="mx-auto w-full flex flex-col min-h-0" style={{ ...panel, background: '#0a1024', maxWidth: 440, maxHeight: '78%', gap: 8 }} onClick={e => e.stopPropagation()} role="dialog" aria-label="გამოცნობა">
        <div className="flex items-center" style={{ gap: 8 }}>
          <p className="font-display font-black flex-1" style={{ fontSize: 17, margin: 0 }}>ვინ ხარ?</p>
          <button onClick={onClose} aria-label="დახურვა" className="font-display" style={btn('transparent', INK, { minWidth: 46 })}>✕</button>
        </div>
        <input autoFocus value={q} onChange={e => { setQ(e.target.value.slice(0, 40)); setSure(null); }} placeholder="მოძებნე სახელი…" data-testid="identity-search"
          className="w-full font-mono select-text" style={{ minHeight: 46, borderRadius: 14, padding: '0 12px', fontSize: 16, background: '#05070f', color: INK, border: `1px solid ${LINE}` }} />
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col" style={{ gap: 4 }}>
          {hits.map(n => sure === n ? (
            <button key={n} onClick={() => onPicked(n)} data-testid="identity-confirm" className="font-display font-black flex-shrink-0" style={btn(PRIMARY)}>დაადასტურე: მე ვარ «{n}»</button>
          ) : (
            <button key={n} onClick={() => setSure(n)} data-testid="identity-hit" className="flex items-center text-left flex-shrink-0" style={{ ...btn('rgba(255,255,255,.05)', INK), gap: 10 }}>
              <NameFace name={n} size={28} /><span className="font-display font-bold truncate">{n}</span>
            </button>
          ))}
          {!hits.length && <p className="font-mono text-center" style={{ fontSize: 12, color: MUTE }}>ვერაფერი მოიძებნა</p>}
        </div>
      </div>
    </div>
  );
}

function Play({ room, stateAt, meId, onPick }: { room: IdentityState; stateAt: number; meId: string; onPick: (p: IdPlayerView) => void }) {
  const { act, answer } = useIdentityStore.getState();
  const [own, setOwn] = useState('');
  const [guessing, setGuessing] = useState(false);
  const [all, setAll] = useState(false);
  const turnLeft = useLeft(room.left, stateAt);
  const gameLeft = useLeft(room.gameLeft, stateAt);
  const me = room.players.find(p => p.userId === meId);
  const playing = room.me.playing && !!me;
  const mine = playing && room.askerId === meId;
  const total = { intro: 6000, ask: room.settings.turnSecs * 1000, answer: 30000, decide: 20000 }[room.phase as 'ask'] ?? 6000;
  useEffect(() => { setGuessing(false); setOwn(''); }, [room.turn]);
  const ask = async (q: string) => { if (await act('ask', { turn: room.turn, text: q })) setOwn(''); };
  const guess = (name: string) => { setGuessing(false); void act('guess', { turn: room.turn, name }); };
  const guessBtn = <button onClick={() => setGuessing(true)} data-testid="identity-guess" className="font-display font-black flex-1" style={btn(`linear-gradient(135deg,${BLUE},#1e3a8a)`, '#fff')}>🎯 გამოცნობა</button>;
  const passBtn = (label: string) => <button onClick={() => { void act('pass', { turn: room.turn }); }} data-testid="identity-pass" className="font-display font-bold" style={btn('rgba(255,255,255,.06)', INK)}>{label}</button>;
  // the last thing anybody found or missed, said over the next turn
  const last = [...room.history].reverse().find(e => e.kind === 'guess');
  const flash = last && last.n >= room.turn - 1 ? last : null;
  const questions = all ? SUGGESTED : SUGGESTED.slice(0, 6);
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 560, padding: '4px 12px 90px', gap: 10 }} data-testid="identity-play">
      <div className="flex items-center justify-between font-mono" style={{ fontSize: 12, color: MUTE }}>
        <span>⏱ თამაში <b style={{ color: gameLeft < 60000 ? RED : INK, fontSize: 14 }} data-testid="identity-gameclock">{clock(gameLeft)}</b></span>
        <span>სვლა {room.turn || 1}</span>
        <span>⏳ {Math.ceil(turnLeft / 1000)} წმ</span>
      </div>
      <TimeBar left={turnLeft} total={total} hot={turnLeft < 10000} />

      {playing && (
        <div className="flex items-center" style={{ ...panel, gap: 10, border: `1px solid ${ACCENT}66` }}>
          <NameFace name={me!.identity} size={46} />
          <div className="min-w-0 flex-1">
            <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: 0 }}>შენი ვინაობა</p>
            <p className="font-display font-black truncate" style={{ fontSize: 20, margin: 0, color: me!.identity ? '#fff' : ACCENT }} data-testid="identity-secret">{me!.identity ?? '???'}</p>
            {room.me.hint && !me!.solved && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: '#ffcf5c' }} data-testid="identity-hint-text">💡 {room.me.hint}</p>}
            {me!.solved && <p className="font-mono" style={{ fontSize: 12, margin: 0, color: ACCENT }}>✅ იდენტობა ნაპოვნია · {me!.attempts} ცდა · {clock(me!.solvedMs ?? 0)} · +{me!.points}</p>}
          </div>
          {!me!.solved && !room.me.hint && <button onClick={() => { void act('hint'); }} data-testid="identity-hint" className="font-mono flex-shrink-0" style={btn('rgba(255,207,92,.12)', '#ffcf5c', { fontSize: 12, padding: '4px 10px' })}>💡 მინიშნება<br /><span style={{ fontSize: 12, opacity: .7 }}>−20 ქ.</span></button>}
        </div>
      )}

      {flash && <p key={`${flash.n}`} role="status" className="font-display font-black text-center" data-testid="identity-flash" style={{ ...panel, margin: 0, fontSize: 14, color: flash.correct ? ACCENT : RED }}><Who room={room} id={flash.by} />: {flash.correct ? 'იდენტობა ნაპოვნია 🎉' : 'არასწორი'}</p>}

      {room.phase === 'intro' ? (
        <div style={{ ...panel, textAlign: 'center' }} data-testid="identity-intro"><p className="font-display font-bold" style={{ fontSize: 14, lineHeight: 1.6, margin: 0 }}>{SECRET_LINE}</p></div>
      ) : room.askerId && (
        <div style={panel} data-testid="identity-turn">
          <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: mine ? ACCENT : INK }}>{mine ? 'შენი სვლაა' : <>სვლა: <Who room={room} id={room.askerId} /></>}</p>
          {room.question && <p className="font-display font-bold" style={{ fontSize: 17, margin: '8px 0 0', overflowWrap: 'anywhere' }} data-testid="identity-question">„{room.question.q}“</p>}
          {room.question && <Tally room={room} answers={room.question.answers} />}
          {room.me.canAnswer && room.question && (room.phase === 'answer' || room.phase === 'decide') && (
            <div className="grid grid-cols-2" style={{ gap: 6, marginTop: 10 }}>
              {ANSWERS.map(x => <button key={x.a} onClick={() => answer(x.a)} data-testid={`identity-a-${x.a}`} aria-pressed={room.me.answer === x.a} className="font-display font-black active:scale-95"
                style={btn(room.me.answer === x.a ? x.color : 'rgba(255,255,255,.05)', room.me.answer === x.a ? '#04150f' : x.color, { border: `1px solid ${x.color}88` })}>{x.label}</button>)}
            </div>
          )}
          {!mine && room.phase === 'ask' && <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: '6px 0 0' }}>ფიქრობს კითხვაზე…</p>}
          {mine && room.phase === 'ask' && (
            <div className="flex flex-col" style={{ gap: 8, marginTop: 10 }}>
              <div className="flex flex-wrap" style={{ gap: 6 }} data-testid="identity-suggested">
                {questions.map(q => <button key={q} onClick={() => { void ask(q); }} className="font-mono text-left active:scale-95" style={btn('rgba(59,108,255,.16)', INK, { fontSize: 12.5, minHeight: 44, padding: '6px 10px' })}>{q}</button>)}
                <button onClick={() => setAll(v => !v)} className="font-mono" style={btn('transparent', ACCENT, { fontSize: 12.5, minHeight: 44 })}>{all ? 'ნაკლები' : 'მეტი კითხვა…'}</button>
              </div>
              <form className="flex" style={{ gap: 6 }} onSubmit={e => { e.preventDefault(); void ask(own); }}>
                <input value={own} onChange={e => setOwn(e.target.value.slice(0, 140))} placeholder="ან დაწერე შენი კითხვა…" data-testid="identity-own" className="flex-1 min-w-0 font-mono select-text"
                  style={{ minHeight: 46, borderRadius: 14, padding: '0 12px', fontSize: 16, background: '#05070f', color: INK, border: `1px solid ${LINE}` }} />
                <button type="submit" disabled={own.trim().length < 3} data-testid="identity-send" className="font-display font-black disabled:opacity-40" style={btn(PRIMARY)}>კითხვა</button>
              </form>
              <div className="flex" style={{ gap: 6 }}>{guessBtn}{passBtn('გამოტოვება')}</div>
            </div>
          )}
          {mine && room.phase === 'answer' && <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: '8px 0 0' }}>ელოდები პასუხებს…</p>}
          {mine && room.phase === 'decide' && <div className="flex" style={{ gap: 6, marginTop: 10 }}>{guessBtn}{passBtn('შემდეგი სვლა →')}</div>}
        </div>
      )}

      <Cast room={room} meId={meId} onPick={onPick} />
      <History room={room} entries={room.history} />
      {room.hostId === meId && (
        <button onClick={() => { if (window.confirm('დავასრულოთ და ვნახოთ შედეგები?')) void act('end'); }} data-testid="identity-end" className="font-mono" style={btn('transparent', MUTE, { fontSize: 12.5 })}>🏁 დასრულება და შედეგები</button>
      )}
      {guessing && <GuessSheet onClose={() => setGuessing(false)} onPicked={guess} />}
    </div>
  );
}

function Lobby({ room, meId, onPick }: { room: IdentityState; meId: string; onPick: (p: IdPlayerView) => void }) {
  const { act, setSettings, clearError } = useIdentityStore.getState();
  const error = useIdentityStore(s => s.error);
  const [copied, setCopied] = useState(false);
  const isHost = room.hostId === meId;
  const s = room.settings;
  const me = room.players.find(p => p.userId === meId);
  const link = `${window.location.origin}/?identity=${room.code}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'ვინ ვარ მე?', url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    } catch { /* closed the sheet */ }
  };
  const choice = <K extends 'mode' | 'minutes' | 'turnSecs'>(key: K, title: string, opts: Array<[IdentityState['settings'][K], string]>) => (
    <div>
      <p className="font-mono" style={{ fontSize: 12, color: MUTE, margin: '0 0 4px' }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(([v, label]) => <button key={String(v)} disabled={!isHost} aria-pressed={s[key] === v} data-testid={`identity-set-${key}-${v}`} onClick={() => setSettings({ [key]: v })} className="font-display font-bold"
          style={btn(s[key] === v ? PRIMARY : 'rgba(255,255,255,.06)', s[key] === v ? '#04150f' : INK, { fontSize: 13, opacity: !isHost && s[key] !== v ? .45 : 1 })}>{label}</button>)}
      </div>
    </div>
  );
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <VgWaiting prefix="identity" accent={ACCENT} accent2="#1e40af" room={room} players={room.players} minPlayers={s.mode === 'duel' ? 2 : s.mode === 'team' ? 4 : 3} onPick={onPick}
        layout={s.mode === 'team' ? 'teams' : 'seats'} teams={TEAMS} minPerTeam={s.mode === 'team' ? 2 : 0} onSwitchTeam={() => { void act('team'); }}
        onStart={() => { void act('start'); }} error={error} clearError={clearError} startLabel="🪪 თამაშის დაწყება"
        chips={[{ label: s.mode === 'duel' ? 'დუელი' : s.mode === 'team' ? 'გუნდური ბრძოლა' : 'წვეულება' }, { label: `${s.minutes} წუთი` }, { label: `სვლა ${s.turnSecs} წმ` }]}
        intro={<div style={{ ...panel, textAlign: 'center' }}><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>{SECRET_LINE}</p></div>}
        rowExtra={p => p.userId !== room.hostId ? <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: p.ready ? ACCENT : MUTE, paddingRight: 8 }}>{p.ready ? '✓ მზადაა' : '…'}</span> : null}
        settings={<>
          {!room.amSpectator && !isHost && me && (
            <button onClick={() => { void act('ready', { ready: !me.ready }); }} data-testid="identity-ready" aria-pressed={me.ready} className="w-full font-display font-black"
              style={btn(me.ready ? PRIMARY : 'rgba(52,211,153,.12)', me.ready ? '#04150f' : ACCENT, { minHeight: 52, fontSize: 16, border: `1px solid ${ACCENT}` })}>{me.ready ? '✓ მზად ვარ' : 'მზად ვარ'}</button>
          )}
          <button onClick={() => { void share(); }} data-testid="identity-link" className="w-full font-mono" style={btn('rgba(59,108,255,.14)', INK)}>{copied ? 'ბმული დაკოპირდა' : '🔗 მოსაწვევი ბმული'}</button>
          <div className="flex flex-col" style={{ ...panel, gap: 10 }} data-testid="identity-settings">
            {choice('mode', 'რეჟიმი', [['duel', 'დუელი · 2'], ['party', 'წვეულება · 3–12'], ['team', 'გუნდური ბრძოლა']])}
            {choice('minutes', 'თამაშის დრო', [[5, '5 წთ'], [10, '10 წთ'], [15, '15 წთ'], [20, '20 წთ']])}
            {choice('turnSecs', 'სვლის ლიმიტი', [[30, '30 წმ'], [45, '45 წმ'], [60, '60 წმ'], [90, '90 წმ']])}
          </div>
          {room.startBlock && <p className="font-mono text-center" style={{ fontSize: 12, color: '#ffcf5c', margin: 0 }} data-testid="identity-start-block">{room.startBlock}</p>}
        </>} />
    </div>
  );
}

function Results({ room, meId, isHost, onExit }: { room: IdentityState; meId: string; isHost: boolean; onExit: () => void }) {
  const fin = room.final;
  if (!fin) return null;
  const by = (id: string) => room.players.find(p => p.userId === id);
  const team = fin.teamPoints;
  const headline: ReactNode = team
    ? fin.winnerTeam === null ? 'ფრე!' : `იმარჯვებს გუნდი «${TEAMS[fin.winnerTeam]!.name}»`
    : !fin.winners.length ? 'ფრე!' : fin.winners.includes(meId) ? 'შენ მოიგე! 🎉' : `იმარჯვებს ${fin.winners.map(id => nameIn(room, id)).join(' და ')}`;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="identity-results">
      <div style={{ ...panel, textAlign: 'center', border: `1px solid ${ACCENT}88` }}>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT }} data-testid="identity-winner">{headline}</p>
        {team && <p className="font-display font-black" style={{ fontSize: 16, margin: '4px 0 0' }}><span style={{ color: TEAMS[0]!.color }}>{team[0]}</span> : <span style={{ color: TEAMS[1]!.color }}>{team[1]}</span></p>}
        {fin.fastest && <p className="font-mono" style={{ fontSize: 12, margin: '6px 0 0', color: MUTE }}>⚡ ყველაზე სწრაფი: {nameIn(room, fin.fastest.id)} · {clock(fin.fastest.ms)}</p>}
      </div>
      <div className="flex flex-col" style={{ gap: 6 }} data-testid="identity-reveal">
        {fin.places.map(f => { const p = by(f.id); return p ? (
          <div key={f.id} className="flex items-center" style={{ ...panel, gap: 10, padding: '8px 10px' }}>
            <NameFace name={p.identity} size={34} />
            <div className="min-w-0 flex-1">
              <p className="font-display font-black truncate" style={{ fontSize: 14.5, margin: 0 }}>{p.identity}</p>
              <p className="font-mono truncate" style={{ fontSize: 12, margin: 0, color: MUTE }}><TableName userId={p.userId} name={p.nickname} /> · {p.attempts} ცდა · {p.solved ? clock(p.solvedMs ?? 0) : 'ვერ გამოიცნო'}</p>
            </div>
            <span className="font-display font-black" style={{ fontSize: 17, color: ACCENT }}>{p.points}</span>
          </div>
        ) : null; })}
      </div>
      <GameResults title="რეიტინგი" accent={ACCENT} mine={meId} isHost={isHost} spectator={room.amSpectator} shareTitle="ვინ ვარ მე? · voidmafia.one" returnSecs={90} rematchLabel="თავიდან თამაში"
        onRematch={() => { void useIdentityStore.getState().act('rematch'); }} onLobby={() => { void toLobbyTable('identity', room.id); }} onExit={onExit}
        rows={fin.places.map(f => { const p = by(f.id); return { userId: f.id, name: p?.nickname ?? '?', avatar: p?.avatar, avatarUrl: p?.avatarUrl, frame: p?.frame, place: f.place, score: p?.points ?? 0, extra: p?.identity ?? '' }; })}
        more={<History room={room} entries={room.history} />} />
    </div>
  );
}

export function RoomScreen({ onLeft, hidden, nickname }: { onLeft: () => void; hidden: boolean; nickname: string }) {
  const room = useIdentityStore(s => s.room);
  const stateAt = useIdentityStore(s => s.stateAt);
  const nudgedBy = useIdentityStore(s => s.nudgedBy);
  const error = useIdentityStore(s => s.error);
  const { leaveRoom, clearError, nudge, kick, transferHost } = useIdentityStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `identity_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  const myTurn = !!room && room.askerId === meId;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status === 'lobby') return; const t = setTimeout(clearError, 3000); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const playing = room.status === 'play';
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: IdPlayerView) => setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : myTurn ? '● შენი სვლაა' : `● სვლა ${room.turn}`);
    return (
      <RoomPill icon="🪪" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const title = room.status === 'lobby' ? 'ოთახი' : room.status === 'results' ? 'შედეგი' : 'ვინ ვარ მე?';
  return (
    <>
      <Shell title={title} sub={amSpectator ? 'უყურებ და უსმენ' : room.status === 'lobby' ? nickname : 'IDENTITY'} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        <VgSeatBar store={useIdentityStore} accent={ACCENT} room={room} />
        {error && room.status !== 'lobby' && <p className="font-mono text-center" role="alert" onClick={clearError} data-testid="identity-error" style={{ fontSize: 12.5, color: RED, margin: '0 12px 4px' }}>{error}</p>}
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ overflowX: 'hidden' }}>
          {room.status === 'lobby' && <Lobby room={room} meId={meId} onPick={pickPlayer} />}
          {playing && <Play room={room} stateAt={stateAt} meId={meId} onPick={pickPlayer} />}
          {room.status === 'results' && <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '4px 16px 90px' }}><Results room={room} meId={meId} isHost={isHost && !amSpectator} onExit={() => setExit(true)} /></div>}
        </div>
      </Shell>
      <RoomGuide game="identity" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      {/* a watcher sees every name, so while the game is on they neither write nor react */}
      <TableDock prefix="identity" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT}
        readOnly={playing && amSpectator} noReact={playing && amSpectator} myTurn={playing && myTurn} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );
}
