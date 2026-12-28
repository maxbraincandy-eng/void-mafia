import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useDecodeStore, myId } from '@/store/decodeStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, TableToasts, useTableToasts, TableName, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { VgSeatBar, VgWaiting } from '@/components/voicegames/vgEntry';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { VgShell as Shell } from '@/components/voicegames/vgUi';
import { CATEGORIES, categoryLabel, picUrl, type DecodeState, type DecodeRound, type DecodePlayerView, type DecodeSettings, type DecodeTry } from '@/types/decode';
import { ACCENT, TEAL, RED, INK, MUTE, LINE, PANEL, RULE_LINE, TEAMS, TimeBar, useLeft } from './decodeUi';

const TONE = toneOf(ACCENT);
const panel: CSSProperties = { background: PANEL, border: `1px solid ${LINE}`, borderRadius: 18, padding: 12 };
const btn = (bg: string, ink = '#2a1500', extra: CSSProperties = {}): CSSProperties => ({ minHeight: 46, borderRadius: 14, background: bg, color: ink, fontSize: 14, padding: '8px 14px', border: '1px solid rgba(255,255,255,.14)', ...extra });
const PRIMARY = `linear-gradient(135deg,${ACCENT},#ff8a3d)`;
const SOFT = 'rgba(255,255,255,.07)';
const small: CSSProperties = { fontSize: 12, color: MUTE, margin: 0 };
const nameIn = (room: DecodeState, id: string) => room.players.find(p => p.userId === id)?.nickname ?? 'მოთამაშე';
const Who = ({ room, id }: { room: DecodeState; id: string }) => <TableName userId={id} name={nameIn(room, id)} />;

/** Four cards: the open ones show their picture, the rest what an answer would be worth then. */
function Pictures({ round, over }: { round: DecodeRound; over: boolean }) {
  const [zoom, setZoom] = useState<string | null>(null);
  return (
    <>
      <div className="grid grid-cols-2" style={{ gap: 8 }} data-testid="decode-pictures">
        {[0, 1, 2, 3].map(i => {
          const token = round.pictures[i];
          const open = i < round.shown || over;
          return (
            <button key={i} onClick={() => token && setZoom(token)} disabled={!token} data-testid={open && token ? 'decode-picture' : token ? 'decode-picture-preview' : 'decode-picture-locked'}
              className="relative overflow-hidden" style={{ aspectRatio: '1 / 1', borderRadius: 16, border: `1px solid ${open && i === round.shown - 1 && !over ? ACCENT : LINE}`, background: '#1a0f26' }}>
              {token && <img src={picUrl(token)} alt={`სურათი ${i + 1}`} draggable={false} className="w-full h-full" style={{ objectFit: 'cover', opacity: open ? 1 : 0.32 }} />}
              {!token && <span className="font-display font-black absolute inset-0 flex items-center justify-center" style={{ fontSize: 30, color: 'rgba(201,168,238,.55)' }}>{[100, 75, 50, 25][i]}</span>}
              <span className="font-mono absolute" style={{ left: 6, top: 6, fontSize: 12, padding: '1px 7px', borderRadius: 99, background: 'rgba(12,7,19,.75)', color: INK }}>{token && !open ? `${i + 1} · დამალულია` : i + 1}</span>
            </button>
          );
        })}
      </div>
      {zoom && (
        <button className="fixed inset-0 z-[765] flex items-center justify-center w-full" aria-label="დახურვა" onClick={() => setZoom(null)} style={{ background: 'rgba(5,2,10,.92)', padding: 16 }}>
          <img src={picUrl(zoom)} alt="" style={{ width: '100%', maxWidth: 520, maxHeight: '80vh', objectFit: 'contain', borderRadius: 18 }} />
        </button>
      )}
    </>
  );
}

function TryRow({ room, t, children }: { room: DecodeState; t: DecodeTry; children?: ReactNode }) {
  return (
    <div className="flex items-center" style={{ gap: 8, padding: '6px 8px', borderRadius: 12, background: SOFT }} data-testid="decode-try" data-verdict={t.verdict}>
      <span className="min-w-0 flex-1">
        <span className="font-mono block truncate" style={small}><Who room={room} id={t.userId} /> · {t.shown} სურათზე</span>
        <span className="font-display font-bold block" style={{ fontSize: 15, overflowWrap: 'anywhere', color: t.verdict === 'yes' ? TEAL : t.verdict === 'no' ? MUTE : INK }}>{t.verdict === 'yes' ? '✅ ' : t.verdict === 'no' ? '✖ ' : '⏳ '}{t.text}</span>
      </span>
      {children}
    </div>
  );
}

