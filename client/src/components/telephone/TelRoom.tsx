import { useEffect, useRef, useState } from 'react';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useTelStore, myId, isWatching, type EmoteEntry } from '@/store/telStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import { DrawPad } from '../gallery/DrawPad';
import { StrokeView } from '../gallery/StrokeView';
import type { TelState, TelPlayerPub, TelChain, Stroke } from '@/types/tel';
import { ACCENT, C, TimeBar, fmtSecs, useLeft, useTick } from './telUi';

/**
 * გატეხილი ტელეფონი — the rooms: waiting in one (the host chooses how long the chains are and the time to draw), the
 * steps (a phrase, a drawing of what somebody else wrote, a sentence about what somebody else drew…), the reveal of every
 * chain with laughs, and the end with every chain to look at again. A watcher sees the same and cannot write or laugh.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '😱', '🎨', '👑', '🤯', '💩'] as const;
const STEPS = [4, 6, 8];
const TIMES = [45, 60, 90];
const IDEAS = [
  'სენსეი ხინკალზე მიქრის', 'მაზანა ტაფით კოსმოსს იპყრობს', 'თოკო ქაშაყებს აცეკვებს', 'ბებია სუპერგმირია', 'კატა, რომელიც ბანკეტს უძღვება',
  'დათვი თბილისის მეტროში', 'ხაჭაპური ნავით ზღვაზე', 'პინგვინი ქორწილში', 'ტრაქტორი ბალეტს ცეკვავს', 'ვეშაპი აბანოში',
];

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(14,18,51,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 34, height: 34, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>)}
      </div>
    </div>
  );
}

function Faces({ room, emotes, meId, onPick }: { room: TelState; emotes: EmoteEntry[]; meId: string; onPick: (p: TelPlayerPub) => void }) {
  useTick(1000);
  const now = Date.now();
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 6, padding: '2px 8px 4px' }} data-testid="tel-faces">
      {room.players.filter(p => !p.left).map(p => {
        const shout = emotes.filter(e => e.u === p.userId && now - e.at < 2800).slice(-1)[0];
        return (
          <button key={p.userId} onClick={() => onPick(p)} className="relative flex flex-col items-center" data-testid={`tel-face-${p.nickname}`} style={{ width: 50, opacity: p.connected ? 1 : 0.45 }}>
            <span className="relative">
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              {room.phase === 'act' && p.done && <span aria-label="მზადაა" className="absolute" style={{ right: -4, bottom: -4, fontSize: 12 }}>✅</span>}
            </span>
            <span className="font-mono truncate" style={{ fontSize: 9.5, maxWidth: 50, color: p.userId === meId ? C.gold : C.mute }}><TableName userId={p.userId} name={p.nickname} /></span>
            {room.phase === 'reveal' && <span className="font-display font-black" style={{ fontSize: 11, color: '#fff', lineHeight: 1 }}>😂 {p.score}</span>}
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -8, fontSize: 22, transform: 'translateX(-50%)', animation: 'telShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </button>
        );
      })}
      <style>{'@keyframes telShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}'}</style>
    </div>
  );
}

// ── The steps ───────────────────────────────────────────────────────────────────

function Count({ room, stateAt }: { room: TelState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const n = Math.max(1, Math.ceil(left / 1000));
  return (
    <div className="flex flex-col items-center justify-center text-center" style={{ padding: 24, gap: 8, minHeight: 360 }} data-testid="tel-count">
      <p style={{ fontSize: 54, margin: 0 }}>📞</p>
      <p className="font-display font-black" style={{ fontSize: 22, margin: 0 }}>გატეხილი ტელეფონი</p>
      <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: 0, maxWidth: 300 }}>ჯერ ყველა წერს ფრაზას. მერე სხვისას ხატავ, სხვის ნახატს სიტყვებით აღწერ… ბოლოს ვნახოთ რა დარჩა.</p>
      <p key={n} className="font-display font-black" style={{ fontSize: 80, lineHeight: 1, margin: '6px 0 0', color: C.gold, animation: 'telPop .9s ease-out' }}>{n}</p>
      <style>{'@keyframes telPop{0%{transform:scale(1.6);opacity:0}30%{opacity:1}100%{transform:scale(1)}}'}</style>
    </div>
  );
}

function Act({ room, stateAt, canPlay }: { room: TelState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { submit } = useTelStore.getState();
  const task = room.task;
  const key = `${room.id}:${room.step}`;
  const strokes = useRef<Stroke[]>([]);
  const [text, setText] = useState('');
  const [done, setDone] = useState(false);
  const [n, setN] = useState(0);
  const auto = useRef(false);
  const textRef = useRef('');
  textRef.current = text;
  const last = useRef(key);
  if (last.current !== key) { last.current = key; strokes.current = []; auto.current = false; }
  useEffect(() => { setText(''); setDone(false); setN(0); strokes.current = []; auto.current = false; }, [key]);
  const me = room.players.find(p => p.userId === room.myUserId);
  const submitted = done || !!me?.done;
  const timeUp = left <= 450;
  const draw = room.kind === 'draw';

  const send = () => { void submit(draw ? { strokes: strokes.current } : { text: textRef.current }); };
  useEffect(() => {
    if (!canPlay || !timeUp || auto.current || submitted) return;
    auto.current = true; setDone(true); send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp, canPlay, submitted]);

  return (
    <div className="flex flex-col" style={{ gap: 8, padding: '0 12px 14px' }} data-testid="tel-act">
      <div className="flex items-center" style={{ gap: 10 }}>
        <span className="font-display font-black" data-testid="tel-clock" style={{ fontSize: 26, minWidth: 44, color: left < 8000 ? C.red : '#fff' }}>{fmtSecs(left)}</span>
        <div className="flex-1"><TimeBar left={left} total={room.total} /></div>
      </div>
      {!canPlay && <Card style={{ textAlign: 'center', padding: 18 }}><p className="font-display font-bold" style={{ margin: 0 }}>👀 ყველა მუშაობს. ჯაჭვებს ბოლოს ნახავ.</p>
        <p className="font-mono" style={{ margin: '6px 0 0', fontSize: 12, color: C.mute }}>{room.players.filter(p => p.done).length} / {room.players.filter(p => !p.left).length} დაასრულა</p></Card>}
      {canPlay && task && (<>
        {/* what was handed on */}
        {room.step === 1 && <p className="font-display font-black text-center" style={{ fontSize: 17, margin: '2px 0', color: C.gold }}>✍️ დაწერე სასაცილო ფრაზა, რომელსაც სხვები დახატავენ</p>}
        {room.step > 1 && !draw && (<>
          <p className="font-display font-bold text-center" style={{ fontSize: 14, margin: 0, color: C.gold }}>👀 ეს ნახატი მოგივიდა. რა არის ეს? დაწერე ერთი წინადადებით:</p>
          <StrokeView strokes={task.strokes} radius={12} label="ნახატი" />
        </>)}
        {draw && (
          <Card tone="gold" style={{ textAlign: 'center', padding: '10px 12px' }}>
            <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>დახატე ეს:</p>
            <p className="font-display font-black" data-testid="tel-phrase" style={{ fontSize: 20, margin: '2px 0 0', lineHeight: 1.25 }}>{task.text}</p>
          </Card>
        )}
        {draw ? <DrawPad strokesRef={strokes} twist="normal" locked={submitted || left <= 0} onChange={setN} /> : (
          <div className="flex flex-col" style={{ gap: 6 }}>
            <textarea value={text} onChange={e => setText(e.target.value.slice(0, 90))} disabled={submitted || left <= 0} rows={3} maxLength={90} data-testid="tel-text"
              placeholder={room.step === 1 ? 'მაგ.: სენსეი ხინკალზე მიქრის' : 'ეს არის…'} className="w-full outline-none"
              style={{ fontSize: 16, color: '#fff', background: 'rgba(255,255,255,0.1)', border: `1.5px solid ${C.line}`, borderRadius: 14, padding: 12, resize: 'none' }} />
            <div className="flex items-center justify-between">
              <span className="font-mono" style={{ fontSize: 11, color: C.mute }}>{text.length}/90</span>
              {room.step === 1 && !submitted && <button onClick={() => setText(IDEAS[Math.floor(Math.random() * IDEAS.length)]!)} data-testid="tel-idea" className="font-display font-bold" style={{ fontSize: 12.5, color: C.gold, padding: '6px 10px', borderRadius: 10, border: '1px solid rgba(255,210,74,.5)' }}>🎲 შემომთავაზე</button>}
            </div>
          </div>
        )}
        <BigButton tone={submitted ? 'ghost' : 'sun'} disabled={submitted || left <= 0 || (!draw && text.trim().length === 0)} onClick={() => { setDone(true); send(); }} sub={submitted ? 'დაელოდე დანარჩენებს…' : undefined}>
          {submitted ? '✅ გაიგზავნა' : draw && n === 0 ? '✅ მზადაა (ცარიელი)' : '✅ მზადაა!'}
        </BigButton>
      </>)}
    </div>
  );
}

