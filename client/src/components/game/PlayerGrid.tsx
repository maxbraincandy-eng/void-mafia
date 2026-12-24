import { CentredRing } from '@/components/ui/OwnerRing';
import { useT } from '@/store/langStore';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import clsx from 'clsx';
import { PlayerPublic, Phase, RoleKey } from '@/types/index';
import { ModBadge } from '@/components/ui/ModBadge';
import { PlayerName } from '@/components/ui/PlayerName';

const ROLE_ICONS: Partial<Record<RoleKey, string>> = {
  citizen: '◈', sheriff: '✦', doctor: '+', bodyguard: '⬡',
  vigilante: '⚖', escort: '✿', spy: '◉', tracker: '◯',
  veteran: '★', mayor: '♔',
  mafia: '◆', don: '♛', arsonist: '△',
  maniac: '∞', jester: '✧', vampire: '🧛', werewolf: '🐺', santa: '🎅',
  cult_leader: '⛤', cultist: '◎',
};

const ROLE_CARD_IMAGES: Partial<Record<RoleKey, string>> = {
  citizen:     '/roles/citizen.png',
  sheriff:     '/roles/sheriff.png',
  doctor:      '/roles/doctor.png',
  cult_leader: '/roles/cult_leader.png',
  mafia:       '/roles/mafia.png',
  don:         '/roles/don.svg',
  maniac:      '/roles/maniac.svg',
  vampire:     '/roles/vampire.svg',
  werewolf:    '/roles/werewolf.svg',
  santa:       '/roles/santa.svg',
  jester:      '/roles/jester.svg',
  bodyguard:   '/roles/bodyguard.svg',
  spy:         '/roles/spy.svg',
  escort:      '/roles/escort.svg',
  vigilante:   '/roles/vigilante.svg',
  veteran:     '/roles/veteran.svg',
  tracker:     '/roles/tracker.svg',
  arsonist:    '/roles/arsonist.svg',
  mayor:       '/roles/mayor.svg',
  cultist:     '/roles/cultist.svg',
};

/** Voice state for the local player's tile (camera/mic). */
export interface TileVoice {
  /** socketId of every peer that is currently speaking */
  speakingSocketIds: Set<string>;
  /** local player socketId */
  localSocketId: string | null;
  inVoice: boolean;
  isMuted: boolean;
  cameraOn: boolean;
  isLocalSpeaking: boolean;
  localStream: MediaStream | null;
  /** remote video streams keyed by peer socketId */
  remoteStreams: Record<string, MediaStream>;
  /** explicit per-peer camera on/off signal (voice:camera) keyed by socketId */
  cameraPeers?: Record<string, boolean>;
  micLocked?: boolean;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onJoin: (withCamera?: boolean) => void;
}

interface Props {
  players: PlayerPublic[];
  phase: Phase;
  currentSpeakerId?: string | null;
  myPlayerId?: string | null;
  voteCounts?: Record<string, number>;
  selectedVoteId?: string | null;
  showRoles?: boolean;
  fillHeight?: boolean;
  voice?: TileVoice;
  /** IDs of faction teammates the viewer can identify (mafia, yakuza, cult) */
  allyIds?: Set<string>;
  /** IDs of players currently nominated for tribunal */
  nominatedIds?: Set<string>;
  /** IDs of players currently on trial defense */
  trialCandidateIds?: Set<string>;
  onSelect?: (p: PlayerPublic) => void;
  belowHero?: React.ReactNode;
  /** Desktop video-call layout: a plain seat-ordered grid (no speech hero). */
  gridMode?: boolean;
  /** Column count for gridMode (default 4 → 1-2-3-4 / 5-6-7-8 / …). */
  columns?: number;
}

const TEAM_ROLE_COLOR: Record<string, { bg: string; border: string; text: string }> = {
  mafia:   { bg: 'rgba(255,45,85,0.18)',  border: 'rgba(255,45,85,0.55)',  text: '#ff6677' },
  yakuza:  { bg: 'rgba(255,45,85,0.18)',  border: 'rgba(255,45,85,0.55)',  text: '#ff6677' },
  town:    { bg: 'rgba(0,229,255,0.12)',  border: 'rgba(0,229,255,0.45)',  text: '#00e5ff' },
  cult:    { bg: 'rgba(192,38,211,0.18)', border: 'rgba(192,38,211,0.55)', text: '#d946ef' },
  neutral: { bg: 'rgba(155,0,255,0.18)', border: 'rgba(155,0,255,0.50)',  text: '#c084fc' },
};

function RoleChip({ role, team }: { role: RoleKey; team: string | null }) {
  const c = TEAM_ROLE_COLOR[team ?? ''] ?? TEAM_ROLE_COLOR.town;
  const icon = ROLE_ICONS[role];
  const label = (useT().game.roles as Record<string, string>)[role] ?? role.replace(/_/g, ' ');
  return (
    <div
      className="flex items-center gap-1 px-2 py-1 rounded-lg font-mono font-bold text-[12px] tracking-widest uppercase"
      style={{
        background: `${c.bg}`,
        border: `1px solid ${c.border}`,
        color: c.text,
        textShadow: `0 0 10px ${c.text}80`,
        boxShadow: `0 0 8px ${c.border}40`,
        backdropFilter: 'blur(4px)',
      }}
    >
      {icon && (
        <span className="text-[12px] leading-none font-bold" style={{ color: c.text, textShadow: `0 0 8px ${c.text}` }}>
          {icon}
        </span>
      )}
      {label}
    </div>
  );
}

