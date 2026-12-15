import { useEffect, useMemo, useRef, useState } from 'react';
import { TableDock } from '@/components/ui/TableDock';
import { useAuthStore } from '@/store/authStore';
import { useGalStore, myId, isWatching, type EmoteEntry } from '@/store/galStore';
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
import type { GalState, GalPlayerPub, Stroke } from '@/types/gal';
import { ACCENT, C, TimeBar, fmtSecs, useLeft, useTick } from './galUi';
import { DrawPad } from './DrawPad';
import { StrokeView } from './StrokeView';

/**
 * გალერეა — the rooms: waiting in one (the host chooses the rounds, the time and the twists), drawing, voting, the names
 * and the points, and the end with its gallery. Somebody who is only watching sees the same screens and cannot draw or vote.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '😱', '🎨', '👑', '🤯', '💩'] as const;
const TWIST_NAME: Record<string, string> = { normal: '', oneline: '☝️ ერთი ხაზით', blind: '🙈 დახუჭული თვალით', mono: '⚫ ერთი ფერით', fast: '⚡ ნახევარ დროში' };
const TWIST_SUB: Record<string, string> = {
  normal: '', oneline: 'კალამი ერთხელ დაგაჭერინეთ — ერთი უწყვეტი ხაზი.', blind: 'ხაზები არ ჩანს, სანამ დრო არ ამოიწურება!',
  mono: 'მხოლოდ შავი ფერი.', fast: 'დრო ორჯერ ნაკლებია.',
};
const ROUNDS = [3, 5, 8];
const TIMES = [30, 45, 60, 90];

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(18,8,29,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => (
          <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 34, height: 34, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>
        ))}
      </div>
    </div>
  );
}

/** The people in the room as a strip of faces: who has handed in a drawing, who has voted; a shout floats up from the face it came from. */
function Faces({ room, emotes, meId, onPick }: { room: GalState; emotes: EmoteEntry[]; meId: string; onPick: (p: GalPlayerPub) => void }) {
  useTick(1000);
  const now = Date.now();
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 6, padding: '2px 8px 4px' }} aria-label="მოთამაშეები" data-testid="gal-faces">
      {room.players.filter(p => !p.left).map(p => {
        const shout = emotes.filter(e => e.u === p.userId && now - e.at < 2800).slice(-1)[0];
        return (
          <button key={p.userId} onClick={() => onPick(p)} className="relative flex flex-col items-center" data-testid={`gal-face-${p.nickname}`} style={{ width: 52, opacity: p.connected ? 1 : 0.45 }}>
            <span className="relative">
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={34} />
              {room.phase !== 'reveal' && p.done && <span aria-label="მზადაა" className="absolute" style={{ right: -4, bottom: -4, fontSize: 13 }}>✅</span>}
            </span>
            <span className="font-mono truncate" style={{ fontSize: 9.5, maxWidth: 52, color: p.userId === meId ? C.gold : C.mute }}><TableName userId={p.userId} name={p.nickname} /></span>
            <span className="font-display font-black" style={{ fontSize: 12, color: '#fff', lineHeight: 1 }}>{p.score}</span>
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -8, fontSize: 22, transform: 'translateX(-50%)', animation: 'galShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </button>
        );
      })}
      <style>{'@keyframes galShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}'}</style>
    </div>
  );
}

// ── The phases ──────────────────────────────────────────────────────────────────

function Banner({ room }: { room: GalState }) {
  return (
    <div className="text-center" style={{ padding: '2px 12px' }}>
      <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>რაუნდი {room.round} / {room.rounds}</p>
      <p className="font-display font-black" data-testid="gal-prompt" style={{ fontSize: 20, lineHeight: 1.2, margin: '2px 0 0', color: '#fff', textShadow: '0 2px 0 rgba(0,0,0,.4)' }}>🎨 {room.prompt}</p>
      {room.twist !== 'normal' && (
        <p className="font-display font-bold" data-testid="gal-twist" style={{ fontSize: 12.5, margin: '3px 0 0', color: C.gold }}>{TWIST_NAME[room.twist]} · <span style={{ color: C.mute, fontWeight: 500 }}>{TWIST_SUB[room.twist]}</span></p>
      )}
    </div>
  );
}