function Scores({ room, meId, onPick }: { room: DecodeState; meId: string; onPick: (p: DecodePlayerView) => void }) {
  const team = room.settings.mode === 'team';
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="decode-scores">
      {team && room.teamPoints && (
        <p className="font-display font-black text-center" style={{ fontSize: 15, margin: 0 }}>
          <span style={{ color: TEAMS[0]!.color }}>{TEAMS[0]!.name} {room.teamPoints[0]}</span> : <span style={{ color: TEAMS[1]!.color }}>{room.teamPoints[1]} {TEAMS[1]!.name}</span>
        </p>
      )}
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: 6 }}>
        {[...room.players].sort((a, b) => b.points - a.points).map(p => (
          <button key={p.userId} onClick={() => onPick(p)} className="flex items-center justify-between text-left min-w-0"
            style={{ gap: 6, minHeight: 46, padding: '6px 10px', borderRadius: 13, background: PANEL, border: `1px solid ${p.presenter ? ACCENT : team ? TEAMS[p.team]!.border : LINE}`, opacity: p.left ? 0.4 : p.connected ? 1 : 0.6 }}>
            <span className="font-mono truncate" style={{ fontSize: 12.5, color: team ? TEAMS[p.team]!.color : INK }}>{p.presenter ? '🎤 ' : ''}<TableName userId={p.userId} name={p.nickname} />{p.userId === meId ? ' (შენ)' : ''}</span>
            <span className="font-display font-black flex-shrink-0" style={{ fontSize: 15, color: ACCENT }} data-testid={`decode-points-${p.userId === meId ? 'me' : 'other'}`}>{p.points}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** The host: a presenter is gone (the app is checking meanwhile), or may be changed from the next puzzle. */
function PresenterChoice({ room }: { room: DecodeState }) {
  const { act } = useDecodeStore.getState();
  const [open, setOpen] = useState(false);
  const urgent = room.standIn && !room.autoOn;
  if (!urgent && !open) {
    return <button onClick={() => setOpen(true)} data-testid="decode-change-presenter" className="font-mono" style={btn('transparent', MUTE, { fontSize: 12.5 })}>🎤 წამყვანის შეცვლა</button>;
  }
  return (
    <div style={{ ...panel, border: `1px solid ${urgent ? RED : LINE}` }} data-testid="decode-presenter-choice">
      <p className="font-display font-black" style={{ fontSize: 14, margin: '0 0 8px' }}>{urgent ? 'წამყვანი აღარ არის — პასუხებს აპი ამოწმებს. ვინ გააგრძელოს?' : room.standIn ? 'ვინ წაიყვანოს?' : 'ვინ წაიყვანოს შემდეგი თავსატეხიდან?'}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {room.players.filter(p => p.connected && !p.left).map(p => (
          <button key={p.userId} onClick={() => { void act('presenter', { userId: p.userId }); setOpen(false); }} data-testid="decode-pick-presenter" aria-pressed={(room.nextPresenterId ?? room.presenterId) === p.userId}
            className="font-display font-bold" style={btn((room.nextPresenterId ?? room.presenterId) === p.userId ? PRIMARY : SOFT, (room.nextPresenterId ?? room.presenterId) === p.userId ? '#2a1500' : INK, { fontSize: 13 })}>{p.nickname}</button>
        ))}
        <button onClick={() => { void act('presenter', { userId: 'auto' }); setOpen(false); }} data-testid="decode-presenter-auto" className="font-display font-bold" style={btn('rgba(79,224,196,.14)', TEAL, { fontSize: 13 })}>გააგრძელე ავტომატურად</button>
      </div>
      {!urgent && <button onClick={() => setOpen(false)} className="font-mono w-full" style={btn('transparent', MUTE, { fontSize: 12, marginTop: 6 })}>დახურვა</button>}
    </div>
  );
}

function PresenterPanel({ room, round }: { room: DecodeState; round: DecodeRound }) {
  const { turn } = useDecodeStore.getState();
  const s = round.secret!;
  const guessing = room.phase === 'guess';
  const queue = [...round.tries].sort((a, b) => Number(a.verdict !== 'pending') - Number(b.verdict !== 'pending') || (a.verdict === 'pending' ? a.n - b.n : b.n - a.n));
  const scorers = room.players.filter(p => !p.presenter && !p.left);
  return (
    <div className="flex flex-col" style={{ ...panel, gap: 8, border: `1px solid ${ACCENT}` }} data-testid="decode-presenter">
      <p className="font-mono" style={small}>🎤 შენ წამყვანი ხარ — ამას სხვები ვერ ხედავენ</p>
      <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: ACCENT, overflowWrap: 'anywhere' }} data-testid="decode-secret-answer">{s.answer}</p>
      {s.variants.length > 0 && <p className="font-mono" style={{ ...small, overflowWrap: 'anywhere' }}>ასევე: {s.variants.join(', ')}</p>}
      <ol className="flex flex-col" style={{ gap: 2, margin: 0, padding: 0, listStyle: 'none' }}>
        {s.notes.map((note, i) => <li key={i} className="font-mono" style={{ fontSize: 12, lineHeight: 1.45, color: i < round.shown ? INK : MUTE }}>{i + 1}. {note}</li>)}
      </ol>
      {s.explanation && <p className="font-mono" style={{ ...small, lineHeight: 1.45 }}>{s.explanation}</p>}
      {guessing && round.shown < 4 && (
        <button onClick={() => { void turn('open', { shown: round.shown }); }} data-testid="decode-open" className="font-display font-black" style={btn(PRIMARY, '#2a1500', { minHeight: 52, fontSize: 15 })}>გახსენი მე-{round.shown + 1} სურათი →</button>
      )}
      {round.winner && (
        <button onClick={() => { void turn('undo'); }} data-testid="decode-undo" className="font-display font-black" style={btn('rgba(255,107,129,.16)', RED)}>↩ გააუქმე: {nameIn(room, round.winner.userId)} +{round.winner.points}</button>
      )}
      {queue.length > 0 && (
        <div className="flex flex-col" style={{ gap: 4, maxHeight: 250, overflowY: 'auto' }} data-testid="decode-queue">
          {queue.map(t => (
            <TryRow key={t.n} room={room} t={t}>
              {t.verdict !== 'yes' && !round.winner && <button onClick={() => { void turn('judge', { n: t.n, ok: true }); }} aria-label="სწორია" data-testid="decode-yes" className="font-display font-black flex-shrink-0" style={btn(TEAL, '#04201a', { minWidth: 46, padding: 0 })}>✓</button>}
              {t.verdict === 'pending' && <button onClick={() => { void turn('judge', { n: t.n, ok: false }); }} aria-label="არასწორია" data-testid="decode-no" className="font-display font-black flex-shrink-0" style={btn(SOFT, RED, { minWidth: 46, padding: 0 })}>✗</button>}
            </TryRow>
          ))}
        </div>
      )}
      {!round.winner && (
        <div>
          <p className="font-mono" style={{ ...small, marginBottom: 4 }}>ხმით თქვა — ვის მივცეთ {room.phase === 'guess' ? `${round.points} ქულა` : 'ქულა'}?</p>
          <div className="flex flex-wrap" style={{ gap: 6 }}>
            {scorers.map(p => <button key={p.userId} onClick={() => { void turn('award', { userId: p.userId }); }} data-testid="decode-award" className="font-display font-bold" style={btn(SOFT, INK, { fontSize: 13 })}>{p.nickname}</button>)}
          </div>
        </div>
      )}
      {room.phase !== 'reveal' && <button onClick={() => { void turn('show'); }} data-testid="decode-show" className="font-mono" style={btn('transparent', MUTE, { fontSize: 13 })}>{round.winner ? 'პასუხის ჩვენება ახლავე' : 'პასუხის ჩვენება (გამოტოვება)'}</button>}
    </div>
  );
}

function AnswerBox({ room, round, stateAt }: { room: DecodeState; round: DecodeRound; stateAt: number }) {
  const { turn } = useDecodeStore.getState();
  const [text, setText] = useState('');
  const wait = useLeft(round.cooldown, stateAt);
  const voiceOnly = !!room.presenterId && !room.settings.typed;
  useEffect(() => { setText(''); }, [room.index]);
  if (voiceOnly) return <p className="font-mono text-center" style={{ ...panel, margin: 0, fontSize: 13 }} data-testid="decode-voice-only">🎙 უპასუხე ხმით — წამყვანი მოგისმენს</p>;
  const send = async () => { if (await turn('answer', { text })) setText(''); };
  return (
    <form className="flex" style={{ gap: 6 }} onSubmit={e => { e.preventDefault(); void send(); }}>
      <input value={text} onChange={e => setText(e.target.value.slice(0, 60))} placeholder={wait > 0 ? `დაელოდე ${Math.ceil(wait / 1000)} წმ…` : 'დაწერე პასუხი…'} data-testid="decode-input" aria-label="პასუხი" autoComplete="off" autoCorrect="off" enterKeyHint="send"
        className="flex-1 min-w-0 font-mono select-text" style={{ minHeight: 48, borderRadius: 14, padding: '0 12px', fontSize: 16, background: '#0c0713', color: INK, border: `1px solid ${LINE}` }} />
      <button type="submit" disabled={!text.trim() || wait > 0} data-testid="decode-send" className="font-display font-black disabled:opacity-40" style={btn(PRIMARY)}>პასუხი</button>
    </form>
  );
}

function AppealCard({ room, round, stateAt }: { room: DecodeState; round: DecodeRound; stateAt: number }) {
  const { turn } = useDecodeStore.getState();
  const a = round.appeal!;
  const left = useLeft(a.left, stateAt);
  return (
    <div style={{ ...panel, border: `1px solid ${TEAL}` }} data-testid="decode-appeal">
      <p className="font-display font-black" style={{ fontSize: 14, margin: 0 }}><Who room={room} id={a.userId} /> ამბობს, რომ სწორი იყო:</p>
      <p className="font-display font-black" style={{ fontSize: 18, margin: '4px 0 8px', color: ACCENT, overflowWrap: 'anywhere' }}>„{a.text}“</p>
      {a.canVote ? (
        <div className="grid grid-cols-2" style={{ gap: 6 }}>
          <button onClick={() => { void turn('vote', { up: true }); }} aria-pressed={a.mine === true} data-testid="decode-vote-yes" className="font-display font-black" style={btn(a.mine === true ? TEAL : SOFT, a.mine === true ? '#04201a' : TEAL)}>👍 სწორია ({a.yes})</button>
          <button onClick={() => { void turn('vote', { up: false }); }} aria-pressed={a.mine === false} data-testid="decode-vote-no" className="font-display font-black" style={btn(a.mine === false ? RED : SOFT, a.mine === false ? '#2a050b' : RED)}>👎 არა ({a.no})</button>
        </div>
      ) : <p className="font-mono" style={small}>კენჭისყრა მიმდინარეობს… 👍 {a.yes} · 👎 {a.no}</p>}
      <p className="font-mono" style={{ ...small, marginTop: 6 }}>⏳ {Math.ceil(left / 1000)} წმ</p>
    </div>
  );
}

function Play({ room, stateAt, meId, onPick }: { room: DecodeState; stateAt: number; meId: string; onPick: (p: DecodePlayerView) => void }) {
  const { act, turn } = useDecodeStore.getState();
  const round = room.round;
  const left = useLeft(round?.timer?.left ?? 0, stateAt);
  const presenting = !!round && room.presenterId === meId;
  const over = room.phase === 'reveal';
  const isHost = room.hostId === meId;
  // a new puzzle, and its answer, are shown from the top
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.parentElement?.scrollTo({ top: 0 }); }, [room.index, over]);
  const end = isHost && <button onClick={() => { if (window.confirm('დავასრულოთ და ვნახოთ შედეგები?')) void act('end'); }} data-testid="decode-end" className="font-mono" style={btn('transparent', MUTE, { fontSize: 12.5 })}>🏁 დასრულება და შედეგები</button>;
  if (!round) {
    return (
      <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 520, padding: '24px 14px 90px', gap: 12 }} data-testid="decode-intro">
        <div style={{ ...panel, textAlign: 'center' }}>
          <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT }}>ემზადეთ…</p>
          <p className="font-mono" style={{ fontSize: 13, lineHeight: 1.6, margin: '8px 0 0' }}>{room.presenterId ? <>წამყვანია <Who room={room} id={room.presenterId} /></> : 'პასუხებს აპი ამოწმებს'} · {room.total} თავსატეხი</p>
        </div>
        {end}
      </div>
    );
  }
  const winner = round.winner;
  const mineTries = round.tries.filter(t => t.userId === meId);
  const appealTry = round.canAppeal ? [...mineTries].reverse().find(t => t.verdict === 'no') : null;
  return (
    <div ref={top} className="mx-auto w-full flex flex-col" style={{ maxWidth: 520, padding: '4px 12px 96px', gap: 10 }} data-testid="decode-play">
      <div className="flex items-center justify-between font-mono" style={{ fontSize: 12, color: MUTE, gap: 8 }}>
        <span>თავსატეხი <b style={{ color: INK }} data-testid="decode-number">{room.index + 1}/{room.total}</b> · {categoryLabel(round.category)}</span>
        {round.timer && <span className="flex-shrink-0">⏳ {Math.ceil(left / 1000)} წმ</span>}
      </div>
      {round.timer ? <TimeBar left={left} total={round.timer.total} hot={!over && round.shown >= 4 && left < 10000} /> : <div style={{ height: 6 }} />}
      <div className="flex items-center" style={{ gap: 10 }}>
        <p className="font-display font-black flex-1" style={{ fontSize: 17, margin: 0, lineHeight: 1.3 }} data-testid="decode-question">{round.question}</p>
        {room.phase === 'guess' && <span className="font-display font-black flex-shrink-0 text-center" style={{ fontSize: 22, color: ACCENT, lineHeight: 1 }} data-testid="decode-worth">{round.points}<span className="font-mono block" style={{ fontSize: 10, color: MUTE }}>ქულა</span></span>}
      </div>

      {winner && (
        <p role="status" className="font-display font-black text-center" data-testid="decode-winner-banner" style={{ ...panel, margin: 0, fontSize: 16, color: TEAL, border: `1px solid ${TEAL}` }}>
          🎉 <Who room={room} id={winner.userId} /> +{winner.points}{winner.voice ? ' · ხმით' : ''}{room.settings.mode === 'team' ? ` · ${TEAMS[winner.team]!.name}` : ''}
        </p>
      )}
      {over && !winner && <p className="font-display font-black text-center" style={{ ...panel, margin: 0, fontSize: 15, color: MUTE }} data-testid="decode-nobody">ვერავინ გაშიფრა</p>}

      {over && round.secret && (
        <div className="flex flex-col" style={{ ...panel, gap: 6 }} data-testid="decode-reveal">
          <p className="font-mono" style={small}>პასუხი</p>
          <p className="font-display font-black" style={{ fontSize: 24, margin: 0, color: ACCENT, overflowWrap: 'anywhere' }} data-testid="decode-answer">{round.secret.answer}</p>
          {round.secret.explanation && <p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.5, margin: 0 }}>{round.secret.explanation}</p>}
          <ol className="flex flex-col" style={{ gap: 4, margin: 0, padding: 0, listStyle: 'none' }}>
            {round.secret.notes.map((note, i) => note && <li key={i} className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.45 }}><b style={{ color: ACCENT }}>{i + 1}.</b> {note}</li>)}
          </ol>
        </div>
      )}
      {round.appeal && <AppealCard room={room} round={round} stateAt={stateAt} />}
      {round.lastAppeal && !round.appeal && <p className="font-mono text-center" style={small} data-testid="decode-appeal-result">{round.lastAppeal.upheld ? '✅ ოთახმა დაეთანხმა' : '✖ ოთახი არ დაეთანხმა'}: <Who room={room} id={round.lastAppeal.userId} /></p>}
      {appealTry && <button onClick={() => { void turn('appeal', { n: appealTry.n }); }} data-testid="decode-appeal-btn" className="font-display font-black" style={btn('rgba(79,224,196,.14)', TEAL)}>✋ «{appealTry.text}» — სწორი იყო</button>}
      {over && !round.appeal && (isHost || presenting) && <button onClick={() => { void turn('next'); }} data-testid="decode-next" className="font-display font-black" style={btn(PRIMARY, '#2a1500', { minHeight: 52, fontSize: 15 })}>{room.index + 1 >= room.total ? 'შედეგები →' : 'შემდეგი თავსატეხი →'}</button>}

      {presenting && <PresenterPanel room={room} round={round} />}
      <Pictures round={round} over={over} />

      {round.canAnswer && <AnswerBox room={room} round={round} stateAt={stateAt} />}
      {!presenting && room.phase === 'guess' && !round.canAnswer && room.amSeated && !room.amSpectator && <p className="font-mono text-center" style={small}>ამ თავსატეხზე არ პასუხობ — პასუხი უკვე გინახავს</p>}
      {!presenting && room.phase === 'guess' && round.canAnswer && round.shown >= 4 && <p className="font-mono text-center" style={small}>ბოლო სურათი — იჩქარე!</p>}
      {!presenting && (over ? round.tries : mineTries).length > 0 && (
        <div className="flex flex-col" style={{ gap: 4 }} data-testid="decode-tries">
          {(over ? round.tries : mineTries).slice(-12).reverse().map(t => <TryRow key={t.n} room={room} t={t} />)}
        </div>
      )}
      {!over && !presenting && round.triesCount > 0 && <p className="font-mono text-center" style={small}>ოთახში {round.triesCount} ცდა</p>}

      <Scores room={room} meId={meId} onPick={onPick} />
      {isHost && room.settings.presenter && <PresenterChoice room={room} />}
      {end}
    </div>
  );
}