// ── The reveal ──────────────────────────────────────────────────────────────────

/** A chain's entries as a story, the way they are shown: a phrase in a bubble, a drawing on paper, with who made it and the laughs. */
function Story({ chain, upto, laughs, mine, meId, onLaugh }: { chain: TelChain; upto: number; laughs: number[]; mine: number[]; meId: string; onLaugh?: (i: number) => void }) {
  return (
    <div className="flex flex-col" style={{ gap: 8 }}>
      {chain.entries.slice(0, upto).map((e, i) => {
        const n = laughs[i] ?? e.laughs;
        const on = mine.includes(i);
        const own = e.userId === meId;
        return (
          <div key={i} data-testid={`tel-entry-${i}`} style={{ animation: 'telIn .35s ease-out' }}>
            {e.kind === 'text'
              ? <p className="font-display font-black" style={{ fontSize: 17, lineHeight: 1.3, margin: 0, padding: '10px 14px', borderRadius: 16, background: 'linear-gradient(135deg, rgba(76,196,255,.28), rgba(192,38,163,.25))', border: '1.5px solid rgba(255,255,255,.3)' }}>💬 {e.text}</p>
              : <StrokeView strokes={e.strokes} radius={12} label={`${e.nickname}-ის ნახატი`} />}
            <div className="flex items-center" style={{ gap: 8, marginTop: 4 }}>
              <span className="font-mono truncate flex-1" style={{ fontSize: 11, color: C.mute }}>{e.kind === 'text' ? (i === 0 ? '✍️ დაიწყო' : '🗣 აღწერა') : '🎨 დახატა'}: <b style={{ color: own ? C.gold : '#fff' }}><TableName userId={e.userId} name={e.nickname} /></b></span>
              <button onClick={() => onLaugh?.(i)} disabled={!onLaugh || own} aria-pressed={on} data-testid={`tel-laugh-${i}`} className="font-display font-black active:scale-90 transition-transform"
                style={{ height: 32, padding: '0 12px', borderRadius: 16, fontSize: 14, background: on ? 'linear-gradient(135deg,#ffd24a,#ff8a5c)' : 'rgba(255,255,255,.12)', color: on ? '#2a1204' : '#fff', border: '1px solid rgba(255,255,255,.3)', opacity: own || !onLaugh ? 0.55 : 1 }}>😂 {n}</button>
            </div>
          </div>
        );
      })}
      <style>{'@keyframes telIn{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}'}</style>
    </div>
  );
}