function Count({ room, stateAt }: { room: GalState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const n = Math.max(1, Math.ceil(left / 1000));
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center" style={{ padding: 16, gap: 8 }} data-testid="gal-count">
      <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>რაუნდი {room.round} / {room.rounds}</p>
      <p className="font-display font-black" style={{ fontSize: 24, lineHeight: 1.25, margin: 0, color: '#fff', maxWidth: 340 }}>🎨 {room.prompt}</p>
      {room.twist !== 'normal' && <p className="font-display font-bold" style={{ fontSize: 15, margin: 0, color: C.gold }}>{TWIST_NAME[room.twist]}<br /><span style={{ fontSize: 12, color: C.mute, fontWeight: 500 }}>{TWIST_SUB[room.twist]}</span></p>}
      <p key={n} className="font-display font-black" style={{ fontSize: 96, lineHeight: 1, margin: '8px 0 0', color: C.gold, animation: 'galPop .9s ease-out' }}>{n}</p>
      <style>{'@keyframes galPop{0%{transform:scale(1.6);opacity:0}30%{opacity:1}100%{transform:scale(1)}}'}</style>
    </div>
  );
}

function Draw({ room, stateAt, canPlay }: { room: GalState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { sendDrawing } = useGalStore.getState();
  const strokes = useRef<Stroke[]>([]);
  const auto = useRef(false);
  const [done, setDone] = useState(false);
  const [n, setN] = useState(0);
  const key = `${room.id}:${room.round}`;
  const last = useRef(key);
  if (last.current !== key) { last.current = key; strokes.current = []; auto.current = false; }
  useEffect(() => { setDone(false); setN(0); strokes.current = []; auto.current = false; }, [key]);
  const me = room.players.find(p => p.userId === room.myUserId);
  const submitted = done || !!me?.done;
  const timeUp = left <= 450;

  const send = () => { void sendDrawing(strokes.current); };
  // time is up: what is on the paper goes, whether or not the button was pressed
  useEffect(() => {
    if (!canPlay || !timeUp || auto.current || submitted) return;
    auto.current = true; setDone(true); send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeUp, canPlay, submitted]);

  return (
    <div className="flex flex-col" style={{ gap: 8, padding: '0 12px 14px' }} data-testid="gal-draw">
      <div className="flex items-center" style={{ gap: 10 }}>
        <span className="font-display font-black" data-testid="gal-clock" style={{ fontSize: 26, minWidth: 44, color: left < 8000 ? C.red : '#fff' }}>{fmtSecs(left)}</span>
        <div className="flex-1"><TimeBar left={left} total={room.total} /></div>
      </div>
      {canPlay ? (<>
        <DrawPad strokesRef={strokes} twist={room.twist} locked={submitted || left <= 0} onChange={setN} />
        <BigButton tone={submitted ? 'ghost' : 'sun'} disabled={submitted || left <= 0} onClick={() => { setDone(true); send(); }} sub={submitted ? 'დაელოდე დანარჩენებს…' : n === 0 ? 'ჯერ ცარიელია' : undefined}>
          {submitted ? '✅ ნახატი გაიგზავნა' : '✅ მზადაა!'}
        </BigButton>
      </>) : (
        <Card style={{ textAlign: 'center', padding: 18 }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 15 }}>👀 ყველა ხატავს. ნახატებს ხმის მიცემისას ნახავ.</p>
          <p className="font-mono" style={{ margin: '6px 0 0', fontSize: 12, color: C.mute }}>{room.players.filter(p => p.done).length} / {room.players.filter(p => !p.left).length} დაასრულა</p></Card>
      )}
    </div>
  );
}