function Lobby({ room, meId, onPick }: { room: DecodeState; meId: string; onPick: (p: DecodePlayerView) => void }) {
  const { act, setSettings, clearError } = useDecodeStore.getState();
  const error = useDecodeStore(s => s.error);
  const [copied, setCopied] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => { void act('info').then(r => { if (r?.data?.counts) setCounts(r.data.counts); }); }, [act]);
  const isHost = room.hostId === meId;
  const s = room.settings;
  const me = room.players.find(p => p.userId === meId);
  const presents = room.presenterId === meId;
  const link = `${window.location.origin}/?decode=${room.code}`;
  const share = async () => {
    try {
      if (navigator.share) await navigator.share({ title: 'გაშიფრე', url: link });
      else { await navigator.clipboard.writeText(link); setCopied(true); window.setTimeout(() => setCopied(false), 1600); }
    } catch { /* closed the sheet */ }
  };
  const choice = <K extends keyof DecodeSettings>(key: K, title: string, opts: Array<[DecodeSettings[K], string]>) => (
    <div>
      <p className="font-mono" style={{ ...small, marginBottom: 4 }}>{title}</p>
      <div className="flex flex-wrap" style={{ gap: 6 }}>
        {opts.map(([v, label]) => <button key={String(v)} disabled={!isHost} aria-pressed={s[key] === v} data-testid={`decode-set-${key}-${v}`} onClick={() => setSettings({ [key]: v })} className="font-display font-bold"
          style={btn(s[key] === v ? PRIMARY : SOFT, s[key] === v ? '#2a1500' : INK, { fontSize: 13, opacity: !isHost && s[key] !== v ? .45 : 1 })}>{label}</button>)}
      </div>
    </div>
  );
  const group = (title: string, ...children: ReactNode[]) => (
    <div className="flex flex-col" style={{ ...panel, gap: 10 }}>
      <p className="font-display font-black" style={{ fontSize: 14, margin: 0, color: ACCENT }}>{title}</p>
      {children}
    </div>
  );
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const cats: Array<[string, string]> = [['all', `ყველა${total ? ` · ${total}` : ''}`], ...CATEGORIES.filter(c => counts[c.id]).map(c => [c.id, `${c.label} · ${counts[c.id]}`] as [string, string])];
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 90px', gap: 12 }}>
      <VgWaiting prefix="decode" accent={ACCENT} accent2="#b35c00" room={room} players={room.players} minPlayers={2} onPick={onPick}
        layout={s.mode === 'team' ? 'teams' : 'seats'} teams={TEAMS} minPerTeam={s.mode === 'team' ? 1 : 0} onSwitchTeam={() => { void act('team'); }}
        onStart={() => { void act('start'); }} error={error} clearError={clearError} startLabel="🧩 თამაშის დაწყება"
        chips={[{ label: s.presenter ? '🎤 წამყვანით' : 'ავტომატური' }, { label: `${s.count} თავსატეხი` }, { label: s.mode === 'team' ? 'გუნდები' : 'ცალ-ცალკე' }]}
        intro={<div style={{ ...panel, textAlign: 'center' }}><p className="font-mono" style={{ fontSize: 12.5, lineHeight: 1.6, margin: 0 }}>{RULE_LINE}</p></div>}
        rowExtra={p => p.presenter ? <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: ACCENT, paddingRight: 8 }}>🎤 წამყვანი</span>
          : p.userId !== room.hostId ? <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: p.ready ? TEAL : MUTE, paddingRight: 8 }}>{p.ready ? '✓ მზადაა' : '…'}</span> : null}
        settings={<>
          {!room.amSpectator && !isHost && !presents && me && (
            <button onClick={() => { void act('ready', { ready: !me.ready }); }} data-testid="decode-ready" aria-pressed={me.ready} className="w-full font-display font-black"
              style={btn(me.ready ? PRIMARY : 'rgba(255,179,71,.12)', me.ready ? '#2a1500' : ACCENT, { minHeight: 52, fontSize: 16, border: `1px solid ${ACCENT}` })}>{me.ready ? '✓ მზად ვარ' : 'მზად ვარ'}</button>
          )}
          <button onClick={() => { void share(); }} data-testid="decode-link" className="w-full font-mono" style={btn('rgba(150,90,220,.18)', INK)}>{copied ? 'ბმული დაკოპირდა' : '🔗 მოსაწვევი ბმული'}</button>
          <div className="flex flex-col" style={{ gap: 10 }} data-testid="decode-settings">
            {group('წამყვანი',
              <div key="p">{choice('presenter', 'პასუხებს ამოწმებს', [[true, '🎤 წამყვანი'], [false, 'აპი ავტომატურად']])}</div>,
              s.presenter && (
                <div key="who">
                  <p className="font-mono" style={{ ...small, marginBottom: 4 }}>ვინ წაიყვანს</p>
                  <div className="flex flex-wrap" style={{ gap: 6 }}>
                    {room.players.map(p => <button key={p.userId} disabled={!isHost} aria-pressed={p.presenter} data-testid="decode-set-who" onClick={() => setSettings({ presenterId: p.userId })} className="font-display font-bold"
                      style={btn(p.presenter ? PRIMARY : SOFT, p.presenter ? '#2a1500' : INK, { fontSize: 13, opacity: !isHost && !p.presenter ? .45 : 1 })}>{p.nickname}</button>)}
                  </div>
                </div>
              ),
              s.presenter && <div key="typed">{choice('typed', 'როგორ პასუხობენ', [[true, '⌨️ წერით და ხმით'], [false, '🎙 მხოლოდ ხმით']])}</div>,
            )}
            {group('თავსატეხები',
              <div key="n">{choice('count', 'რაოდენობა', [[5, '5'], [10, '10'], [15, '15']])}</div>,
              <div key="c">{choice('category', 'კატეგორია', cats)}</div>,
            )}
            {group('წესები',
              <div key="r">{choice('reveal', 'სურათები იხსნება', [...(s.presenter ? [['manual', 'ხელით'] as [DecodeSettings['reveal'], string]] : []), [10, 'ყოველ 10 წმ'], [15, '15 წმ'], [20, '20 წმ']])}</div>,
              <div key="l">{choice('lastSecs', 'დრო ბოლო სურათის შემდეგ', [[15, '15 წმ'], [30, '30 წმ'], [45, '45 წმ'], [60, '60 წმ']])}</div>,
              <div key="m">{choice('mode', 'ვინ ეჯიბრება', [['solo', 'ცალ-ცალკე'], ['team', 'ორი გუნდი']])}</div>,
            )}
          </div>
          {room.startBlock && <p className="font-mono text-center" style={{ fontSize: 12, color: '#ffcf5c', margin: 0 }} data-testid="decode-start-block">{room.startBlock}</p>}
        </>} />
    </div>
  );
}

