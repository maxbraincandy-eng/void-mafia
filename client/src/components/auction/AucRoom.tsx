import { useEffect, useMemo, useState } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useAucStore, myId, isWatching, type EmoteEntry } from '@/store/aucStore';
import { useGameDock } from '@/store/gameDockStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher } from '@/components/ui/tableUi';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { BigButton, Card, Label, Shell } from '@/components/toko/derbyUi';
import type { AucState, AucTeam } from '@/types/auc';
import { ACCENT, C, Coins, Pulse, TimeBar, Who, fmtSecs, useLeft, useTick } from './aucUi';

/**
 * მაფიის აუქციონი — the room: the lobby, the captains, the auction (a lot at a time, the bids, the teams as they grow),
 * the reaction test (five rounds, the points kept back), and the results with the awards. Watchers see the same, and
 * cannot bid or tap.
 */

const TONE = toneOf(ACCENT);
const EMOTES = ['😂', '🔥', '👏', '😱', '💰', '👑', '🤯', '🤝'] as const;

function EmoteDock({ onShout }: { onShout: (e: string) => void }) {
  return (
    <div className="flex justify-center">
      <div className="flex items-center" style={{ gap: 4, padding: 4, borderRadius: 999, background: 'rgba(10,31,22,0.9)', border: `1px solid ${C.line}` }}>
        {EMOTES.map(e => <button key={e} onClick={() => onShout(e)} aria-label={`რეაქცია ${e}`} className="active:scale-90 transition-transform" style={{ width: 34, height: 34, borderRadius: 17, fontSize: 19, lineHeight: 1 }}>{e}</button>)}
      </div>
    </div>
  );
}

function Faces({ room, emotes, meId, onPick }: { room: AucState; emotes: EmoteEntry[]; meId: string; onPick: (p: AucState['players'][number]) => void }) {
  useTick(1000);
  const now = Date.now();
  return (
    <div className="flex flex-wrap justify-center" style={{ gap: 6, padding: '2px 8px 4px' }} data-testid="auc-faces">
      {room.players.filter(p => !p.left).map(p => {
        const shout = emotes.filter(e => e.u === p.userId && now - e.at < 2800).slice(-1)[0];
        return (
          <button key={p.userId} onClick={() => onPick(p)} className="relative flex flex-col items-center" data-testid={`auc-face-${p.nickname}`} style={{ width: 52, opacity: p.connected ? 1 : 0.45 }}>
            <span className="relative">
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              {p.captain && <span aria-hidden className="absolute" style={{ left: -4, top: -8, fontSize: 13 }}>👑</span>}
            </span>
            <span className="font-mono truncate" style={{ fontSize: 9.5, maxWidth: 52, color: p.userId === meId ? C.gold : C.mute }}>{p.nickname}</span>
            {shout && <span key={shout.id} className="absolute pointer-events-none" style={{ left: '50%', top: -8, fontSize: 22, transform: 'translateX(-50%)', animation: 'aucShout 2.6s ease-out forwards' }}>{shout.e}</span>}
          </button>
        );
      })}
      <style>{'@keyframes aucShout{0%{opacity:0;transform:translate(-50%,6px) scale(.5)}12%{opacity:1;transform:translate(-50%,-6px) scale(1.25)}100%{opacity:0;transform:translate(-50%,-44px) scale(1)}}'}</style>
    </div>
  );
}