function Vote({ room, stateAt, canPlay }: { room: GalState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const drawings = useGalStore(s => s.drawings);
  const { sendVote } = useGalStore.getState();
  const [picked, setPicked] = useState<string[]>(room.myVotes);
  const key = `${room.id}:${room.round}`;
  useEffect(() => { setPicked(room.myVotes); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [key]);
  const items = drawings && drawings.phase === 'vote' && drawings.round === room.round ? drawings.items : null;
  const toggle = (k: string) => {
    if (!canPlay) return;
    const next = picked.includes(k) ? picked.filter(x => x !== k) : picked.length >= 3 ? [...picked.slice(1), k] : [...picked, k];
    setPicked(next);
    void sendVote(next);
  };
  const me = room.players.find(p => p.userId === room.myUserId);
  return (
    <div className="flex flex-col" style={{ gap: 8, padding: '0 12px 14px' }} data-testid="gal-vote">
      <div className="flex items-center" style={{ gap: 10 }}>
        <span className="font-display font-black" style={{ fontSize: 24, minWidth: 40, color: left < 8000 ? C.red : '#fff' }}>{fmtSecs(left)}</span>
        <div className="flex-1"><TimeBar left={left} total={room.total} /></div>
      </div>
      <p className="font-display font-bold text-center" style={{ fontSize: 13.5, margin: 0, color: C.gold }}>
        {canPlay ? `🗳 აირჩიე 3-მდე საუკეთესო (შენსას ვერ აირჩევ) · ${picked.length}/3` : '👀 ხალხი ხმას აძლევს'}
      </p>
      {!items && <p className="font-mono text-center" style={{ color: C.mute, fontSize: 12, padding: 20 }}>ნახატები იტვირთება…</p>}
      <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {items?.map((it, i) => {
          const on = picked.includes(it.key);
          return (
            <button key={it.key} onClick={() => { if (!it.mine) toggle(it.key); }} disabled={!canPlay || it.mine} data-testid={`gal-item-${i}`} aria-pressed={on}
              className="relative active:scale-[0.98] transition-transform" style={{ padding: 3, borderRadius: 16, background: on ? 'linear-gradient(135deg,#ffd24a,#ff8a5c)' : 'rgba(255,255,255,0.1)', border: `2px solid ${on ? '#fff' : 'rgba(255,255,255,.2)'}`, opacity: it.mine ? 0.6 : 1 }}>
              <StrokeView strokes={it.strokes} radius={12} label={`ნახატი ${i + 1}`} />
              <span className="absolute font-display font-black" style={{ left: 8, top: 8, minWidth: 22, height: 22, borderRadius: 11, background: 'rgba(18,8,29,.8)', color: '#fff', fontSize: 12, lineHeight: '22px', textAlign: 'center' }}>{i + 1}</span>
              {on && <span className="absolute" style={{ right: 6, top: 4, fontSize: 22 }}>❤️</span>}
              {it.mine && <span className="absolute font-display font-bold" style={{ left: 0, right: 0, bottom: 8, textAlign: 'center', fontSize: 12, color: '#fff', textShadow: '0 1px 4px #000' }}>შენია</span>}
            </button>
          );
        })}
      </div>
      {canPlay && me?.done && <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>ხმა მიღებულია — შეგიძლია შეცვალო, სანამ დრო არ გავა.</p>}
    </div>
  );
}

function Reveal({ room, stateAt, meId }: { room: GalState; stateAt: number; meId: string }) {
  const left = useLeft(room.left, stateAt);
  const drawings = useGalStore(s => s.drawings);
  const items = drawings && drawings.phase === 'reveal' && drawings.round === room.round ? drawings.items : null;
  const last = room.last;
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '0 12px 14px' }} data-testid="gal-reveal">
      <div className="flex items-center" style={{ gap: 10 }}>
        <span className="font-display font-black" style={{ fontSize: 20, minWidth: 34, color: '#fff' }}>{fmtSecs(left)}</span>
        <div className="flex-1"><TimeBar left={left} total={room.total} /></div>
      </div>
      {last && last.entries.length === 0 && <p className="font-display font-bold text-center" style={{ fontSize: 15, color: C.mute }}>ამ რაუნდში არავის დაუხატავს 🙈</p>}
      {!items && last && last.entries.length > 0 && <p className="font-mono text-center" style={{ color: C.mute, fontSize: 12 }}>ნახატები იტვირთება…</p>}
      {items?.map((it, i) => (
        <Card key={it.key} tone={it.won ? 'gold' : it.userId === meId ? 'me' : undefined} style={{ padding: 8 }}>
          <div data-testid={`gal-result-${i}`}>
            <StrokeView strokes={it.strokes} radius={10} label={`${it.nickname}-ის ნახატი`} />
            <div className="flex items-center" style={{ gap: 8, marginTop: 6 }}>
              <span style={{ fontSize: 20 }}>{it.won ? '🏆' : i === 0 ? '🥇' : '🎨'}</span>
              <p className="font-display font-black truncate flex-1" style={{ fontSize: 15, margin: 0, color: it.won ? C.gold : '#fff' }}><TableName userId={it.userId} name={it.nickname} />{it.userId === meId ? ' · შენ' : ''}</p>
              <span className="font-display font-black" style={{ fontSize: 16 }}>❤️ {it.votes ?? 0}</span>
              <span className="font-display font-black" style={{ fontSize: 14, color: C.gold }}>+{it.points ?? 0}</span>
            </div>
          </div>
        </Card>
      ))}
      <Label>ქულები</Label>
      <div className="flex flex-col" style={{ gap: 4 }}>
        {[...room.players].filter(p => !p.left).sort((a, b) => b.score - a.score).map((p, i) => (
          <div key={p.userId} className="flex items-center" style={{ gap: 8, padding: '4px 8px', borderRadius: 12, background: p.userId === meId ? 'rgba(255,138,92,.2)' : 'rgba(255,255,255,.07)' }}>
            <span className="font-display font-black" style={{ width: 20, textAlign: 'center', color: i === 0 ? C.gold : C.mute }}>{i + 1}</span>
            <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={24} />
            <span className="font-display font-bold truncate flex-1" style={{ fontSize: 13 }}><TableName userId={p.userId} name={p.nickname} /></span>
            <span className="font-display font-black" style={{ fontSize: 15, color: C.gold }}>{p.score}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Results({ room, meId, onPick }: { room: GalState; meId: string; onPick: (p: GalPlayerPub) => void }) {
  const drawings = useGalStore(s => s.drawings);
  const ranked = [...room.players].sort((a, b) => b.score - a.score);
  const winners = ranked.filter(p => room.winnerIds.includes(p.userId));
  const gallery = drawings && drawings.phase === 'results' ? drawings.items : null;
  const me = ranked.find(p => p.userId === meId);
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="gal-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <div style={{ fontSize: 44, animation: 'galSpin 3s ease-in-out infinite' }}>🏆</div>
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.gold }}>{winners.length ? (winners.length > 1 ? 'გამარჯვებულები!' : 'გალერეის ჩემპიონი!') : 'მატჩი დასრულდა'}</p>
        <div className="flex justify-center flex-wrap" style={{ gap: 14, marginTop: 8 }}>
          {winners.map(w => (
            <div key={w.userId} className="flex flex-col items-center" style={{ animation: 'galDance .7s ease-in-out infinite alternate' }}>
              <PlayerAvatar name={w.nickname} avatar={w.avatar} avatarUrl={w.avatarUrl} frame={w.frame} size={64} />
              <span className="font-display font-black" style={{ fontSize: 15 }}><TableName userId={w.userId} name={w.nickname} /></span>
              <span className="font-display font-black" style={{ fontSize: 20, color: C.gold }}>{w.score}</span>
            </div>
          ))}
        </div>
        {me && <p className="font-display font-bold" style={{ fontSize: 13, margin: '8px 0 0', color: room.winnerIds.includes(meId) ? C.gold : C.mute }}>{room.winnerIds.includes(meId) ? '🎉 გამარჯვებული ხარ!' : `${ranked.indexOf(me) + 1}-ე ადგილი`}</p>}
      </Card>
      {ranked.map((p, i) => (
        <button key={p.userId} onClick={() => onPick(p)} className="text-left">
          <Card tone={p.userId === meId ? 'me' : undefined} style={{ padding: '6px 10px' }}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <span className="font-display font-black" style={{ fontSize: 17, width: 22, textAlign: 'center', color: i === 0 ? C.gold : C.mute }}>{i + 1}</span>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <div className="flex-1 min-w-0"><p className="font-display font-bold truncate" style={{ fontSize: 14, margin: 0 }}><TableName userId={p.userId} name={p.nickname} />{p.left ? ' · გავიდა' : ''}</p>
                <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>{p.roundsWon} რაუნდის გამარჯვება</p></div>
              <span className="font-display font-black" style={{ fontSize: 22, color: i === 0 ? C.gold : '#fff' }}>{p.score}</span>
            </div>
          </Card>
        </button>
      ))}
      <Label>ჩვენი გალერეა — რაუნდების საუკეთესო ნახატები</Label>
      {gallery?.map((it, i) => {
        const g = room.gallery[i];
        return (
          <Card key={it.key} style={{ padding: 8 }}>
            <div data-testid={`gal-gallery-${i}`}>
              <StrokeView strokes={it.strokes} radius={10} label={g?.prompt} />
              <p className="font-display font-bold" style={{ fontSize: 13, margin: '6px 0 0' }}>🎨 {g?.prompt}</p>
              <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}><TableName userId={it.userId} name={it.nickname} /> · ❤️ {it.votes}</p>
            </div>
          </Card>
        );
      })}
      {!gallery && <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute }}>ნახატები იტვირთება…</p>}
      <style>{'@keyframes galDance{from{transform:translateY(0) rotate(-6deg)}to{transform:translateY(-12px) rotate(6deg)}}@keyframes galSpin{0%,100%{transform:rotate(-8deg) scale(1)}50%{transform:rotate(8deg) scale(1.1)}}'}</style>
    </div>
  );
}