function Results({ room, meId, isHost, onExit }: { room: DecodeState; meId: string; isHost: boolean; onExit: () => void }) {
  const fin = room.final;
  if (!fin) return null;
  const by = (id: string) => room.players.find(p => p.userId === id);
  const team = fin.teamPoints;
  const headline: ReactNode = team
    ? fin.winnerTeam === null ? 'ფრე!' : `იმარჯვებს გუნდი «${TEAMS[fin.winnerTeam]!.name}»`
    : !fin.winners.length ? 'ფრე!' : fin.winners.includes(meId) ? 'შენ მოიგე! 🎉' : `იმარჯვებს ${fin.winners.map(id => nameIn(room, id)).join(' და ')}`;
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="decode-results">
      <div style={{ ...panel, textAlign: 'center', border: `1px solid ${ACCENT}` }}>
        <p className="font-display font-black" style={{ fontSize: 20, margin: 0, color: ACCENT }} data-testid="decode-winner">{headline}</p>
        {team && <p className="font-display font-black" style={{ fontSize: 16, margin: '4px 0 0' }}><span style={{ color: TEAMS[0]!.color }}>{team[0]}</span> : <span style={{ color: TEAMS[1]!.color }}>{team[1]}</span></p>}
      </div>
      <GameResults title="რეიტინგი" accent={ACCENT} mine={meId} isHost={isHost} spectator={room.amSpectator} shareTitle="გაშიფრე · voidmafia.one" returnSecs={90} rematchLabel="თავიდან თამაში"
        onRematch={() => { void useDecodeStore.getState().act('rematch'); }} onLobby={() => { void toLobbyTable('decode', room.id); }} onExit={onExit}
        rows={fin.places.map(f => { const p = by(f.id); return { userId: f.id, name: p?.nickname ?? '?', avatar: p?.avatar, avatarUrl: p?.avatarUrl, frame: p?.frame, place: f.place, score: f.points, extra: `${f.solved} გაშიფრა` }; })}
        more={room.recap.length ? (
          <div className="flex flex-col" style={{ gap: 4 }} data-testid="decode-recap">
            {room.recap.map((r, i) => (
              <div key={i} className="flex items-center justify-between" style={{ ...panel, padding: '8px 10px', gap: 8 }}>
                <span className="font-display font-bold min-w-0 truncate" style={{ fontSize: 13.5 }}>{i + 1}. {r.answer}</span>
                <span className="font-mono flex-shrink-0" style={{ fontSize: 12, color: r.winnerId ? TEAL : MUTE }}>{r.winnerId ? `${nameIn(room, r.winnerId)} +${r.points}` : '—'}</span>
              </div>
            ))}
          </div>
        ) : undefined} />
    </div>
  );
}