function OwnRoleChip({ role, team }: { role: RoleKey; team: string | null }) {
  const c = TEAM_ROLE_COLOR[team ?? ''] ?? TEAM_ROLE_COLOR.town;
  const icon = ROLE_ICONS[role];
  const label = (useT().game.roles as Record<string, string>)[role] ?? role.replace(/_/g, ' ');
  const imgSrc = ROLE_CARD_IMAGES[role];
  return (
    <div
      className="flex items-center gap-1.5 px-2 py-0.5 rounded-full font-mono font-bold text-[12px] tracking-widest uppercase"
      style={{
        background: `linear-gradient(135deg, ${c.bg}, rgba(0,0,0,0.55))`,
        border: `1px solid ${c.border}`,
        color: c.text,
        textShadow: `0 0 8px ${c.text}80`,
        boxShadow: `0 0 10px ${c.border}50, inset 0 1px 0 rgba(255,255,255,0.06)`,
        backdropFilter: 'blur(8px)',
      }}
    >
      {imgSrc
        ? <img src={imgSrc} alt="" aria-hidden className="w-4 h-[18px] object-cover rounded-sm flex-shrink-0" />
        : icon
          ? <span className="text-[12px] flex-shrink-0" style={{ color: c.text, textShadow: `0 0 6px ${c.text}` }}>{icon}</span>
          : null}
      <span>{label}</span>
    </div>
  );
}

function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map(w => w[0]?.toUpperCase() ?? '')
    .slice(0, 2)
    .join('') || '?';
}

/**
 * Reactively tracks whether a stream has a live video track.
 *
 * `signal` is the peer's explicit camera on/off state (voice:camera event):
 *  - false → camera is off, hide regardless of any lingering track state
 *  - true  → camera is on; show as soon as a non-ended video track exists
 *            (don't wait for the fragile `muted→unmuted` flip)
 *  - undefined → no signal known; fall back to the track-mute heuristic
 */
function useHasLiveVideo(stream: MediaStream | null, signal?: boolean): boolean {
  const compute = () => {
    if (!stream || signal === false) return false;
    if (signal === true) return stream.getVideoTracks().some(t => t.readyState !== 'ended');
    return stream.getVideoTracks().some(t => t.readyState !== 'ended' && !t.muted);
  };
  const [has, setHas] = useState(compute);
  useEffect(() => {
    if (!stream || signal === false) { setHas(false); return; }
    const check = () => setHas(compute());

    // Track which tracks we've attached listeners to for proper cleanup
    const listenedTracks = new Set<MediaStreamTrack>();

    const attachTrack = (t: MediaStreamTrack) => {
      if (t.kind !== 'video' || listenedTracks.has(t)) return;
      listenedTracks.add(t);
      t.addEventListener('ended', check);
      t.addEventListener('mute', check);
      t.addEventListener('unmute', check);
    };

    // When a new track is added dynamically (camera renegotiation), register
    // unmute/mute/ended listeners on it — the track arrives muted until ICE
    // delivers the first media packet, so we must listen for unmute.
    const onAddTrack = (ev: MediaStreamTrackEvent) => { attachTrack(ev.track); check(); };
    const onRemoveTrack = () => check();

    check();
    stream.getVideoTracks().forEach(attachTrack);
    stream.addEventListener('addtrack', onAddTrack);
    stream.addEventListener('removetrack', onRemoveTrack);

    return () => {
      stream.removeEventListener('addtrack', onAddTrack);
      stream.removeEventListener('removetrack', onRemoveTrack);
      listenedTracks.forEach(t => {
        t.removeEventListener('ended', check);
        t.removeEventListener('mute', check);
        t.removeEventListener('unmute', check);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stream, signal]);
  return has;
}

/** Live <video> element bound to the local MediaStream. */
function LocalVideo({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream;
    return () => { if (ref.current) ref.current.srcObject = null; };
  }, [stream]);
  return (
    <video
      ref={ref}
      autoPlay
      muted
      playsInline
      className="absolute inset-0 w-full h-full object-cover"
      style={{ transform: 'scaleX(-1)' }}
    />
  );
}

/** Live <video> element bound to a remote peer's MediaStream. */
function RemoteVideo({ stream, signal }: { stream: MediaStream; signal?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const hasLive = useHasLiveVideo(stream, signal);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = hasLive ? stream : null;
  }, [stream, hasLive]);
  if (!hasLive) return null;
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      className="absolute inset-0 w-full h-full object-cover"
    />
  );
}