// ── The room ────────────────────────────────────────────────────────────────────

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useGalStore(s => s.room);
  const stateAt = useGalStore(s => s.stateAt);
  const emotes = useGalStore(s => s.emotes);
  const nudgedBy = useGalStore(s => s.nudgedBy);
  const error = useGalStore(s => s.error);
  const { leaveRoom, start, rematch, emote, options, clearError, nudge, kick, transferHost, syncClock } = useGalStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `gal_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play') void syncClock(); }, [status, syncClock]);
  // A match begins while the room is put aside: the clock does not wait, so neither does the screen.
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  const shout = (e: string) => emote(e);
  const plain = useMemo(() => !amSpectator, [amSpectator]);

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = plain;

  const eye = <WatchBadge count={room.spectators.length} ids={[...room.players.map(p => p.userId), ...room.spectators.map(w => w.userId)]} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : '● ხატვა მიდის');
    return (
      <RoomPill icon="🎨" status={text} tone={TONE} label="გალერეასთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
      <TableDock prefix="gal" matchId={room.id} meId={meId} hostId={room.hostId} canModerate={!!room.canModerate} playing={room.status !== 'lobby' && room.status !== 'results'} over={room.status === 'results'} accent={ACCENT} />
      {watchers && <WatchersSheet watchers={room.spectators} myId={meId} onPick={pickWatcher} onClose={() => setWatchers(false)} accent={ACCENT} />}
      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />
      {menuFor && (
        <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring}
          actions={{ nudge, kick, transferHost }} viewer={{ id: meId, isHost, canModerate: room.canModerate, isPlayer: canPlay }} />
      )}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </>
  );
  const withExit = (screen: JSX.Element) => (
    <>
      {screen}
      {layer}
      {exit && (
        <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setExit(false)}
          onStay={() => { setExit(false); useGameDock.getState().setMinimized(true); }}
          onLeave={() => { setExit(false); void leave(); }} />
      )}
    </>
  );

  // ── The lobby ─────────────────────────────────────────────────────────────
  if (room.status === 'lobby') {
    const free = room.maxPlayers - room.players.length;
    const chip = (on: boolean, dis: boolean) => ({ flex: 1, height: 40, borderRadius: 12, fontSize: 14, fontWeight: 900, color: on ? '#2a1204' : C.ink, background: on ? 'linear-gradient(135deg,#ffd24a,#ff8a5c)' : 'rgba(255,255,255,0.08)', border: `1px solid ${on ? '#ffd24a' : C.line}`, opacity: dis && !on ? 0.4 : 1 } as const);
    return withExit(
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
            <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
              className="font-mono font-bold mx-auto block" data-testid="gal-room-code" style={{ fontSize: 34, letterSpacing: 10, color: C.gold }}>{room.code}</button>
            <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
            {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="gal" code={room.code} /></div>}

            <div data-testid="gal-rounds">
              <Label>რამდენი რაუნდი</Label>
              <div className="flex" style={{ gap: 6 }}>
                {ROUNDS.map(r => <button key={r} onClick={() => { if (isHost && room.rounds !== r) void options({ rounds: r }); }} disabled={!isHost && room.rounds !== r} aria-pressed={room.rounds === r} data-testid={`gal-rounds-${r}`} style={chip(room.rounds === r, !isHost)}>{r}</button>)}
              </div>
            </div>
            <div data-testid="gal-time">
              <Label>დრო ხატვაზე</Label>
              <div className="flex" style={{ gap: 6 }}>
                {TIMES.map(t => <button key={t} onClick={() => { if (isHost && room.drawSecs !== t) void options({ time: t }); }} disabled={!isHost && room.drawSecs !== t} aria-pressed={room.drawSecs === t} data-testid={`gal-time-${t}`} style={chip(room.drawSecs === t, !isHost)}>{t} წმ</button>)}
              </div>
            </div>
            <div className="flex items-center" style={{ gap: 10, padding: '8px 10px', borderRadius: 14, background: 'rgba(255,255,255,.07)', border: `1px solid ${C.line}` }}>
              <div className="flex-1">
                <p className="font-display font-bold" style={{ fontSize: 13.5, margin: 0 }}>🎲 ცელქი რაუნდები</p>
                <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>ერთი ხაზით, დახუჭული თვალით, ერთი ფერით, ნახევარ დროში</p>
              </div>
              <button onClick={() => { if (isHost) void options({ twists: !room.twists }); }} disabled={!isHost} aria-pressed={room.twists} data-testid="gal-twists" style={{ width: 54, height: 30, borderRadius: 15, background: room.twists ? '#35c759' : 'rgba(255,255,255,.2)', position: 'relative', opacity: isHost ? 1 : 0.6 }}>
                <span style={{ position: 'absolute', top: 3, left: room.twists ? 27 : 3, width: 24, height: 24, borderRadius: 12, background: '#fff', transition: 'left .15s' }} />
              </button>
            </div>

            <div className="flex flex-col" style={{ gap: 6 }}>
              {room.players.map(p => (
                <button key={p.userId} onClick={() => pickPlayer(p)} className="text-left" data-testid={`gal-seat-${p.nickname}`}>
                  <Card tone={p.userId === meId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
                    <div className="flex items-center" style={{ gap: 10 }}>
                      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                      <p className="font-display font-bold flex items-center flex-1 min-w-0" style={{ fontSize: 14.5, margin: 0, gap: 6 }}><span className="truncate"><TableName userId={p.userId} name={p.nickname} /></span>{p.userId === room.hostId && <CrownIcon size={14} />}{p.userId === meId && <span className="font-mono" style={{ fontSize: 10, color: C.gold }}>შენ</span>}</p>
                    </div>
                  </Card>
                </button>
              ))}
              <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · {room.rounds} რაუნდი · {room.drawSecs} წმ{room.twists ? ' · ცელქი რაუნდებით' : ''}</p>
            </div>

            {!amSpectator && <EmoteDock onShout={shout} />}
            {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
            {amSpectator
              ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
              : isHost
                ? <BigButton tone="sun" onClick={() => { void start(); }} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>▶ დაწყება — {room.players.length} მოთამაშე</BigButton>
                : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
          </div>
        </div>
      </Shell>,
    );
  }

  // ── The end ───────────────────────────────────────────────────────────────
  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub={`${room.rounds} რაუნდი`} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} onPick={pickPlayer} />
            {!amSpectator && <EmoteDock onShout={shout} />}
            {amSpectator || !isHost
              ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ მატჩს…</p>
              : <BigButton tone="sun" onClick={() => { void rematch(); }}>🎨 ახალი მატჩი</BigButton>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  // ── A match ───────────────────────────────────────────────────────────────
  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="gal-round">
      <div className="flex items-center flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <div className="flex-1 min-w-0">{room.phase !== 'count' && <Banner room={room} />}</div>
        {eye}
      </div>
      <Faces room={room} emotes={emotes} meId={meId} onPick={pickPlayer} />
      <div className="flex-1 min-h-0 overflow-y-auto">
        {room.phase === 'count' && <Count room={room} stateAt={stateAt} />}
        {room.phase === 'draw' && <Draw room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'vote' && <Vote room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'reveal' && <Reveal room={room} stateAt={stateAt} meId={meId} />}
        {canPlay && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={shout} /></div>}
      </div>
      {voiceOn && !amSpectator && (
        <button onClick={lk.toggleMic} disabled={!lk.connected || lk.dead || lk.forceMuted} aria-label="მიკროფონი" className="absolute disabled:opacity-40"
          style={{ right: 10, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 70px)', width: 44, height: 44, borderRadius: 22, fontSize: 19, background: lk.micEnabled ? 'rgba(34,211,107,0.92)' : 'rgba(18,8,29,0.9)', border: `1px solid ${C.line}`, zIndex: 5 }}>
          {lk.micEnabled ? '🎙' : '🔇'}
        </button>
      )}
    </div>,
  );
}
