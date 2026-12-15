import { useEffect, useRef, useState } from 'react';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { createPortal } from 'react-dom';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import { useCodenamesStore } from '@/store/codenamesStore';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { VoiceDisguiseButton } from '@/components/game/VoiceDisguiseButton';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { WatchBadge, WatchersSheet, SpectatorBanner, TableToasts, useTableToasts, type Watcher, TableName } from '@/components/ui/tableUi';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import type { CnColor, CnPublicPlayer } from '@/types/codenames';

/**
 * Codenames — 5×5 word grid, two teams, spymasters who alone see the colour
 * key give one-word clues; operatives tap words. Prop-less overlay (like UnoGame).
 *
 * A watcher sees exactly what an operative sees (the server never sends them the
 * key), hears the table and is never heard, and cannot touch anything.
 */
// `gen` is "…'s turn" (წითლების ჯერი), `erg` is "…won" (წითლებმა მოიგო): a name cannot just be given an ending.
const TEAM = [
  { name: 'წითლები', gen: 'წითლების', erg: 'წითლებმა', color: '#ff5d6c', bg: 'rgba(255,93,108,0.14)', border: 'rgba(255,93,108,0.6)', solid: '#c8324a' },
  { name: 'ლურჯები', gen: 'ლურჯების', erg: 'ლურჯებმა', color: '#4d9fff', bg: 'rgba(77,159,255,0.14)', border: 'rgba(77,159,255,0.6)', solid: '#2a6bd6' },
];
/** The game's own colour, for the door, the strip, the eye and the menus. */
const ACCENT = '#c084fc';
const TONE = toneOf(ACCENT);
// card face colour by CnColor: 0/1 teams, 2 neutral, 3 assassin
const CARD_MAP: Record<number, { bg: string; fg: string }> = {
  0: { bg: '#c8324a', fg: '#fff' }, 1: { bg: '#2a6bd6', fg: '#fff' }, 2: { bg: '#d8c9a0', fg: '#3a3020' }, 3: { bg: '#161616', fg: '#fff' },
};
function cardStyle(color: CnColor | null, revealed: boolean): React.CSSProperties {
  if (color === null) return { background: '#efe6d0', color: '#2a2318', borderColor: 'rgba(0,0,0,0.12)' };
  const m = CARD_MAP[color]!;
  if (revealed) return { background: m.bg, color: m.fg, borderColor: 'transparent', opacity: 0.96 };
  // Spymaster preview (not yet revealed): light card with a coloured ring.
  return { background: '#efe6d0', color: '#2a2318', borderColor: m.bg, boxShadow: `inset 0 0 0 3px ${m.bg}` };
}