function Reveal({ room, stateAt, meId, canPlay, isHost }: { room: TelState; stateAt: number; meId: string; canPlay: boolean; isHost: boolean }) {
  const left = useLeft(room.left, stateAt);
  const chains = useTelStore(s => s.chains);
  const { sendLaugh, hostNext } = useTelStore.getState();
  const end = useRef<HTMLDivElement>(null);
  const chain = chains && !chains.final ? chains.chains[room.ri] : chains?.chains[room.ri];
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [room.ei, room.ri]);
  const laughTime = !!chain && room.ei > chain.entries.length;
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '0 12px 14px' }} data-testid="tel-reveal">
      <div className="flex items-center" style={{ gap: 10 }}>
        <span className="font-display font-black" style={{ fontSize: 14, color: C.gold, minWidth: 96 }}>ბმა {room.ri + 1} / {room.chainCount}</span>
        <div className="flex-1"><TimeBar left={left} total={laughTime ? 6000 : 5000} /></div>
      </div>
      {chain && <p className="font-mono text-center" style={{ fontSize: 11.5, margin: 0, color: C.mute }}>{chain.ownerName}-ის ფრაზით დაიწყო</p>}
      {!chain && <p className="font-mono text-center" style={{ color: C.mute, fontSize: 12, padding: 20 }}>ბმები იტვირთება…</p>}
      {chain && <Story chain={chain} upto={Math.min(room.ei, chain.entries.length)} laughs={room.laughs} mine={room.myLaughs} meId={meId} onLaugh={canPlay ? i => { void sendLaugh(i); } : undefined} />}
      {laughTime && <p className="font-display font-black text-center" style={{ fontSize: 15, margin: '4px 0', color: C.gold }}>😂 ვინ გაგაცინა? დააჭირე!</p>}
      {isHost && (
        <div className="flex" style={{ gap: 8 }}>
          <button onClick={() => { void hostNext('entry'); }} data-testid="tel-next" className="flex-1 font-display font-bold" style={{ height: 40, borderRadius: 12, fontSize: 13, background: 'rgba(255,255,255,.12)', border: `1px solid ${C.line}` }}>▶ შემდეგი</button>
          <button onClick={() => { void hostNext('chain'); }} data-testid="tel-skip" className="flex-1 font-display font-bold" style={{ height: 40, borderRadius: 12, fontSize: 13, background: 'rgba(255,255,255,.12)', border: `1px solid ${C.line}` }}>⏭ შემდეგი ბმა</button>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

function Results({ room, meId, onPick }: { room: TelState; meId: string; onPick: (p: TelPlayerPub) => void }) {
  const chains = useTelStore(s => s.chains);
  const ranked = [...room.players].sort((a, b) => b.score - a.score);
  const winners = ranked.filter(p => room.winnerIds.includes(p.userId));
  const me = ranked.find(p => p.userId === meId);
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="tel-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <div style={{ fontSize: 44, animation: 'telSpin 3s ease-in-out infinite' }}>🏆</div>
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.gold }}>{winners.length ? (winners.length > 1 ? 'ყველაზე სასაცილოები!' : 'ყველაზე სასაცილო!') : 'მატჩი დასრულდა'}</p>
        <div className="flex justify-center flex-wrap" style={{ gap: 14, marginTop: 8 }}>
          {winners.map(w => (
            <div key={w.userId} className="flex flex-col items-center" style={{ animation: 'telDance .7s ease-in-out infinite alternate' }}>
              <PlayerAvatar name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={64} />
              <span className="font-display font-black" style={{ fontSize: 15 }}><TableName userId={w.userId} name={w.nickname} /></span>
              <span className="font-display font-black" style={{ fontSize: 20, color: C.gold }}>😂 {w.score}</span>
            </div>
          ))}
        </div>
        {me && <p className="font-display font-bold" style={{ fontSize: 13, margin: '8px 0 0', color: room.winnerIds.includes(meId) ? C.gold : C.mute }}>{room.winnerIds.includes(meId) ? '🎉 შენ ყველაზე მეტი გაცინე!' : `${ranked.indexOf(me) + 1}-ე ადგილი`}</p>}
      </Card>
      {ranked.map((p, i) => (
        <button key={p.userId} onClick={() => onPick(p)} className="text-left">
          <Card tone={p.userId === meId ? 'me' : undefined} style={{ padding: '6px 10px' }}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <span className="font-display font-black" style={{ fontSize: 17, width: 22, textAlign: 'center', color: i === 0 ? C.gold : C.mute }}>{i + 1}</span>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <p className="font-display font-bold truncate flex-1" style={{ fontSize: 14, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.left ? ' · გავიდა' : ''}</p>
              <span className="font-display font-black" style={{ fontSize: 20, color: i === 0 ? C.gold : '#fff' }}>😂 {p.score}</span>
            </div>
          </Card>
        </button>
      ))}
      <Label>ყველა ბმა თავიდან — გაუზიარე მეგობრებს!</Label>
      {chains?.final ? chains.chains.map((c, ci) => (
        <Card key={ci} style={{ padding: 10 }}>
          <div data-testid={`tel-chain-${ci}`}>
            <p className="font-display font-black" style={{ fontSize: 13, margin: '0 0 8px', color: C.gold }}>📞 {c.ownerName}-ის ბმა</p>
            <Story chain={c} upto={c.entries.length} laughs={[]} mine={[]} meId={meId} />
          </div>
        </Card>
      )) : <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute }}>ბმები იტვირთება…</p>}
      <style>{'@keyframes telDance{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-12px) rotate(6deg)}}@keyframes telSpin{0%,100%{transform:rotate(-8deg) scale(1)}50%{transform:rotate(8deg) scale(1.1)}}'}</style>
    </div>
  );
}