export function RoomScreen({ onLeft, hidden, nickname }: { onLeft: () => void; hidden: boolean; nickname: string }) {
  const room = useDecodeStore(s => s.room);
  const stateAt = useDecodeStore(s => s.stateAt);
  const nudgedBy = useDecodeStore(s => s.nudgedBy);
  const error = useDecodeStore(s => s.error);
  const { leaveRoom, clearError, nudge, kick, transferHost } = useDecodeStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `decode_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, players: room?.players, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  useEffect(() => { if (!error || status === 'lobby') return; const t = setTimeout(clearError, 3000); return () => clearTimeout(t); }, [error, status, clearError]);
  const leave = async () => { await leaveRoom(); onLeft(); };

  if (!room) return null;
  const isHost = room.hostId === meId;
  const playing = room.status === 'play';
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: DecodePlayerView) => setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : `● თავსატეხი ${room.index + 1}`);
    return (
      <RoomPill icon="🧩" status={text} tone={TONE} label="თამაშთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const title = room.status === 'lobby' ? 'ოთახი' : room.status === 'results' ? 'შედეგი' : 'გაშიფრე';
  return (
    <>
      <Shell title={title} sub={amSpectator ? 'უყურებ და უსმენ' : room.status === 'lobby' ? nickname : room.presenterId === meId ? 'შენ წამყვანი ხარ' : 'გაშიფრე'} onClose={() => setExit(true)} back="door" right={eye}>
        {voiceBar}
        <VgSeatBar store={useDecodeStore} accent={ACCENT} room={room} />
        {error && room.status !== 'lobby' && <p className="font-mono text-center" role="alert" onClick={clearError} data-testid="decode-error" style={{ fontSize: 12.5, color: RED, margin: '0 12px 4px' }}>{error}</p>}
        <div className="flex-1 min-h-0 overflow-y-auto" style={{ overflowX: 'hidden' }}>
          {room.status === 'lobby' && <Lobby room={room} meId={meId} onPick={pickPlayer} />}
          {playing && <Play room={room} stateAt={stateAt} meId={meId} onPick={pickPlayer} />}
          {room.status === 'results' && <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '4px 16px 90px' }}><Results room={room} meId={meId} isHost={isHost && !amSpectator} onExit={() => setExit(true)} /></div>}
        </div>
      </Shell>
      <RoomGuide game="decode" accent={ACCENT} spectator={amSpectator} phase={room.status === 'lobby' ? 'lobby' : room.status === 'results' ? 'over' : 'playing'} />
      <TableDock prefix="decode" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={playing} over={room.status === 'results'} accent={ACCENT} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: !amSpectator }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );
}