/** The teams: each captain, what they have left, and who they have bought. Visible to everybody, as it grows. */
function Teams({ teams, meTeam }: { teams: AucTeam[]; meTeam: string | null }) {
  return (
    <div className="flex flex-col" style={{ gap: 6 }} data-testid="auc-teams">
      {teams.map(t => (
        <Card key={t.captain} tone={t.captain === meTeam ? 'me' : undefined} style={{ padding: '8px 10px' }}>
          <div className="flex items-center" style={{ gap: 8 }}>
            <Who name={t.captainName} captain />
            <span className="flex-1" />
            <Coins n={t.coins} size={13} />
            <span className="font-mono" style={{ fontSize: 10.5, color: C.mute }}>· ადგილი {t.places}</span>
          </div>
          <div className="flex flex-wrap" style={{ gap: 4, marginTop: 6 }}>
            {t.members.map(m => (
              <span key={m.id} className="font-mono" style={{ fontSize: 11, padding: '3px 8px', borderRadius: 10, background: 'rgba(255,210,74,.14)', border: '1px solid rgba(255,210,74,.35)' }}>{m.name} · {m.price === 0 ? 'უფასოდ' : `${m.price}₾`}</span>
            ))}
            {Array.from({ length: t.places }, (_, i) => (
              <span key={`e${i}`} className="font-mono" style={{ fontSize: 11, padding: '3px 8px', borderRadius: 10, border: `1px dashed ${C.line}`, color: C.mute }}>…</span>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

function Lobby({ room, isHost, amSpectator, copied, setCopied, start, error, clearError }: { room: AucState; isHost: boolean; amSpectator: boolean; copied: boolean; setCopied: (v: boolean) => void; start: () => void; error: string | null; clearError: () => void }) {
  const free = room.maxPlayers - room.players.length;
  return (
    <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 18px', gap: 12 }}>
      <button onClick={() => { try { void navigator.clipboard?.writeText(room.code); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* ignore */ } }}
        className="font-mono font-bold mx-auto block" data-testid="auc-room-code" style={{ fontSize: 34, letterSpacing: 10, color: C.gold }}>{room.code}</button>
      <p className="font-mono text-center" style={{ fontSize: 11, color: C.mute, margin: '-6px 0 0' }}>{copied ? 'დაკოპირდა ✓' : 'დააჭირე — დაკოპირდება'}</p>
      {!amSpectator && free > 0 && <div className="flex justify-center"><GameInviteButton game="auc" code={room.code} /></div>}
      <Card style={{ padding: '10px 12px' }}>
        <Label>როგორ ვთამაშობთ</Label>
        <p className="font-mono" style={{ fontSize: 12, lineHeight: 1.5, margin: 0, color: C.ink }}>
          ყველა კაპიტანს 20 ქოინი აქვს. ლოტებს (მოთამაშეებს) შემთხვევით გამოაცხადებენ — ვინც მეტს გადაბიდავს, იმის გუნდში ხვდება. ბოლოს 5 რაუნდი: ვინ უფრო სწრაფად დააჭერს „ახლა!“-ს. ქულები მხოლოდ ბოლოს ჩანს.
        </p>
      </Card>
      <div className="flex flex-col" style={{ gap: 6 }}>
        {room.players.map(p => (
          <Card key={p.userId} tone={p.userId === room.myUserId ? 'me' : undefined} style={{ padding: '6px 10px', opacity: p.connected ? 1 : 0.5 }}>
            <div className="flex items-center" style={{ gap: 10 }}>
              <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
              <p className="font-display font-bold flex-1 truncate" style={{ fontSize: 14.5, margin: 0 }}>{p.nickname}{p.userId === room.hostId ? ' 👑' : ''}{p.userId === room.myUserId ? <span className="font-mono" style={{ fontSize: 10, color: C.gold }}> · შენ</span> : null}</p>
            </div>
          </Card>
        ))}
        <p className="font-mono text-center" style={{ fontSize: 11.5, color: C.mute, margin: 0 }}>{room.players.length}/{room.maxPlayers} · დანარჩენი ადგილები ბოტებით შეივსება (მინ. 8)</p>
      </div>
      {error && <p className="font-mono text-center" style={{ fontSize: 12, color: C.red, margin: 0 }} onClick={clearError} role="alert">{error}</p>}
      {amSpectator ? <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტი დაიწყებს თამაშს…</p>
        : isHost ? <BigButton tone="sun" onClick={start} disabled={!!room.startBlock} sub={room.startBlock ?? undefined}>💰 აუქციონის დაწყება</BigButton>
        : <p className="font-mono text-center" style={{ fontSize: 13, color: C.mute }}>ჰოსტს ელოდები…</p>}
    </div>
  );
}

function Intro({ room, stateAt }: { room: AucState; stateAt: number }) {
  const left = useLeft(room.left, stateAt);
  const caps = room.teams;
  return (
    <div className="flex flex-col items-center text-center" style={{ padding: '18px 16px', gap: 10 }} data-testid="auc-intro">
      <p className="font-display font-black" style={{ fontSize: 22, margin: 0, color: C.gold }}>კაპიტნები</p>
      <div className="flex flex-col" style={{ gap: 6, width: '100%', maxWidth: 360 }}>
        {caps.map(t => <Card key={t.captain} style={{ padding: '8px 10px' }}><Who name={t.captainName} captain /></Card>)}
      </div>
      <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ყველა კაპიტანს 20 ქოინი აქვს. აუქციონი იწყება…</p>
      <span className="font-display font-black" style={{ fontSize: 60, color: C.gold }}>{fmtSecs(left)}</span>
    </div>
  );
}

function Auction({ room, stateAt, canPlay }: { room: AucState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { bid } = useAucStore.getState();
  const lot = room.lot;
  const me = room.me;
  const options = useMemo(() => {
    const min = me.minBid;
    return [min, min + 1, min + 4].filter((v, i, a) => v >= min && v <= me.maxBid && a.indexOf(v) === i);
  }, [me.minBid, me.maxBid]);
  const lotIsMe = lot?.seat === room.myUserId;
  return (
    <div className="flex flex-col" style={{ gap: 10, padding: '4px 12px 14px' }} data-testid="auc-auction">
      {lot ? (
        <Card tone="gold" style={{ padding: '12px 12px', textAlign: 'center' }} data-testid="auc-lot">
          <p className="font-mono" style={{ fontSize: 11, margin: 0, color: C.mute }}>ახლა გაიყიდება</p>
          <p className="font-display font-black" style={{ fontSize: 24, margin: '2px 0 6px', color: '#fff' }}>{lotIsMe ? '😮 შენ ხარ!' : lot.name}</p>
          <div className="flex items-center justify-center" style={{ gap: 12 }}>
            <span className="font-display font-black" style={{ fontSize: 30, color: C.gold }} data-testid="auc-price">{lot.price}₾</span>
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>{lot.leaderName ? `${lot.leaderName} იგებს` : 'ჯერ არავინ ბიდავს'}</span>
          </div>
          <div style={{ marginTop: 8 }}><TimeBar left={left} total={left > 20000 ? 35000 : 15000} /></div>
          <p className="font-mono" style={{ fontSize: 11, margin: '4px 0 0', color: left < 5000 ? C.red : C.mute }}>{fmtSecs(left)} წმ</p>
        </Card>
      ) : <p className="font-mono text-center" style={{ fontSize: 12, color: C.mute }}>შემდეგი ლოტი…</p>}

      {me.captain ? (
        <Card style={{ padding: '10px 12px' }}>
          <div className="flex items-center" style={{ gap: 10, flexWrap: 'wrap' }}>
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>შენი ქოინები</span>
            <Coins n={room.teams.find(t => t.captain === room.myUserId)?.coins ?? 0} />
            <span className="font-mono" style={{ fontSize: 12, color: C.mute }}>· მაქს. ბიდი {me.maxBid}₾</span>
          </div>
          {lotIsMe ? <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '8px 0 0' }}>შენ ხარ ლოტში — სხვები ბიდავენ.</p> : (
            <div className="flex" style={{ gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
              {options.map(v => (
                <button key={v} onClick={() => { void bid(v); }} disabled={!me.canBid || !canPlay} data-testid={`auc-bid-${v}`}
                  className="font-display font-black active:scale-95 transition-transform disabled:opacity-40" style={{ flex: '1 1 0', minWidth: 80, height: 48, borderRadius: 14, fontSize: 16, color: '#2a1204', background: 'linear-gradient(135deg,#ffd24a,#ff9f1c)' }}>{v}₾</button>
              ))}
              {options.length === 0 && <p className="font-mono" style={{ fontSize: 12, color: C.red, margin: 0 }}>ამ ლოტზე ვეღარ ბიდავ — შენი ქოინები ადგილების ასაღებად უნდა დარჩეს.</p>}
            </div>
          )}
        </Card>
      ) : (
        <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>👀 ბიდავენ კაპიტნები. შენ უყურებ.</p>
      )}
      <Label>გუნდები</Label>
      <Teams teams={room.teams} meTeam={me.team} />
    </div>
  );
}

function Challenge({ room, stateAt, canPlay }: { room: AucState; stateAt: number; canPlay: boolean }) {
  const left = useLeft(room.left, stateAt);
  const { tap } = useAucStore.getState();
  const me = room.me;
  const doneCount = room.seats.filter(s => s.done).length;
  const [sent, setSent] = useState(false);
  useEffect(() => { if (room.phase === 'wait' || room.phase === 'go') setSent(false); }, [room.round, room.phase]);
  const shownFalse = me.falseStart && room.phase !== 'reveal';
  return (
    <div className="flex flex-col items-center text-center" style={{ padding: '10px 14px 16px', gap: 12 }} data-testid="auc-challenge">
      <p className="font-display font-black" style={{ fontSize: 18, margin: 0, color: C.gold }}>⚡ რაუნდი {room.round} / {room.rounds}</p>
      {room.phase === 'wait' && (
        <>
          <p className="font-display font-bold" style={{ fontSize: 15, margin: 0 }}><Pulse>✋ მზად იყავი…</Pulse></p>
          <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: 0 }}>ნუ დააჭერ ადრე — ჯარიმაა.</p>
          <button onClick={() => { if (canPlay) { setSent(true); void tap(); } }} disabled={!canPlay} data-testid="auc-early" aria-label="ადრე"
            className="rounded-full font-display font-black active:scale-95 transition-transform disabled:opacity-40" style={{ width: 170, height: 170, fontSize: 18, color: '#fff', background: 'radial-gradient(circle at 35% 30%, #5f6b7a, #2a3340)', border: '3px solid rgba(255,255,255,.3)' }}>
            {shownFalse ? '😅 ადრე!' : '…'}
          </button>
        </>
      )}
      {room.phase === 'go' && (
        <>
          <button onClick={() => { if (canPlay && !me.tapped) { setSent(true); void tap(); } }} disabled={!canPlay || me.tapped} data-testid="auc-now"
            className="rounded-full font-display font-black active:scale-95 transition-transform disabled:opacity-60" style={{ width: 200, height: 200, fontSize: 30, color: '#2a1204', background: 'radial-gradient(circle at 35% 30%, #fff3b0, #ffd24a 55%, #ff9f1c)', boxShadow: '0 0 40px rgba(255,210,74,.6)', border: '4px solid #fff' }}>
            {me.tapped ? (me.falseStart ? '😅' : `${me.myMs} ms`) : (canPlay ? 'ახლა!' : '👀')}
          </button>
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>{doneCount} / {room.seats.length} დააჭირა · {fmtSecs(left)} წმ</p>
        </>
      )}
      {room.phase === 'reveal' && (
        <>
          <p className="font-display font-bold" style={{ fontSize: 16, margin: 0 }}>რაუნდი დასრულდა 🏁</p>
          <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: 0 }}>ქულები ბოლოს ჩანს.{me.myMs !== null ? ` შენი დრო: ${me.myMs} ms` : ''}</p>
        </>
      )}
      {sent && room.phase === 'go' && !me.tapped && <p className="font-mono" style={{ fontSize: 11, color: C.mute }}>იგზავნება…</p>}
    </div>
  );
}

function Results({ room, meId }: { room: AucState; meId: string }) {
  const fin = room.final;
  if (!fin) return null;
  const ranked = [...fin.teams].sort((a, b) => b.points - a.points);
  const seatName = new Map(room.seats.map(s => [s.id, s.name]));
  // the awards: the best buy (most points for the coins), the dearest, the best catch of a bargain
  const bought = room.teams.flatMap(t => t.members.map(m => ({ ...m, captain: t.captainName })));
  const scored = bought.filter(b => b.price > 0).map(b => ({ ...b, pts: fin.points[b.id] ?? 0 }));
  const bestBuy = [...scored].sort((a, b) => (b.pts / b.price) - (a.pts / a.price) || b.pts - a.pts)[0];
  const dearest = [...bought].sort((a, b) => b.price - a.price)[0];
  return (
    <div className="flex flex-col" style={{ gap: 10 }} data-testid="auc-results">
      <Card tone="gold" style={{ textAlign: 'center', padding: '14px 10px' }}>
        <div style={{ fontSize: 44, animation: 'aucSpin 3s ease-in-out infinite' }}>🏆</div>
        <p className="font-display font-black" style={{ fontSize: 19, margin: 0, color: C.gold }}>{fin.winners.length > 1 ? 'გუნდები იმარჯვებენ!' : 'გუნდი იმარჯვებს!'}</p>
        <p className="font-mono" style={{ fontSize: 12, color: C.mute, margin: '4px 0 0' }}>{fin.winners.map(w => fin.teams.find(t => t.captain === w)?.captainName).filter(Boolean).join(' & ') || 'ქულები არ დაგროვდა'}</p>
      </Card>
      {ranked.map((t, i) => (
        <Card key={t.captain} tone={t.captain === meId || t.members.includes(seatName.get(meId) ?? '') ? 'me' : undefined} style={{ padding: '8px 10px' }}>
          <div className="flex items-center" style={{ gap: 8 }}>
            <span className="font-display font-black" style={{ fontSize: 17, width: 22, textAlign: 'center', color: i === 0 ? C.gold : C.mute }}>{i + 1}</span>
            <Who name={t.captainName} captain />
            <span className="flex-1" />
            <span className="font-display font-black" style={{ fontSize: 20, color: C.gold }}>{t.points}</span>
          </div>
          <p className="font-mono" style={{ fontSize: 11, color: C.mute, margin: '4px 0 0' }}>{[t.captainName, ...t.members].join(' · ')}</p>
        </Card>
      ))}
      <Label>ჯილდოები</Label>
      {bestBuy && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>🧠 საუკეთესო ყიდვა: <span style={{ color: C.gold }}>{bestBuy.name}</span> — {bestBuy.pts} ქულა {bestBuy.price}₾-ად</p></Card>}
      {dearest && dearest.price > 0 && <Card style={{ padding: '8px 10px' }}><p className="font-display font-bold" style={{ margin: 0, fontSize: 13.5 }}>💸 ყველაზე ძვირი: <span style={{ color: C.gold }}>{dearest.name}</span> — {dearest.price}₾</p></Card>}
    </div>
  );
}

export function RoomScreen({ onLeft, hidden }: { onLeft: () => void; hidden: boolean }) {
  const room = useAucStore(s => s.room);
  const stateAt = useAucStore(s => s.stateAt);
  const emotes = useAucStore(s => s.emotes);
  const nudgedBy = useAucStore(s => s.nudgedBy);
  const error = useAucStore(s => s.error);
  const { leaveRoom, start, rematch, emote, clearError, nudge, kick, transferHost, syncClock } = useAucStore.getState();
  const profile = useAuthStore(s => s.profile);
  const meId = myId();
  const amSpectator = isWatching(room, meId) || !!room?.amSpectator;
  const [exit, setExit] = useState(false);
  const [copied, setCopied] = useState(false);
  const [watchers, setWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);

  const { enabled: voiceOn } = useLiveKitGate();
  const lk = useLivekitRoomVoice({ roomId: room ? `auc_${room.id}` : null, identity: profile?.id ?? null, active: voiceOn && !!room, listenOnly: amSpectator });
  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: room?.spectators, myUserId: room?.myUserId, active: !!room });
  const status = room?.status;
  useEffect(() => { if (status === 'play') void syncClock(); }, [status, syncClock]);
  useEffect(() => { if (status === 'play' && !amSpectator && useGameDock.getState().minimized) useGameDock.getState().setMinimized(false); }, [status, amSpectator]);
  const leave = async () => { await leaveRoom(); onLeft(); };
  const shout = (e: string) => emote(e);

  if (!room) return null;
  const isHost = room.hostId === meId;
  const canPlay = !amSpectator;

  const eye = <WatchBadge count={room.spectators.length} onClick={() => setWatchers(true)} accent={ACCENT} />;
  const voiceBar = voiceOn ? <div style={{ padding: '0 12px 8px' }}><LiveKitVoiceBarView voice={lk} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div> : null;
  const pickPlayer = (p: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === room.hostId });
  const pickWatcher = (w: Watcher) => { setWatchers(false); setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false }); };

  if (hidden) {
    const text = wakeToast ?? (room.status === 'lobby' ? `ლობი · ${room.players.length}/${room.maxPlayers}` : room.status === 'results' ? 'შედეგი' : amSpectator ? '👁 უყურებ' : '● აუქციონი მიდის');
    return (
      <RoomPill icon="💰" status={text} tone={TONE} label="აუქციონთან დაბრუნება"
        mic={voiceOn && !amSpectator ? { on: lk.micEnabled, enabled: lk.connected && !lk.dead && !lk.forceMuted, toggle: lk.toggleMic } : null}
        onReturn={() => useGameDock.getState().setMinimized(false)} />
    );
  }

  const layer = (
    <>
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
    return withExit(
      <Shell title="ოთახი" sub={amSpectator ? 'უყურებ და უსმენ' : 'მოიწვიე მეგობრები კოდით'} onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        {amSpectator && <div style={{ padding: '0 12px 8px' }}><SpectatorBanner accent={ACCENT} /></div>}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <Lobby room={room} isHost={isHost} amSpectator={amSpectator} copied={copied} setCopied={setCopied} start={() => { void start(); }} error={error} clearError={clearError} />
        </div>
      </Shell>,
    );
  }

  if (room.status === 'results') {
    return withExit(
      <Shell title="შედეგი" sub="მაფიის აუქციონი" onClose={() => setExit(true)} back="door" right={<>{eye}</>}>
        {voiceBar}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="mx-auto w-full flex flex-col" style={{ maxWidth: 460, padding: '4px 16px 16px', gap: 12 }}>
            <Results room={room} meId={meId} />
            {!amSpectator && <EmoteDock onShout={shout} />}
            {amSpectator || !isHost ? <p className="font-mono text-center" style={{ fontSize: 12.5, color: C.mute, margin: 0 }}>ჰოსტი დაიწყებს ახალ მატჩს…</p> : <BigButton tone="sun" onClick={() => { void rematch(); }}>💰 ახალი აუქციონი</BigButton>}
            <BigButton tone="ghost" onClick={() => setExit(true)}>გასვლა</BigButton>
          </div>
        </div>
      </Shell>,
    );
  }

  const title = room.phase === 'intro' ? 'კაპიტნები' : room.phase === 'auction' ? 'აუქციონი' : room.phase === 'handout' ? 'ნაწილდება' : 'გამოწვევა';
  return withExit(
    <div className="flex flex-col h-full min-h-0" data-testid="auc-round">
      <div className="flex items-center flex-shrink-0" style={{ gap: 8, padding: 'calc(env(safe-area-inset-top, 0px) + 8px) 12px 4px' }}>
        <DoorButton onClick={() => setExit(true)} style={{ flexShrink: 0 }} />
        <div className="flex-1 min-w-0 text-center">
          <p className="font-display font-black" style={{ fontSize: 16, margin: 0, color: '#fff' }} data-testid="auc-title">💰 {title}</p>
          {room.phase !== 'intro' && room.phase !== 'auction' && room.phase !== 'handout' && <p className="font-mono" style={{ fontSize: 10.5, margin: 0, color: C.mute }}>რაუნდი {room.round} / {room.rounds}</p>}
        </div>
        {eye}
      </div>
      <Faces room={room} emotes={emotes} meId={meId} onPick={pickPlayer} />
      <div className="flex-1 min-h-0 overflow-y-auto">
        {room.phase === 'intro' && <Intro room={room} stateAt={stateAt} />}
        {room.phase === 'auction' && <Auction room={room} stateAt={stateAt} canPlay={canPlay} />}
        {room.phase === 'handout' && (
          <div className="flex flex-col items-center text-center" style={{ padding: 18, gap: 10 }}>
            <p className="font-display font-bold" style={{ fontSize: 15, margin: 0 }}>დაუბიდავი მოთამაშეები უფასოდ ნაწილდება 🎁</p>
            <div style={{ width: '100%' }}><Teams teams={room.teams} meTeam={room.me.team} /></div>
          </div>
        )}
        {(room.phase === 'wait' || room.phase === 'go' || room.phase === 'reveal') && <Challenge room={room} stateAt={stateAt} canPlay={canPlay} />}
        {canPlay && <div style={{ padding: '0 12px 16px' }}><EmoteDock onShout={shout} /></div>}
      </div>
    </div>,
  );
}