// ── The room ────────────────────────────────────────────────────────────────────

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useTelStore(s => s.room);
  const stateAt = useTelStore(s => s.stateAt);
  const emotes = useTelStore(s => s.emotes);
  const nudgedBy = useTelStore(s => s.nudgedBy);
  const error = useTelStore(s => s.error);
  const { leaveRoom, start, rematch, emote, options, clearError, nudge, kick, transferHost, syncClock } = useTelStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `tel_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play') void syncClock(); }, [status, syncClock]);
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  const shout = (e: string) => emote(e);

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator;
  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : '● თამაში მიდის');
    return (
      <RoomPill icon="📞" status={text} tone={TONE} label="გატეხილ ტელეფონთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      <TableDock prefix="tel" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} accent={ACCENT} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring} actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: canPlay }} />}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </>
  );
  const withExit = (screen: JSX.Element) => (
    <>
      {screen}
      {layer}
      {exit && <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)} onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }} onLeave={() => { setExit(false); void leave(); }} />}
    </>
  );

  if (room.status === 'lobby') {
    const free = room.maxPlayers - room.players.length;
    const chip = (on: boolean, dis: boolean) => ({ flex: 1, height: 40, borderRadius: 12, fontSize: 14, fontWeight: 900, color: on ? '#04142f' : C.ink, background: on ? 'linear-gradient(135deg,#34e0cf,#4cc4ff)' : 'rgba(255,255,255,0.08)', border: `1px solid ${on ? '#4cc4ff' : C.line}`, opacity: dis && !on ? 0.4 : 1 } as const);
    const real = Math.min(room.steps, Math.max(room.players.length, 1));
    return withExit(
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
              className="font-mono font-bold mx-auto block" data-testid="tel-room-code" style={{ fontSize: 34, letterSpacing: 10, color: C.gold }}>{room.code}</button>
            <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
            {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="tel" code={room.code} /></div>}
            <div data-testid="tel-steps">
              <Label>ბმის სიგრძე (რამდენჯერ გადაიცემა)</Label>
              <div className="flex" style={{ gap: 6 }}>
                {STEPS.map(r => <button key={r} onClick={() => { if (isHost && room.steps !== r) void options({ steps: r }); }} disabled={!isHost && room.steps !== r} aria-pressed={room.steps === r} data-testid={`tel-steps-${r}`} style={chip(room.steps === r, !isHost)}>{r}</button>)}
              </div>
              <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '4px 0 0' }}>ახლა {real} ნაბიჯი იქნება (ბმა მოთამაშეზე მეტ ხანს არ გადაიცემა){!isHost ? ' · ჰოსტი ირჩევს' : ''}</p>
            </div>
            <div data-testid="tel-time">
              <Label>დრო ხატვაზე</Label>
              <div className="flex" style={{ gap: 6 }}>
                {TIMES.map(t => <button key={t} onClick={() => { if (isHost && room.drawSecs !== t) void options({ time: t }); }} disabled={!isHost && room.drawSecs !== t} aria-pressed={room.drawSecs === t} data-testid={`tel-time-${t}`} style={chip(room.drawSecs === t, !isHost)}>{t} წმ</button>)}
              </div>
            </div>
            <div className="flex flex-col" style={{ gap: 6 }}>
              {room.players.map(p => (
                <button key={p.userId} onClick={() => pickPlayer(p)} className="text-left" data-testid={`tel-seat-${p.nickname}`}>
                  <Card tone={p.userId === meId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
                    <div className="flex items-center" style={{ gap: 10 }}>
                      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                      <p className="font-display font-bold flex items-center flex-1 min-w-0" style={{ fontSize: 14.5, margin: 0, gap: 6 }}><span className="truncate"><TableName userId={p.userId} name={p.nickname} /></span>{p.userId === room.hostId && <CrownIcon size={14} />}{p.userId === meId && <span className="font-mono" style={{ fontSize: 10, color: C.gold }}>შენ</span>}</p>
                    </div>
                  </Card>
                </button>
              ))}
              <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · ჰოსტი ირჩევს ბმის სიგრძეს და ხატვის დროს</p>
            </div>
            {!amSpectator && <EmoteDock onShout={shout} />}
            {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
            {amSpectator || !isHost
              ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>{amSpectator ? 'ჰოსტი დაიწყებს თამაშს…' : 'ჰოსტს ელოდები…'}</p>
              : <BigButton tone="sun" onClick={() => { void start(); }} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>▶ დაწყება — {room.players.length} მოთამაშე</BigButton>}
          </div>
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub={`${room.totalSteps} ნაბიჯი`} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} onPick={pickPlayer} />
            {!amSpectator && <EmoteDock onShout={shout} />}
            {amSpectator || !isHost ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ მატჩს…</p> : <BigButton tone="sun" onClick={() => { void rematch(); }}>📞 ახალი მატჩი</BigButton>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="tel-round">
      <div className="flex items-center flex-wrap flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <div className="flex-1 min-w-[6rem] text-center">
          <p className="font-display font-black" style={{ fontSize: 15, margin: 0, color: '#fff' }}>
            {room.phase === 'reveal' ? '🎭 ვნახოთ რა დარჩა' : room.phase === 'count' ? '📞 გატეხილი ტელეფონი' : room.kind === 'draw' ? '🎨 ხატვა' : '✍️ წერა'}
          </p>
          {room.phase === 'act' && <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }} data-testid="tel-stepno">ნაბიჯი {room.step} / {room.totalSteps}</p>}
        </div>
        {eye}
      </div>
      <Faces room={room} emotes={emotes} meId={meId} onPick={pickPlayer} />
      <div className="flex-1 min-h-0 overflow-y-auto">
        {room.phase === 'count' && <Count room={room} stateAt={stateAt} />}
        {room.phase === 'act' && <Act room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'reveal' && <Reveal room={room} stateAt={stateAt} meId={meId} canPlay={canPlay} isHost={isHost} />}
        {canPlay && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={shout} /></div>}
      </div>
      {voiceOn && !amSpectator && (
        <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი" className="absolute disabled:opacity-40"
          style={{ right: 10, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 70px)', width: 44, height: 44, borderRadius: 22, fontSize: 19, background: lk.micEnabled ? 'rgba(34,211,107,0.92)' : 'rgba(14,18,51,0.9)', border: `1px solid ${C.line}`, zIndex: 5 }}>
          {lk.micEnabled ? '🎙' : '🔇'}
        </button>
      )}
    </div>,
  );
}