export function CodenamesGame() {
  const profile = useAuthStore(s => s.profile);
  // Only what this screen draws is followed (the whole store would redraw it on every unrelated change); the actions never change.
  const match = useCodenamesStore(s => s.match);
  const minimized = useCodenamesStore(s => s.minimized);
  const nudgedBy = useCodenamesStore(s => s.nudgedBy);
  const error = useCodenamesStore(s => s.error);
  const {
    setMinimized, nudge, kick, transferHost,
    leaveMatch, switchTeam, toggleSpymaster, startMatch, giveClue, guess, pass, rematch, clearError,
  } = useCodenamesStore.getState();
  const [clueWord, setClueWord] = useState('');
  const [clueNum, setClueNum] = useState(2);
  const [showExit, setShowExit] = useState(false);
  const [showWatchers, setShowWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<MenuTarget | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const prevStatus = useRef<string>('');

  /*
   * Voice, the same as Lies and spyfall.
   *
   * Codenames is a game about a one-word clue and then an argument — the
   * spymaster says "ცა 2" and the team spends a minute working out which two,
   * out loud. Typing that is a different game.
   *
   * Declared BEFORE the `!match` early return (and before the minimized strip): hooks have to run in the same
   * order on every render, and the voice must stay on while the table is put aside.
   */
  const { enabled: livekitEnabled } = useLiveKitGate();
  const lkVoice = useLivekitRoomVoice({
    roomId: match?.id ? `codenames_${match.id}` : null,
    identity: profile?.id ?? null,
    active: livekitEnabled && !!match?.id && match?.status !== 'finished',
    // A watcher hears the table and is never heard: the server's token cannot publish either (codenamesVoiceRights).
    listenOnly: !!match?.amSpectator,
  });

  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: match?.spectators, myUserId: match?.myUserId, active: !!match });

  useEffect(() => {
    if (!match) return;
    if (match.status === 'play' && prevStatus.current === 'waiting') SFX.gameStart();
    if (match.status === 'finished' && prevStatus.current && prevStatus.current !== 'finished') SFX.gameOver();
    prevStatus.current = match.status;
  }, [match?.status]);

  if (!match) return null;
  const myId = match.myUserId;
  const amSpectator = match.amSpectator;
  const isHost = match.hostId === myId;
  const myTurn = !amSpectator && match.myTeam === match.turnTeam;
  const canGuess = match.status === 'play' && !!match.clue && myTurn && !match.amSpymaster;
  const canClue = match.status === 'play' && !match.clue && myTurn && match.amSpymaster;

  /*
   * Put aside: still at the table, still on its voice, the app is free. All that is left is the strip at the top
   * of every page — where the game stands, the microphone, and the way back.
   */
  if (minimized) {
    const status = wakeToast
      ?? (match.status === 'waiting' ? `ლობი · ${match.players.length}/${match.maxPlayers}`
        : match.status === 'finished' ? 'დასრულდა'
        : amSpectator ? '👁 უყურებ'
        : myTurn ? (canClue ? 'შენი მინიშნება' : 'შენი გუნდის ჯერი') : `${TEAM[match.turnTeam]!.gen} ჯერი`);
    return (
      <RoomPill icon="🔤" status={status} tone={TONE} label="Codenames-ში დაბრუნება"
        mic={livekitEnabled && !amSpectator ? { on: lkVoice.micEnabled, enabled: lkVoice.connected && !lkVoice.dead && !lkVoice.forceMuted, toggle: lkVoice.toggleMic } : null}
        onReturn={() => setMinimized(false)} />
    );
  }

  const submitClue = () => {
    const w = clueWord.trim();
    if (!w) return;
    giveClue(w, clueNum); SFX.click(); haptic('selection');
    setClueWord('');
  };
  const tapCard = (i: number) => { if (!canGuess) return; const c = match.board[i]; if (!c || c.revealed) return; guess(i); haptic('tap'); };

  /** Tapping a face or a name at the table opens this person's menu. */
  const pickPlayer = (p: CnPublicPlayer) =>
    setMenuFor({ userId: p.userId, nickname: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, isPlayer: true, isHost: p.userId === match.hostId });
  const pickWatcher = (w: Watcher) => {
    setShowWatchers(false);
    setMenuFor({ userId: w.userId, nickname: w.nickname, avatar: w.avatar, avatarUrl: w.avatarUrl, frame: w.frame, isPlayer: false, isHost: false });
  };

  /**
   * One team's people in play: small faces, tappable; the spymaster keeps their mark, the host their crown.
   * CALLED ({Roster({ t })}), never rendered as <Roster />: a function declared in this body is a new component type on
   * every draw, and React would rebuild its faces — taps included — each time.
   */
  const Roster = ({ t }: { t: 0 | 1 }) => (
    <div className="flex flex-wrap gap-1" style={{ justifyContent: t === 0 ? 'flex-start' : 'flex-end' }}>
      {match.players.filter(p => p.team === t).map(p => (
        <button key={p.userId} onClick={() => pickPlayer(p)} aria-label={p.nickname} className="relative active:scale-90 transition-transform"
          style={{ borderRadius: '50%', outline: p.userId === myId ? '2px solid #00e5ff' : 'none' }}>
          <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={24} dim={!p.connected} />
          {p.isSpymaster && <span className="absolute -bottom-1 -left-1" style={{ fontSize: 10, lineHeight: 1 }}>🕵️</span>}
          {p.userId === match.hostId && <span className="absolute -top-1 -right-1"><CrownIcon size={10} /></span>}
        </button>
      ))}
    </div>
  );

  const finishedText = match.dissolved
    ? (match.board.length === 0 ? 'ოთახი დაიხურა' : 'დასრულდა — გუნდს მოთამაშეები აღარ ჰყავს')
    : `${TEAM[match.winner ?? 0]!.erg} მოიგო!`;

  return createPortal(
    <div className="fixed inset-0 z-[500] flex flex-col select-none" style={{ background: '#0b0a14' }}
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      {/* Top bar: back is the door (stay with the voice on, or leave); the eye says who is watching. */}
      <div className="flex items-center justify-between px-4 pt-[calc(env(safe-area-inset-top,0px)+10px)] pb-2 flex-shrink-0" style={{ borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="flex items-center gap-2.5">
          <DoorButton onClick={() => setShowExit(true)} />
          <span className="text-[14px] font-display font-bold tracking-wide text-white">🕵️ Codenames</span>
        </div>
        <WatchBadge count={match.spectators.length} ids={[...match.players.map(p => p.userId), ...match.spectators.map(w => w.userId)]} onClick={() => setShowWatchers(true)} accent={ACCENT} />
      </div>

      {amSpectator && match.status !== 'finished' && <SpectatorBanner accent={ACCENT} />}

      {/* Voice — the bar, and the verified voice changer beside it. A watcher only listens: no changer. */}
      {livekitEnabled && match.status !== 'finished' && (
        <div className="px-3 pt-2 flex-shrink-0 flex flex-col gap-2">
          <LiveKitVoiceBarView voice={lkVoice} listenOnlyLabel="🎧 მხოლოდ მოსმენა" />
          {!amSpectator && <div className="flex flex-col items-start"><VoiceDisguiseButton /></div>}
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3">
        <div className="max-w-lg mx-auto">

          {/* ══ LOBBY ══ */}
          {match.status === 'waiting' && (
            <div className="pt-1">
              <p className="text-center text-4xl mb-2">🕵️</p>
              <button onClick={() => { try { navigator.clipboard?.writeText(match.code); } catch { /* ignore */ } }}
                className="font-mono font-bold text-3xl tracking-[0.3em] text-neon-cyan mb-4 mx-auto block">{match.code}</button>
              {/* A code only reaches whoever is already listening. A watcher has nobody to invite. */}
              {!amSpectator && <div className="flex justify-center mb-4"><GameInviteButton game="codenames" code={match.code} /></div>}
              <div className="flex gap-2 mb-3">
                {[0, 1].map(t => (
                  <div key={t} className="flex-1 rounded-xl p-3 min-w-0" style={{ background: TEAM[t]!.bg, border: `1px solid ${TEAM[t]!.border}` }}>
                    <p className="font-display font-bold text-sm mb-2 text-center" style={{ color: TEAM[t]!.color }}>{TEAM[t]!.name}</p>
                    <div className="space-y-1">
                      {match.players.filter(p => p.team === t).map(p => (
                        <button key={p.userId} onClick={() => pickPlayer(p)} className="w-full flex items-center justify-center gap-1.5 py-0.5 rounded-lg active:scale-[0.98] transition-transform min-w-0">
                          <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={22} dim={!p.connected} />
                          <span className="font-mono text-[12px] text-white/80 truncate">{p.isSpymaster ? '🕵️ ' : ''}<TableName userId={p.userId} name={p.nickname} /></span>
                          {p.userId === match.hostId && <CrownIcon size={12} />}
                          {p.userId === myId && <span aria-label="შენ" style={{ width: 6, height: 6, borderRadius: '50%', background: '#00e5ff', flexShrink: 0 }} />}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {!amSpectator && (
                <div className="flex gap-2 mb-2">
                  <button onClick={() => switchTeam()} className="flex-1 py-2.5 rounded-xl font-mono text-[13px] text-white/60" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>🔄 გუნდი</button>
                  <button onClick={() => toggleSpymaster()} className="flex-1 py-2.5 rounded-xl font-mono text-[13px]" style={{ border: '1px solid rgba(155,0,255,0.4)', color: '#c084fc' }}>🕵️ სპაიმასტერი</button>
                </div>
              )}
              <p className="text-center font-mono text-[12px] text-white/35 mb-4">თითო გუნდს სჭირდება 1 სპაიმასტერი + მინიმუმ 1 აგენტი</p>
              {isHost ? (
                <button onClick={() => startMatch()} className="w-full py-3 rounded-xl font-display font-bold text-sm text-white" style={{ background: 'linear-gradient(135deg,#ff5d6c,#4d9fff)' }}>თამაშის დაწყება</button>
              ) : <p className="text-center font-mono text-[13px] text-white/40">{amSpectator ? 'ჰოსტი დაიწყებს თამაშს…' : 'ჰოსტს ელოდები…'}</p>}
              {error && <p className="mt-3 text-center font-mono text-[12px] text-neon-red" onClick={clearError}>{error}</p>}
            </div>
          )}

          {/* ══ PLAY / FINISHED ══ */}
          {(match.status === 'play' || match.status === 'finished') && (
            <div>
              {/* Score + turn */}
              <div className="flex items-center justify-between mb-1 px-1">
                <span className="font-display font-bold text-lg" style={{ color: TEAM[0]!.color }}>{match.remaining[0]}</span>
                <div className="text-center">
                  {match.status === 'finished'
                    ? <span className="font-display font-bold text-sm" style={{ color: match.dissolved ? 'rgba(255,255,255,0.8)' : TEAM[match.winner ?? 0]!.color }}>{finishedText}</span>
                    : <span className="font-mono text-[13px]" style={{ color: TEAM[match.turnTeam]!.color }}>{TEAM[match.turnTeam]!.gen} ჯერი</span>}
                </div>
                <span className="font-display font-bold text-lg" style={{ color: TEAM[1]!.color }}>{match.remaining[1]}</span>
              </div>

              {/* Who is on each side — tap a face for the menu (wake up, hand over, remove, profile). */}
              {match.players.length > 0 && (
                <div className="flex items-start justify-between gap-3 mb-2 px-1">
                  {Roster({ t: 0 })}
                  {Roster({ t: 1 })}
                </div>
              )}

              {/* Clue banner */}
              {match.status === 'play' && (
                <div className="text-center mb-2 min-h-[28px]">
                  {match.clue
                    ? <span className="font-display font-bold text-base text-white">💡 {match.clue.word} · {match.clue.number} <span className="font-mono text-[12px] text-white/40">({match.guessesLeft} დარჩა)</span></span>
                    : <span className="font-mono text-[13px] text-white/40">{canClue ? 'მიეცი მინიშნება' : `${TEAM[match.turnTeam]!.gen} სპაიმასტერი ფიქრობს…`}</span>}
                </div>
              )}

              {/* 5×5 grid */}
              {match.board.length > 0 && (
                <div className="grid grid-cols-5 gap-1.5 mb-3">
                  {match.board.map((c, i) => (
                    <button key={i} onClick={() => tapCard(i)} disabled={!canGuess || c.revealed}
                      className="rounded-lg flex items-center justify-center text-center leading-tight px-0.5 transition-all active:scale-95"
                      style={{ aspectRatio: '1 / 1', border: '1px solid', fontSize: 'clamp(8px, 2.6vw, 13px)', fontWeight: 700, ...cardStyle(c.color, c.revealed) }}>
                      {c.revealed && c.color === 3 ? '💀' : c.word}
                    </button>
                  ))}
                </div>
              )}

              {/* Controls */}
              {match.status === 'play' && canClue && (
                <div className="flex gap-2 mb-2">
                  <input value={clueWord} onChange={e => setClueWord(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') submitClue(); }}
                    placeholder="მინიშნება (1 სიტყვა)" maxLength={24}
                    className="flex-1 px-3 py-2 rounded-xl font-mono text-[14px] text-white bg-white/5 border border-white/10 outline-none focus:border-neon-cyan/40" />
                  <select value={clueNum} onChange={e => setClueNum(Number(e.target.value))} className="px-2 rounded-xl bg-white/5 border border-white/10 text-white font-mono text-sm">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => <option key={n} value={n} style={{ background: '#161422' }}>{n}</option>)}
                  </select>
                  <button onClick={submitClue} className="px-4 rounded-xl font-mono text-neon-cyan" style={{ border: '1px solid rgba(0,229,255,0.35)' }}>➤</button>
                </div>
              )}
              {match.status === 'play' && canGuess && (
                <button onClick={() => pass()} className="w-full py-2.5 rounded-xl font-mono text-[13px] text-white/60 mb-2" style={{ border: '1px solid rgba(255,255,255,0.15)' }}>
                  ჯერის დასრულება →
                </button>
              )}
              {match.status === 'play' && amSpectator && (
                <p className="text-center font-mono text-[12px] text-white/30 mb-2">🎧 უყურებ — ფერებს მხოლოდ სპაიმასტერები ხედავენ</p>
              )}
              {match.status === 'play' && !amSpectator && !myTurn && (
                <p className="text-center font-mono text-[12px] text-white/30 mb-2">დაელოდე შენს ჯერს…</p>
              )}
              {match.status === 'play' && myTurn && match.amSpymaster && match.clue && (
                <p className="text-center font-mono text-[12px] text-white/30 mb-2">შენი აგენტები ცნობენ…</p>
              )}

              {match.status === 'finished' && match.assassinFired && <p className="text-center font-mono text-[13px] text-neon-red mt-2">💀 მკვლელი გაიხსნა!</p>}
              {match.status === 'finished' && (
                <div className="mt-4">
                  <GameResults title="Codenames" accent={ACCENT} mine={myId} isHost={isHost && !amSpectator} spectator={amSpectator} onRematch={() => rematch()} onLobby={() => { void toLobbyTable('cn', match.id); }} onExit={() => setShowExit(true)} shareTitle="Codenames · voidmafia.one" testId="cn-results"
                    rows={match.players.map(p => ({ userId: p.userId, name: p.nickname, avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame, place: !match.dissolved && (match.winner === null || match.winner === p.team) ? 1 : 2, extra: `${TEAM[p.team]!.gen}${p.isSpymaster ? ' · 🕵️' : ''}` }))} />
                </div>
              )}

              {/* Log */}
              {match.log.length > 0 && (
                <div className="mt-3 max-h-24 overflow-y-auto space-y-0.5 px-1">
                  {match.log.slice(-12).map((l, i) => (
                    <p key={i} className="font-mono text-[12px]" style={{ color: TEAM[l.team]!.color }}>
                      {l.kind === 'clue' ? '💡' : l.kind === 'guess' ? '•' : l.kind === 'pass' ? '↦' : ''} <span className="text-white/60">{l.text}</span>
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <RoomGuide game="cn" accent={ACCENT} spectator={amSpectator} phase={match.status === 'waiting' ? 'lobby' : match.status === 'finished' ? 'over' : 'playing'} />
      <TableDock prefix="cn" matchId={match.id} meId={myId} hostId={match.hostId} canModerate={!!match.canModerate} playing={match.status !== 'waiting' && match.status !== 'finished'} over={match.status === 'finished'} myTurn={canClue || canGuess} won={amSpectator || match.dissolved ? null : match.winner === match.myTeam} />
      {showWatchers && <WatchersSheet watchers={match.spectators} myId={myId} onPick={pickWatcher} onClose={() => setShowWatchers(false)} accent={ACCENT} />}

      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={ACCENT} />

      {showExit && (
        <ExitMenu tone={TONE} watching={amSpectator} onClose={() => setShowExit(false)}
          onStay={() => { setShowExit(false); setMinimized(true); }}
          onLeave={() => { setShowExit(false); void leaveMatch(); }} />
      )}

      {menuFor && (
        <PlayerMenu target={menuFor} onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} tone={TONE.ring}
          actions={{ nudge, kick, transferHost }}
          viewer={{ id: myId, isHost, canModerate: match.canModerate, isPlayer: !amSpectator }} />
      )}

      {/* The profile opens above the table: the app's own profile card sits beneath this overlay otherwise. */}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </div>,
    document.body,
  );
}