function SpeakerHero({ player, isMe, isAlly, speakerIndex, totalSpeakers, voice }: {
  player: PlayerPublic;
  isMe: boolean;
  isAlly?: boolean;
  speakerIndex: number;
  totalSpeakers: number;
  voice?: TileVoice;
}) {
  const t = useT();
  const initials = initialsOf(player.name);
  const isSpeaking = isMe
    ? (voice?.isLocalSpeaking && !voice?.isMuted)
    : (voice?.speakingSocketIds.has(player.socketId) ?? false);
  const showLocalVideo = isMe && voice?.inVoice && voice.cameraOn && !!voice.localStream;
  const remoteStream = !isMe ? (voice?.remoteStreams?.[player.socketId] ?? null) : null;
  const camSignal = !isMe ? voice?.cameraPeers?.[player.socketId] : undefined;
  const hasRemoteVideo = useHasLiveVideo(remoteStream, camSignal);

  return (
    <motion.div
      key={player.id}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      transition={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }}
      className="flex flex-col items-center py-4 gap-4 px-3 w-full"
    >
      {/* Progress dots */}
      <div className="flex items-center gap-1.5">
        {Array.from({ length: totalSpeakers }).map((_, i) => (
          <div
            key={i}
            className={clsx(
              'rounded-full transition-all duration-300',
              i < speakerIndex
                ? 'w-1.5 h-1.5 bg-white/20'
                : i === speakerIndex
                  ? 'w-3 h-1.5 bg-neon-cyan shadow-[0_0_6px_rgba(0,229,255,0.8)]'
                  : 'w-1.5 h-1.5 bg-white/10',
            )}
          />
        ))}
      </div>

      {/* Speaker card */}
      <motion.div
        className="relative w-full rounded-2xl overflow-hidden"
        style={{
          maxWidth: '360px',
          aspectRatio: '4/3',
          border: isSpeaking
            ? '2px solid rgba(0,255,136,0.7)'
            : '2px solid rgba(0,229,255,0.35)',
          boxShadow: isSpeaking
            ? '0 0 28px rgba(0,255,136,0.25), 0 8px 32px rgba(0,0,0,0.6)'
            : '0 0 24px rgba(0,229,255,0.12), 0 8px 32px rgba(0,0,0,0.6)',
          background: 'rgba(4,2,16,0.97)',
          transition: 'border-color 0.2s, box-shadow 0.2s',
        }}
      >
        {/* Video or avatar fill */}
        <div className="absolute inset-0">
          {showLocalVideo ? (
            <LocalVideo stream={voice!.localStream!} />
          ) : (remoteStream && hasRemoteVideo) ? (
            <RemoteVideo stream={remoteStream} signal={camSignal} />
          ) : (
            <div
              className="absolute inset-0 flex items-center justify-center"
              style={{
                background: isMe
                  ? 'linear-gradient(150deg, rgba(40,0,70,0.55) 0%, rgba(5,2,20,0.95) 70%)'
                  : 'linear-gradient(150deg, rgba(0,30,50,0.45) 0%, rgba(2,5,16,0.95) 70%)',
              }}
            >
              {player.avatarUrl ? (
                <motion.div
                  animate={{ scale: [1, 1.02, 1] }}
                  transition={{ repeat: Infinity, duration: 2.5, ease: 'easeInOut' }}
                  className="rounded-full overflow-hidden"
                  style={{
                    width: 88, height: 88,
                    border: '2px solid rgba(0,229,255,0.3)',
                    boxShadow: '0 0 30px rgba(0,229,255,0.18)',
                  }}
                >
                  <img src={player.avatarUrl} alt={player.name} className="w-full h-full object-cover" />
                </motion.div>
              ) : (
                <motion.div
                  animate={{ scale: [1, 1.04, 1] }}
                  transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
                  className="rounded-full flex items-center justify-center font-display font-bold"
                  style={{
                    width: 88, height: 88, fontSize: 34,
                    background: 'linear-gradient(135deg, rgba(155,0,255,0.4) 0%, rgba(0,229,255,0.25) 100%)',
                    border: '2px solid rgba(0,229,255,0.3)',
                    color: '#00e5ff',
                    boxShadow: '0 0 30px rgba(0,229,255,0.18)',
                  }}
                >
                  {player.avatar || initials}
                </motion.div>
              )}
              <CentredRing pid={player.profileId} src={player.avatarUrl} width={88} />
            </div>
          )}
        </div>

        {/* Speaking pulse overlay */}
        {isSpeaking && (
          <motion.div
            className="absolute inset-0 pointer-events-none rounded-2xl"
            animate={{ opacity: [0.05, 0.13, 0.05] }}
            transition={{ repeat: Infinity, duration: 0.75, ease: 'easeInOut' }}
            style={{ background: 'rgba(0,255,136,0.35)' }}
          />
        )}

        {/* Top gradient: seat + name + "you" badge */}
        <div
          className="absolute top-0 left-0 right-0 px-3 pt-2.5 pb-10 pointer-events-none"
          style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.78) 0%, transparent 100%)' }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="flex-shrink-0 w-[18px] h-[18px] rounded-full flex items-center justify-center text-[12px] font-mono font-bold"
              style={{ background: 'rgba(0,229,255,0.22)', color: '#00e5ff' }}
            >
              {player.seat}
            </span>
            <span className="font-display font-bold text-white text-sm leading-tight truncate flex-1">
              <PlayerName profileId={player.profileId} name={player.name} />
            </span>
            {isMe && (
              <span
                className="flex-shrink-0 text-[12px] font-display font-bold tracking-wider uppercase px-1.5 py-0.5 rounded-full"
                style={{ background: 'rgba(155,0,255,0.3)', border: '1px solid rgba(155,0,255,0.5)', color: '#c084fc' }}
              >
                you
              </span>
            )}
          </div>
        </div>

        {/* Role chip — bottom-right corner (own role always; ally role when team is visible) */}
        {(isMe || isAlly) && player.role && (
          <div className="absolute bottom-2.5 right-2.5 pointer-events-none z-10">
            <RoleChip role={player.role} team={player.team} />
          </div>
        )}

        {/* Bottom gradient: controls (me) or status (remote) */}
        <div
          className="absolute bottom-0 left-0 right-0 px-3 pb-2.5 pt-10"
          style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.82) 0%, transparent 100%)' }}
          onClick={e => e.stopPropagation()}
        >
          {isMe && voice?.inVoice ? (
            <div className="flex items-center gap-2">
              <button
                onClick={voice.onToggleMute}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold active:scale-90 transition-all"
                style={voice.isMuted
                  ? { background: 'rgba(255,45,85,0.22)', border: '1px solid rgba(255,45,85,0.55)', color: '#ff6677' }
                  : { background: 'rgba(0,255,136,0.16)', border: '1px solid rgba(0,255,136,0.5)', color: '#00ff88' }}
              >
                <span>{voice.isMuted ? '🔇' : '🎙'}</span>
                <span>{voice.isMuted ? 'muted' : 'mic on'}</span>
              </button>
              <button
                onClick={voice.onToggleCamera}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold active:scale-90 transition-all"
                style={voice.cameraOn
                  ? { background: 'rgba(0,229,255,0.16)', border: '1px solid rgba(0,229,255,0.5)', color: '#00e5ff' }
                  : { background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.18)', color: 'rgba(255,255,255,0.5)' }}
              >
                <span>{voice.cameraOn ? '📹' : '📷'}</span>
                <span>{voice.cameraOn ? 'cam on' : 'camera'}</span>
              </button>
            </div>
          ) : isMe && !voice?.inVoice ? (
            <button
              onClick={() => voice?.onJoin()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-bold active:scale-90 transition-all"
              style={{ background: 'rgba(0,229,255,0.12)', border: '1px solid rgba(0,229,255,0.38)', color: '#00e5ff' }}
            >
              <span>🎙</span><span>Join Voice</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <div
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-mono"
                style={{ background: 'rgba(0,0,0,0.45)', border: '1px solid rgba(255,255,255,0.1)' }}
              >
                <span>{hasRemoteVideo ? '📹' : '📷'}</span>
                <span style={{ color: hasRemoteVideo ? '#00e5ff' : 'rgba(255,255,255,0.3)' }}>
                  {hasRemoteVideo ? t.mafia.camOn : t.mafia.camOff}
                </span>
              </div>
              {isSpeaking && (
                <div
                  className="flex items-center gap-1 px-2 py-1 rounded-lg text-[12px] font-mono animate-pulse"
                  style={{ background: 'rgba(0,255,136,0.1)', border: '1px solid rgba(0,255,136,0.4)', color: '#00ff88' }}
                >
                  🔊
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      {/* Label below card */}
      <div className="text-center space-y-0.5">
        <p className="text-xs font-mono uppercase tracking-widest" style={{ color: isMe ? '#a78bfa' : '#00e5ff', opacity: 0.75 }}>
          {isMe ? `🎤 ${t.mafia.yourTurnSpeak}` : `🎤 ${t.mafia.speakingNow}`}
        </p>
        <p className="text-[12px] font-mono text-white/25">{speakerIndex + 1} / {totalSpeakers}</p>
      </div>
    </motion.div>
  );
}

function PlayerCard({
  player,
  isMe,
  isSpeaker,
  voteCount,
  isSelected,
  showRole,
  phase,
  totalAlive,
  fillHeight,
  voice,
  isAlly,
  isNominated,
  isOnTrial,
  onClick,
}: {
  player: PlayerPublic;
  isMe: boolean;
  isSpeaker: boolean;
  voteCount: number;
  isSelected: boolean;
  showRole?: boolean;
  phase?: Phase;
  totalAlive?: number;
  fillHeight?: boolean;
  voice?: TileVoice;
  isAlly?: boolean;
  isNominated?: boolean;
  isOnTrial?: boolean;
  onClick: () => void;
}) {
  const t = useT();
  const dead = !player.isAlive && !player.isSpectator;
  const isDisconnected = !dead && player.isConnected === false;
  const isVoting = phase === 'voting';
  const majorityVotes = totalAlive ? Math.ceil(totalAlive / 2) : 1;
  const voteBarPct = isVoting && voteCount > 0 ? Math.min(100, (voteCount / majorityVotes) * 100) : 0;

  // Voice state for this specific tile
  const peerSpeaking = voice?.speakingSocketIds.has(player.socketId) ?? false;
  const isVoiceSpeaking = isMe ? (voice?.isLocalSpeaking && !voice?.isMuted) : peerSpeaking;
  const showLocalVideo = isMe && voice?.inVoice && voice.cameraOn && !!voice.localStream;
  const remoteStream = !isMe ? (voice?.remoteStreams?.[player.socketId] ?? null) : null;
  const camSignal = !isMe ? voice?.cameraPeers?.[player.socketId] : undefined;
  const hasRemoteVideo = useHasLiveVideo(remoteStream, camSignal);
  // The local player can control their own mic/cam once they're in voice
  const showLocalControls = isMe && !dead;
  const initials = initialsOf(player.name);

  // Role to display: own tile always, ally tiles when server exposes their role, or spectator/game-over reveal
  // Don't show role for dead players unless showRole (spectator/game_over) is true
  const tileRole = (isMe || showRole || isAlly) && (player.isAlive || showRole) ? player.role : null;

  return (
    <motion.button
      layout
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      className={clsx(
        'relative w-full rounded-2xl border overflow-hidden text-left transition-all duration-200',
        fillHeight ? 'h-full' : 'aspect-[3/4]',
        dead
          ? 'border-white/8 opacity-50 grayscale pointer-events-none'
          : isSelected
            ? 'border-neon-red/70 shadow-[0_0_18px_rgba(255,45,85,0.3)]'
            : isVoiceSpeaking
              ? 'border-neon-green/70 shadow-[0_0_16px_rgba(0,255,136,0.35)]'
              : isSpeaker
                ? 'border-neon-cyan/70 shadow-[0_0_18px_rgba(0,229,255,0.25)]'
                : isOnTrial
                  ? 'border-yellow-400/70 shadow-[0_0_18px_rgba(250,204,21,0.28)]'
                  : isNominated
                    ? 'border-fuchsia-500/70 shadow-[0_0_16px_rgba(217,70,239,0.3)]'
                    : isDisconnected
                      ? 'border-white/10 opacity-60'
                      : isMe
                        ? 'border-neon-purple/50'
                        : isAlly
                          ? 'border-neon-red/50 shadow-[0_0_12px_rgba(255,45,85,0.18)]'
                          : 'border-neon-green/25 hover:border-neon-green/50',
      )}
    >
      {/* ── Speaking pulse overlay ── */}
      {isVoiceSpeaking && (
        <motion.div
          className="absolute inset-0 rounded-2xl pointer-events-none z-20"
          animate={{ opacity: [0, 0.6, 0] }}
          transition={{ repeat: Infinity, duration: 0.95, ease: 'easeInOut' }}
          style={{ boxShadow: 'inset 0 0 0 2px rgba(0,255,136,0.7)' }}
        />
      )}

      {/* ── Nominated top accent ── */}
      {isNominated && !dead && (
        <div className="absolute top-0 left-0 right-0 h-[2px] z-20 pointer-events-none"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(217,70,239,0.9), transparent)' }} />
      )}

      {/* ── On trial top accent ── */}
      {isOnTrial && !dead && (
        <div className="absolute top-0 left-0 right-0 h-[2px] z-20 pointer-events-none"
          style={{ background: 'linear-gradient(90deg, transparent, rgba(250,204,21,0.9), transparent)' }} />
      )}

      {/* ── Disconnected badge ── */}
      {isDisconnected && (
        <div className="absolute top-1 left-0 right-0 flex justify-center z-20 pointer-events-none">
          <span className="text-[7px] font-mono tracking-widest uppercase animate-pulse px-1.5 py-0.5 rounded"
            style={{ color: 'rgba(255,255,255,0.3)', background: 'rgba(0,0,0,0.5)' }}>
            offline
          </span>
        </div>
      )}

      {/* ── Main area: local video, remote video, or avatar/initials ── */}
      <div className="absolute inset-0">
        {showLocalVideo ? (
          <LocalVideo stream={voice!.localStream!} />
        ) : hasRemoteVideo ? (
          <RemoteVideo stream={remoteStream!} signal={camSignal} />
        ) : (
          <div
            className="absolute inset-0 flex items-center justify-center"
            style={{
              background: dead
                ? 'linear-gradient(160deg, rgba(4,2,8,0.95) 0%, rgba(2,1,5,0.98) 100%)'
                : isAlly && !dead
                  ? 'linear-gradient(150deg, rgba(80,0,15,0.7) 0%, rgba(8,2,12,0.95) 65%)'
                  : isMe
                    ? 'linear-gradient(150deg, rgba(55,0,90,0.65) 0%, rgba(5,2,20,0.95) 65%)'
                    : 'linear-gradient(150deg, rgba(0,20,35,0.5) 0%, rgba(2,5,14,0.95) 65%)',
            }}
          >
            {/* Role card art — own tile only */}
            {isMe && !dead && player.role && ROLE_CARD_IMAGES[player.role] && (
              <img
                src={ROLE_CARD_IMAGES[player.role]!}
                alt=""
                aria-hidden
                className="absolute inset-0 w-full h-full object-cover"
                style={{ opacity: 0.28, filter: 'saturate(0.8)' }}
                draggable={false}
              />
            )}

            {dead ? (
              /* Eliminated overlay */
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 z-10">
                <div className="relative flex items-center justify-center">
                  <div className="absolute w-8 h-[1.5px] rotate-45" style={{ background: 'rgba(255,255,255,0.15)' }} />
                  <div className="absolute w-8 h-[1.5px] -rotate-45" style={{ background: 'rgba(255,255,255,0.15)' }} />
                </div>
                <span className="text-[7px] font-mono uppercase tracking-[0.25em] mt-4" style={{ color: 'rgba(255,255,255,0.15)' }}>
                  eliminated
                </span>
              </div>
            ) : player.avatarUrl ? (
              <div
                className="relative z-10 rounded-full overflow-hidden"
                style={{
                  width: 'clamp(44px, 28%, 72px)',
                  aspectRatio: '1',
                  border: isMe ? '2px solid rgba(155,0,255,0.45)' : isAlly ? '2px solid rgba(255,45,85,0.45)' : '2px solid rgba(0,229,255,0.22)',
                  boxShadow: isMe ? '0 0 12px rgba(155,0,255,0.3)' : isAlly ? '0 0 12px rgba(255,45,85,0.25)' : 'none',
                }}
              >
                <img src={player.avatarUrl} alt={player.name} className="w-full h-full object-cover" />
              </div>
            ) : (
              <div
                className="relative z-10 rounded-full flex items-center justify-center font-display font-bold"
                style={{
                  width: 'clamp(44px, 28%, 72px)',
                  aspectRatio: '1',
                  fontSize: 'clamp(18px, 9vw, 30px)',
                  background: isMe
                    ? 'linear-gradient(135deg, rgba(155,0,255,0.45) 0%, rgba(100,0,200,0.3) 100%)'
                    : isAlly
                      ? 'linear-gradient(135deg, rgba(255,45,85,0.35) 0%, rgba(180,0,50,0.2) 100%)'
                      : 'linear-gradient(135deg, rgba(0,80,120,0.4) 0%, rgba(0,229,255,0.15) 100%)',
                  border: isMe ? '2px solid rgba(155,0,255,0.5)' : isAlly ? '2px solid rgba(255,45,85,0.45)' : '2px solid rgba(0,229,255,0.22)',
                  color: isMe ? '#c084fc' : isAlly ? '#ff6677' : '#00e5ff',
                  boxShadow: isMe ? '0 0 14px rgba(155,0,255,0.3)' : isAlly ? '0 0 14px rgba(255,45,85,0.25)' : 'none',
                }}
              >
                {player.avatar || initials}
              </div>
            )}
            {!dead && <CentredRing pid={player.profileId} src={player.avatarUrl} width="clamp(44px, 28%, 72px)" />}
          </div>
        )}
      </div>

      {/* ── Top scrim + name/role row ── */}
      <div
        className="absolute top-0 left-0 right-0 px-2 pt-1.5 pb-3 pointer-events-none"
        style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0.7) 0%, transparent 100%)' }}
      >
        <div className="flex items-center gap-1 min-w-0">
          {/* Seat */}
          <span
            className="flex-shrink-0 min-w-[16px] h-[16px] px-1 rounded-full flex items-center justify-center text-[12px] font-mono font-bold"
            style={isMe
              ? { background: 'rgba(155,0,255,0.3)', color: 'rgba(205,150,255,0.98)' }
              : { background: 'rgba(255,255,255,0.15)', color: 'rgba(255,255,255,0.6)' }}
          >
            {player.seat}
          </span>
          {/* Name */}
          <span className={clsx(
            'text-xs font-bold truncate flex-1 leading-tight',
            isMe ? '' : 'text-white',
          )} style={isMe ? { color: 'rgba(210,150,255,0.98)' } : undefined}>
            {player.name}
          </span>
          {player.isModerator && player.moderatorLevel && (
            <ModBadge level={player.moderatorLevel} size="xs" />
          )}
          {player.isSpectator && <span className="text-[12px] flex-shrink-0">👁</span>}
          {isAlly && !dead && (
            <span
              className="flex-shrink-0 text-[12px] font-mono font-bold px-1 py-0.5 rounded"
              style={{ background: 'rgba(255,45,85,0.25)', color: 'rgba(255,100,120,0.95)', border: '1px solid rgba(255,45,85,0.4)' }}
            >
              ally
            </span>
          )}
        </div>

      </div>

      {/* ── Vote count badge — top-right ── */}
      {voteCount > 0 && (
        <div className="absolute top-1.5 right-1.5 min-w-[18px] h-[18px] rounded-full bg-neon-red flex items-center justify-center px-1 shadow-[0_0_8px_rgba(255,45,85,0.6)] z-10">
          <span className="text-[12px] font-bold text-white">{voteCount}</span>
        </div>
      )}

      {/* ── Voice controls bar — own tile ── */}
      {showLocalControls && (
        <div className="absolute bottom-0 left-0 right-0 z-10"
          onClick={e => e.stopPropagation()}>
          {voice?.inVoice ? (
            /* In voice: mic + camera toggles */
            <div
              className="flex items-center justify-center gap-1.5 px-2 py-1"
              style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.85) 0%, transparent 100%)' }}
            >
              <button
                onClick={e => { e.stopPropagation(); if (!voice.micLocked) voice.onToggleMute(); }}
                className="w-8 h-7 rounded-lg flex items-center justify-center text-base active:scale-90 transition-all"
                style={voice.micLocked
                  ? { background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)', color: 'rgba(255,255,255,0.3)' }
                  : voice.isMuted
                    ? { background: 'rgba(255,45,85,0.2)', border: '1px solid rgba(255,45,85,0.55)', color: '#ff6677' }
                    : { background: 'rgba(0,255,136,0.15)', border: '1px solid rgba(0,255,136,0.45)', color: '#00ff88' }}
                title={voice.micLocked ? t.mafia.micLocked : voice.isMuted ? t.mafia.unmute : t.mafia.mute}
              >
                {voice.micLocked ? '🔒' : voice.isMuted ? '🔇' : '🎙'}
              </button>
              <button
                onClick={e => { e.stopPropagation(); voice.onToggleCamera(); }}
                className="w-8 h-7 rounded-lg flex items-center justify-center text-base active:scale-90 transition-all"
                style={voice.cameraOn
                  ? { background: 'rgba(0,229,255,0.15)', border: '1px solid rgba(0,229,255,0.45)', color: '#00e5ff' }
                  : { background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.2)', color: 'rgba(255,255,255,0.55)' }}
                title={voice.cameraOn ? t.mafia.camOff : t.mafia.camOn}
              >
                {voice.cameraOn ? '📹' : '📷'}
              </button>
            </div>
          ) : (
            /* Not in voice: join options */
            <div
              className="flex items-center justify-center gap-1.5 px-2 py-1"
              style={{ background: 'linear-gradient(0deg, rgba(0,0,0,0.85) 0%, transparent 100%)' }}
            >
              <button
                onClick={e => { e.stopPropagation(); voice?.onJoin(); }}
                className="w-8 h-7 rounded-lg flex items-center justify-center text-base active:scale-90 transition-all"
                style={{ background: 'rgba(0,229,255,0.12)', border: '1px solid rgba(0,229,255,0.4)', color: '#00e5ff' }}
                title="Join voice"
              >
                🎙
              </button>
              <button
                onClick={e => { e.stopPropagation(); voice?.onJoin(true); }}
                className="w-8 h-7 rounded-lg flex items-center justify-center text-base active:scale-90 transition-all"
                style={{ background: 'rgba(155,0,255,0.12)', border: '1px solid rgba(155,0,255,0.35)', color: 'rgba(205,150,255,0.9)' }}
                title="Join with camera"
              >
                📷
              </button>
            </div>
          )}
        </div>
      )}

      {/* Own role — above voice controls, centered */}
      {isMe && !dead && player.role && (
        <div className="absolute bottom-12 left-0 right-0 flex justify-center z-20 pointer-events-none px-2">
          <OwnRoleChip role={player.role as RoleKey} team={player.team} />
        </div>
      )}
      {/* Ally/spectator role chip — bottom right */}
      {!isMe && tileRole && (
        <div className="absolute bottom-7 right-1.5 z-10">
          <RoleChip role={tileRole} team={player.team} />
        </div>
      )}

      {/* ── Remote speaking indicator ── */}
      {!showLocalControls && isVoiceSpeaking && (
        <div className="absolute bottom-1.5 right-1.5 z-10">
          <span className="flex items-center justify-center w-6 h-6 rounded-full text-[11px]"
            style={{ background: 'rgba(0,255,136,0.2)', border: '1px solid rgba(0,255,136,0.55)', boxShadow: '0 0 8px rgba(0,255,136,0.4)' }}>
            🔊
          </span>
        </div>
      )}

      {/* ── Speaking indicator (tribunal) ── */}
      {isSpeaker && (
        <div className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/55 z-10">
          <span className="text-[12px] font-mono text-neon-cyan animate-pulse">▶ floor</span>
        </div>
      )}

      {/* ── Vote progress bar at very bottom ── */}
      {isVoting && voteBarPct > 0 && (
        <div className="absolute bottom-0 left-0 right-0 h-[3px] bg-white/5 z-10">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${voteBarPct}%` }}
            transition={{ duration: 0.4, ease: 'easeOut' }}
            className={clsx('h-full', voteBarPct >= 100 ? 'bg-neon-red shadow-[0_0_8px_rgba(255,45,85,0.9)]' : 'bg-neon-red/60')}
          />
        </div>
      )}
    </motion.button>
  );
}

// ── Desktop video wall ──────────────────────────────────────────────────────
// Measures its own box and lays the tiles out as the LARGEST possible SQUARE
// grid that fits — the same "gallery" math Zoom/Meet use. Tiles stay 1:1 and
// the whole set is centered so it fills the stage without lopsided empty rows.
const WALL_GAP = 8;

function VideoWall({
  count,
  fallbackCols,
  children,
}: {
  count: number;
  fallbackCols: number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [dims, setDims] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setDims({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const cols = useMemo(() => {
    if (!dims.w || !dims.h || count === 0) {
      return Math.max(1, Math.min(count || 1, fallbackCols));
    }
    // Pick the column count whose square tiles are the biggest.
    let best = { c: 1, size: 0 };
    for (let c = 1; c <= count; c++) {
      const r = Math.ceil(count / c);
      const tileW = (dims.w - WALL_GAP * (c - 1)) / c;
      const tileH = (dims.h - WALL_GAP * (r - 1)) / r;
      const size = Math.min(tileW, tileH); // square side is limited by the smaller axis
      if (size > best.size) best = { c, size };
    }
    return best.c;
  }, [dims.w, dims.h, count, fallbackCols]);

  const rows = Math.max(1, Math.ceil(count / cols));
  const tile = Math.floor(
    Math.min(
      (dims.w - WALL_GAP * (cols - 1)) / cols,
      (dims.h - WALL_GAP * (rows - 1)) / rows,
    ),
  );

  return (
    <div ref={ref} className="w-full h-full flex items-center justify-center overflow-hidden">
      <div
        className="grid"
        style={{
          gap: `${WALL_GAP}px`,
          gridTemplateColumns: `repeat(${cols}, ${tile > 0 ? `${tile}px` : 'minmax(0, 1fr)'})`,
          gridAutoRows: tile > 0 ? `${tile}px` : 'minmax(0, 1fr)',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function PlayerGrid({
  players,
  phase,
  currentSpeakerId,
  myPlayerId,
  voteCounts = {},
  selectedVoteId,
  showRoles,
  fillHeight,
  voice,
  allyIds,
  nominatedIds,
  trialCandidateIds,
  onSelect,
  belowHero,
  gridMode,
  columns = 4,
}: Props) {
  const isSpeechPhase = phase === 'speech';
  const alivePlayers = players.filter(p => p.isAlive && !p.isSpectator);
  const totalAlive = alivePlayers.length;
  const numRows = Math.ceil(players.length / 2);

  // ── Desktop video wall: seat-ordered SQUARE tiles that fill the stage ──
  if (gridMode) {
    const ordered = [...players].sort((a, b) => (a.seat ?? 0) - (b.seat ?? 0));
    return (
      <VideoWall count={ordered.length} fallbackCols={columns}>
        {ordered.map(player => (
          <PlayerCard
            key={player.id}
            player={player}
            isMe={player.id === myPlayerId}
            isSpeaker={player.id === currentSpeakerId}
            voteCount={voteCounts[player.id] ?? 0}
            isSelected={selectedVoteId === player.id}
            showRole={showRoles}
            phase={phase}
            totalAlive={totalAlive}
            fillHeight
            voice={voice}
            isAlly={allyIds?.has(player.id) ?? false}
            isNominated={nominatedIds?.has(player.id) ?? false}
            isOnTrial={trialCandidateIds?.has(player.id) ?? false}
            onClick={() => onSelect?.(player)}
          />
        ))}
      </VideoWall>
    );
  }

  if (isSpeechPhase && currentSpeakerId) {
    const speaker = players.find(p => p.id === currentSpeakerId);
    if (speaker) {
      const speakerIndex = alivePlayers.findIndex(p => p.id === currentSpeakerId);
      const otherPlayers = players.filter(p => p.id !== currentSpeakerId);
      return (
        <div className="flex flex-col overflow-y-auto w-full h-full">
          <AnimatePresence mode="wait">
            <SpeakerHero
              key={currentSpeakerId}
              player={speaker}
              isMe={speaker.id === myPlayerId}
              isAlly={allyIds?.has(speaker.id) ?? false}
              speakerIndex={speakerIndex >= 0 ? speakerIndex : 0}
              totalSpeakers={totalAlive}
              voice={voice}
            />
          </AnimatePresence>
          {belowHero && (
            <div className="px-3 pb-2 flex-shrink-0">
              {belowHero}
            </div>
          )}
          {otherPlayers.length > 0 && (
            <div className="grid grid-cols-3 gap-1.5 px-2 pb-2 flex-shrink-0">
              {otherPlayers.map(player => (
                <PlayerCard
                  key={player.id}
                  player={player}
                  isMe={player.id === myPlayerId}
                  isSpeaker={false}
                  voteCount={0}
                  isSelected={false}
                  showRole={showRoles}
                  phase={phase}
                  totalAlive={totalAlive}
                  fillHeight={false}
                  voice={voice}
                  isAlly={allyIds?.has(player.id) ?? false}
                  isNominated={nominatedIds?.has(player.id) ?? false}
                  isOnTrial={trialCandidateIds?.has(player.id) ?? false}
                  onClick={() => onSelect?.(player)}
                />
              ))}
            </div>
          )}
        </div>
      );
    }
  }

  return (
    <div
      className={clsx('grid grid-cols-2 gap-1.5 p-1', fillHeight && 'h-full')}
      style={fillHeight ? { gridTemplateRows: `repeat(${numRows}, 1fr)` } : undefined}
    >
      <AnimatePresence>
        {players.map((player, i) => (
          <motion.div
            key={player.id}
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: i * 0.03, duration: 0.25 }}
            className={fillHeight ? 'h-full' : undefined}
          >
            <PlayerCard
              player={player}
              isMe={player.id === myPlayerId}
              isSpeaker={player.id === currentSpeakerId}
              voteCount={voteCounts[player.id] ?? 0}
              isSelected={selectedVoteId === player.id}
              showRole={showRoles}
              phase={phase}
              totalAlive={totalAlive}
              fillHeight={fillHeight}
              voice={voice}
              isAlly={allyIds?.has(player.id) ?? false}
              isNominated={nominatedIds?.has(player.id) ?? false}
              isOnTrial={trialCandidateIds?.has(player.id) ?? false}
              onClick={() => onSelect?.(player)}
            />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
