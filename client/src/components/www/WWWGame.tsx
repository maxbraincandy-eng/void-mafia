import { useState, useEffect, useRef, useCallback } from 'react';
import { RoomGuide } from '@/components/ui/GameGuide';
import { TableDock } from '@/components/ui/TableDock';
import { toLobbyTable } from '@/store/tableChat';
import { GameResults } from '@/components/ui/GameResults';
import { motion, AnimatePresence } from 'framer-motion';
import { useWWWStore } from '@/store/wwwStore';
import { useAuthStore } from '@/store/authStore';
import { useWWWVoice } from '@/hooks/useWWWVoice';
import { useLiveKitGate, useLivekitRoomVoice } from '@/hooks/useLivekitVoice';
import { LiveKitVoiceBarView } from '@/components/game/LiveKitVoiceBar';
import { useT } from '@/store/langStore';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import { PlayerProfileModal } from '@/components/ui/PlayerProfileModal';
import { PlayerMenu, type MenuTarget } from '@/components/ui/PlayerMenu';
import { DoorButton, ExitMenu, RoomPill, toneOf } from '@/components/ui/RoomDoor';
import { WatchBadge, WatchersSheet, SpectatorBanner, useTableToasts, TableToasts, TableName } from '@/components/ui/tableUi';
import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { CrownIcon } from '@/components/alias/icons';
import type { WWWMatchPublic, WWWTeam, WWWAnswer, WWWPlayer } from '@/types/www';

const ACCENT = '#a855f7';
/** The game's colour for what every table has the same way: the door, the strip, the eye. */
const TABLE_ACCENT = '#c084fc';
const TONE = toneOf(TABLE_ACCENT);

/** Tapping somebody's face or name: whose menu to open. */
type Pick = (userId: string) => void;

/**
 * May the host hand the table to this person? The server's rule (wwwService.canTakeHost), mirrored so the menu
 * only offers what will work: somebody watching, at any time; a team player only in the lobby.
 */
function canTakeHost(m: WWWMatchPublic, userId: string): boolean {
  if (m.status === 'finished' || userId === m.hostId) return false;
  if (m.spectators.some(s => s.userId === userId)) return true;
  return !!m.players[userId]?.connected && m.status === 'waiting';
}

/** A face at the table, tappable: it opens that person's menu. */
function Face({ p, size, onPick, isHost }: { p: WWWPlayer; size: number; onPick: Pick; isHost?: boolean }) {
  return (
    <button type="button" onClick={() => onPick(p.userId)} aria-label={p.nickname} className="relative flex-shrink-0 active:scale-90 transition-transform" style={{ borderRadius: '50%', lineHeight: 0 }}>
      <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={size} dim={!p.connected} />
      {isHost && <span className="absolute" style={{ top: -5, right: -5 }}><CrownIcon size={11} /></span>}
    </button>
  );
}

// ── Timer ring ────────────────────────────────────────────────────────────────
function TimerRing({ seconds, total }: { seconds: number; total: number }) {
  const pct = total > 0 ? seconds / total : 0;
  const r = 28;
  const circ = 2 * Math.PI * r;
  const color = seconds <= 10 ? '#ff2d55' : ACCENT;
  return (
    <svg width="72" height="72" viewBox="0 0 72 72">
      <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
      <circle
        cx="36" cy="36" r={r} fill="none" stroke={color} strokeWidth="4"
        strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)}
        strokeLinecap="round" transform="rotate(-90 36 36)"
        style={{ transition: 'stroke-dashoffset 0.5s linear, stroke 0.3s' }}
      />
      <text x="36" y="41" textAnchor="middle" fill={color} fontSize="18" fontWeight="bold" fontFamily="monospace">{seconds}</text>
    </svg>
  );
}

// ── StatusBadge ────────────────────────────────────────────────────────────────
function StatusBadge({ status }: { status: string }) {
  const t = useT();
  const labels: Record<string, { label: string; color: string }> = {
    waiting:      { label: t.wwwGame.statusWaiting,     color: '#a1a1aa' },
    question:     { label: t.wwwGame.statusQuestion,    color: ACCENT },
    discussion:   { label: t.wwwGame.statusDiscussion,  color: '#f59e0b' },
    judging:      { label: t.wwwGame.statusJudging,     color: '#0090ff' },
    round_result: { label: t.wwwGame.statusRoundResult, color: '#22c55e' },
    finished:     { label: t.wwwGame.statusFinished,    color: '#22c55e' },
  };
  const s = labels[status] ?? { label: status, color: '#a1a1aa' };
  return (
    <span
      className="px-2 py-0.5 rounded-full font-mono text-[12px] uppercase"
      style={{ background: `${s.color}20`, color: s.color, border: `1px solid ${s.color}40` }}
    >
      {s.label}
    </span>
  );
}

// ── DiffBadge ─────────────────────────────────────────────────────────────────
function DiffBadge({ diff }: { diff: string }) {
  const t = useT();
  const colors: Record<string, string> = { easy: '#22c55e', medium: '#f59e0b', hard: '#ff2d55' };
  const c = colors[diff] ?? '#a1a1aa';
  return (
    <span
      className="px-1.5 py-0.5 rounded-full font-mono text-[12px] uppercase"
      style={{ background: `${c}20`, color: c, border: `1px solid ${c}30` }}
    >
      {diff === 'easy' ? t.wwwGame.diffEasy : diff === 'medium' ? t.wwwGame.diffMedium : t.wwwGame.diffHard}
    </span>
  );
}

// ── QuestionCard ──────────────────────────────────────────────────────────────
function QuestionCard({ q, index, total }: { q: any; index: number; total: number }) {
  return (
    <div
      className="rounded-2xl overflow-hidden"
      style={{ background: 'rgba(8,4,20,0.95)', border: '1px solid rgba(168,85,247,0.25)' }}
    >
      <div
        className="px-4 py-2 flex items-center gap-2 border-b"
        style={{ borderColor: 'rgba(168,85,247,0.15)', background: 'rgba(168,85,247,0.06)' }}
      >
        <span className="font-mono text-[12px] text-white/40 uppercase tracking-wide">{q.category}</span>
        <DiffBadge diff={q.difficulty} />
        <span className="ml-auto font-mono text-[12px] text-white/25">{index + 1}/{total}</span>
      </div>
      <div className="px-4 py-5">
        <p className="font-display font-bold text-[18px] text-white leading-relaxed">{q.questionText}</p>
      </div>
    </div>
  );
}

// ── VoiceStatusBar ────────────────────────────────────────────────────────────
function VoiceStatusBar({ status, peers }: { status: string; peers: any[] }) {
  const dot = status === 'connected' ? '#22c55e'
    : status === 'failed' ? '#ff2d55'
    : '#f59e0b';
  const label = status === 'connected' ? `● Voice Connected (${peers.length} peer${peers.length !== 1 ? 's' : ''})`
    : status === 'failed' ? '✕ Voice Failed'
    : status === 'disconnected' ? '◌ Voice Off'
    : '◌ Connecting…';
  return (
    <div
      className="flex items-center gap-2 px-3 py-1.5 rounded-xl"
      style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.07)' }}
    >
      <span className="font-mono text-[12px]" style={{ color: dot }}>{label}</span>
    </div>
  );
}

// ── TeamPanel ─────────────────────────────────────────────────────────────────
function TeamPanel({
  team, match, myId, speakingSocketIds, peers, isTalking, onPick,
}: {
  team: WWWTeam;
  match: WWWMatchPublic;
  myId: string;
  speakingSocketIds: string[];
  peers: Array<{ socketId: string; name: string }>;
  isTalking: boolean;
  onPick: Pick;
}) {
  const t = useT();
  const answer: WWWAnswer | undefined = match.answers[team.id];
  const score = match.scores[team.id] ?? 0;
  const captain = team.captainId ? match.players[team.captainId] : null;

  const answerStatus = () => {
    // Another team's answer is hidden until the reveal — but that they have answered is shown.
    if (!answer) return (match.answeredTeams ?? []).includes(team.id)
      ? { text: t.wwwGame.sent, color: '#f59e0b' }
      : { text: t.wwwGame.waiting, color: 'rgba(255,255,255,0.3)' };
    if (answer.isCorrect === true) return { text: t.wwwGame.correct, color: '#22c55e' };
    if (answer.isCorrect === false) return { text: t.wwwGame.wrong, color: '#ff2d55' };
    return { text: t.wwwGame.sent, color: '#f59e0b' };
  };

  const as = answerStatus();

  return (
    <div
      className="rounded-2xl overflow-hidden flex-1"
      style={{ background: 'rgba(8,4,20,0.95)', border: `1px solid ${team.color}30` }}
    >
      {/* Header */}
      <div
        className="px-3 py-2 flex items-center gap-2 border-b"
        style={{ background: `${team.color}12`, borderColor: `${team.color}20` }}
      >
        <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: team.color }} />
        <span className="font-mono text-xs font-bold flex-1 truncate" style={{ color: team.color }}>{team.name}</span>
        <span className="font-display font-bold text-xl" style={{ color: team.color }}>{score}</span>
      </div>

      {/* Captain */}
      {captain && (
        <button type="button" onClick={() => onPick(captain.userId)} className="w-full px-3 pt-2 pb-1 flex items-center gap-1.5 text-left active:opacity-70">
          <span className="text-[12px]">👑</span>
          <span className="font-mono text-[12px] text-white/50 truncate"><TableName userId={captain.userId} name={captain.nickname} /></span>
        </button>
      )}

      {/* Members */}
      <div className="px-3 pb-2 space-y-0.5">
        {team.playerIds.map(uid => {
          const p = match.players[uid];
          if (!p) return null;
          // Match by name — best effort since WWW doesn't expose per-player socketId
          const peer = peers.find(pr => pr.name === p.nickname);
          const isSpeaking = uid === myId
            ? isTalking
            : peer ? speakingSocketIds.includes(peer.socketId) : false;
          return (
            <button type="button" key={uid} onClick={() => onPick(uid)} className="w-full flex items-center gap-1.5 text-left active:opacity-70">
              <span className="flex-shrink-0 transition-all" style={{ borderRadius: '50%', lineHeight: 0, boxShadow: (isSpeaking && p.connected) ? '0 0 0 2px #22c55e' : 'none' }}>
                <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={18} dim={!p.connected} />
              </span>
              <span
                className="font-mono text-[12px] truncate"
                style={{ color: uid === myId ? ACCENT : 'rgba(255,255,255,0.55)' }}
              >
                <TableName userId={p.userId} name={p.nickname} />{uid === myId ? ' ★' : ''}{team.captainId === uid ? ' 👑' : ''}
              </span>
            </button>
          );
        })}
        {team.playerIds.length === 0 && (
          <p className="font-mono text-[12px] text-white/20">{t.wwwGame.empty}</p>
        )}
      </div>

      {/* Answer status */}
      {match.status !== 'waiting' && match.status !== 'question' && (
        <div
          className="mx-2 mb-2 px-2 py-1 rounded-lg text-center"
          style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          <span className="font-mono text-[12px]" style={{ color: as.color }}>{as.text}</span>
        </div>
      )}
    </div>
  );
}

// ── WaitingScreen ─────────────────────────────────────────────────────────────
function WaitingScreen({
  match, isHost, myId, onStart, onSetRole, onSetQuestions, onPick,
}: {
  match: WWWMatchPublic; isHost: boolean; myId: string; onStart: () => void;
  onSetRole: (role: 'team_a' | 'team_b' | 'spectator') => void;
  onSetQuestions: (count: number) => void;
  onPick: Pick;
}) {
  const t = useT();
  const connectedPlayers = Object.values(match.players);
  const host = match.players[match.hostId];
  const myTeam = match.players[myId]?.teamId ?? null;
  const bothTeamsReady = match.teams.every(t => t.playerIds.length > 0);
  return (
    <div className="space-y-4 pt-2">
      {/* Join code */}
      <div
        className="text-center py-5 rounded-2xl"
        style={{ background: 'rgba(168,85,247,0.06)', border: '1px solid rgba(168,85,247,0.2)' }}
      >
        <p className="font-mono text-[12px] text-white/35 mb-1 uppercase tracking-wide">{t.wwwGame.code}</p>
        <p className="font-display font-bold text-4xl tracking-normal" style={{ color: ACCENT }}>{match.code}</p>
        <p className="font-mono text-[12px] text-white/25 mt-2">{t.wwwGame.shareWithFriends}</p>
      </div>

      {/* A code only reaches whoever is already listening. */}
      {!match.amSpectator && <div className="flex justify-center"><GameInviteButton game="www" code={match.code} /></div>}

      {/* Host / moderator */}
      <button type="button" onClick={() => host && onPick(host.userId)} className="w-full text-left rounded-2xl px-4 py-3 flex items-center gap-2.5 active:scale-[0.99] transition-transform" style={{ background: 'rgba(168,85,247,0.08)', border: `1px solid ${ACCENT}30` }}>
        {host ? <PlayerAvatar name={host.nickname} avatar={host.avatar} avatarUrl={host.avatarUrl} frame={host.frame} size={30} dim={!host.connected} /> : <span style={{ fontSize: 18 }}>🎙️</span>}
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-widest" style={{ color: ACCENT }}>{t.wwwGame.host}<CrownIcon size={12} /></p>
          <p className="font-mono text-[13px] text-white/75 truncate">{host ? <TableName userId={host.userId} name={host.nickname} /> : '—'}{match.hostId === myId ? ` ${t.wwwGame.youParen}` : ''}</p>
        </div>
      </button>

      {/* Role picker hint */}
      {!isHost && (
        <p className="text-center font-mono text-[12px] text-white/40">{t.wwwGame.chooseTeam}</p>
      )}

      {/* Teams */}
      <div className="flex gap-3">
        {match.teams.map(team => {
          const mine = myTeam === team.id;
          return (
            <div
              key={team.id}
              className="flex-1 rounded-2xl overflow-hidden flex flex-col"
              style={{ background: 'rgba(8,4,20,0.95)', border: `1px solid ${mine ? team.color + '70' : team.color + '25'}` }}
            >
              <div
                className="px-3 py-2 flex items-center gap-2 border-b"
                style={{ background: `${team.color}0d`, borderColor: `${team.color}18` }}
              >
                <span className="w-2.5 h-2.5 rounded-full" style={{ background: team.color }} />
                <span className="font-mono text-xs font-bold" style={{ color: team.color }}>{team.name}</span>
                <span className="ml-auto font-mono text-[11px]" style={{ color: team.color }}>{team.playerIds.length}</span>
              </div>
              <div className="px-3 py-2 space-y-1 flex-1">
                {team.playerIds.length === 0 ? (
                  <p className="font-mono text-[12px] text-white/20">{t.wwwGame.noOneYet}</p>
                ) : team.playerIds.map(uid => (
                  <button type="button" key={uid} onClick={() => onPick(uid)} className="w-full flex items-center gap-2 text-left active:opacity-70">
                    {match.players[uid]
                      ? <PlayerAvatar name={match.players[uid]!.nickname} avatar={match.players[uid]!.avatar} avatarUrl={match.players[uid]!.avatarUrl} frame={match.players[uid]!.frame} size={20} dim={!match.players[uid]!.connected} />
                      : <span className="w-1.5 h-1.5 rounded-full bg-white/20" />}
                    <span className="font-mono text-[12px] text-white/65 truncate">{match.players[uid] ? <TableName userId={uid} name={match.players[uid]!.nickname} /> : uid}</span>
                    {team.captainId === uid && (
                      <span className="font-mono text-[11px] px-1.5 rounded-full flex-shrink-0" style={{ background: `${team.color}20`, color: team.color }}>{t.wwwGame.captainShort}</span>
                    )}
                    {uid === myId && <span className="font-mono text-[11px] text-white/25 flex-shrink-0">{t.wwwGame.youParen}</span>}
                  </button>
                ))}
              </div>
              {/* Join button — participants (not the host) pick a team */}
              {!isHost && !mine && (
                <button
                  onClick={() => onSetRole(team.id as 'team_a' | 'team_b')}
                  className="m-2 py-2 rounded-xl font-mono text-[12px] font-bold transition-all active:scale-95"
                  style={{ background: `${team.color}1e`, border: `1px solid ${team.color}55`, color: team.color }}
                >
                  {t.wwwGame.joinTeam}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="text-center font-mono text-[12px] text-white/30">{t.wwwGame.participants.replace('{n}', String(connectedPlayers.length))}</div>

      {/* Game length — host picks 10 or 15 questions */}
      {isHost && (
        <div className="rounded-2xl px-4 py-3" style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.07)' }}>
          <p className="font-mono text-[11px] uppercase tracking-widest text-white/35 mb-2 text-center">{t.wwwGame.questionsLabel}</p>
          <div className="flex gap-2">
            {[10, 15].map(n => {
              const on = (match.settings.questionsCount ?? 10) === n;
              return (
                <button
                  key={n}
                  onClick={() => onSetQuestions(n)}
                  className="flex-1 py-2.5 rounded-xl font-mono text-sm font-bold transition-all active:scale-95"
                  style={{
                    background: on ? 'rgba(168,85,247,0.22)' : 'rgba(255,255,255,0.03)',
                    border: `1px solid ${on ? ACCENT + '60' : 'rgba(255,255,255,0.1)'}`,
                    color: on ? ACCENT : 'rgba(255,255,255,0.5)',
                  }}
                >
                  {t.wwwGame.questionsCount.replace('{n}', String(n))}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {!isHost && (
        <p className="text-center font-mono text-[11px] text-white/25">{t.wwwGame.questionGame.replace('{n}', String(match.settings.questionsCount ?? 10))}</p>
      )}

      {isHost ? (
        <>
          <button
            onClick={onStart}
            disabled={!bothTeamsReady}
            className="w-full py-4 rounded-2xl font-display font-bold text-[15px] transition-all active:scale-95 disabled:opacity-40"
            style={{ background: 'rgba(168,85,247,0.18)', border: `1px solid ${ACCENT}45`, color: ACCENT }}
          >
            {t.wwwGame.startGame}
          </button>
          {!bothTeamsReady && (
            <p className="text-center font-mono text-[11px] text-white/30">{t.wwwGame.needOnePerTeam}</p>
          )}
        </>
      ) : (
        <div className="text-center font-mono text-xs text-white/30 py-2">{t.wwwGame.waitingHostStart}</div>
      )}
    </div>
  );
}

// ── QuestionScreen ────────────────────────────────────────────────────────────
function QuestionScreen({
  match, isHost, onAdvance,
}: {
  match: WWWMatchPublic; isHost: boolean; onAdvance: () => void;
}) {
  const t = useT();
  const q = match.currentQuestion;
  if (!q) return null;
  return (
    <div className="space-y-4 pt-2">
      <QuestionCard q={q} index={match.currentQuestionIndex} total={match.totalQuestions} />
      {isHost ? (
        <button
          onClick={onAdvance}
          className="w-full py-4 rounded-2xl font-display font-bold text-[15px] transition-all active:scale-95"
          style={{ background: 'rgba(168,85,247,0.18)', border: `1px solid ${ACCENT}45`, color: ACCENT }}
        >
          {t.wwwGame.startDiscussion}
        </button>
      ) : (
        <div
          className="text-center py-4 rounded-2xl font-mono text-xs text-white/35"
          style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}
        >
          {t.wwwGame.hostWillStartDiscussion}
        </div>
      )}
    </div>
  );
}

// ── DiscussionScreen ──────────────────────────────────────────────────────────
function DiscussionScreen({
  match, isHost, myId, isCaptain, isSpectator,
  answerText, onAnswerChange, onSubmit, timeLeft,
  voice,
}: {
  match: WWWMatchPublic;
  isHost: boolean;
  myId: string;
  isCaptain: boolean;
  isSpectator: boolean;
  answerText: string;
  onAnswerChange: (v: string) => void;
  onSubmit: () => void;
  timeLeft: number | null;
  voice: ReturnType<typeof useWWWVoice>;
}) {
  const t = useT();
  const q = match.currentQuestion;
  if (!q) return null;

  const myPlayer = match.players[myId];
  const myTeamId = myPlayer?.teamId;
  const hasSubmitted = myTeamId ? !!match.answers[myTeamId] : false;
  const totalSecs = match.settings?.discussionSeconds ?? 60;

  return (
    <div className="space-y-4 pt-2">
      <QuestionCard q={q} index={match.currentQuestionIndex} total={match.totalQuestions} />

      {/* Timer + PTT row */}
      <div className="flex items-center gap-3">
        {timeLeft !== null && (
          <TimerRing seconds={timeLeft} total={totalSecs} />
        )}

        {/* PTT button */}
        {!isSpectator && (
          <button
            onPointerDown={() => voice.startTalk(match.id)}
            onPointerUp={() => voice.stopTalk(match.id)}
            onPointerLeave={() => voice.stopTalk(match.id)}
            className="flex-1 py-3 rounded-xl font-mono text-[13px] font-bold transition-all active:scale-95 select-none"
            style={{
              background: voice.isTalking
                ? 'rgba(168,85,247,0.35)'
                : 'rgba(168,85,247,0.1)',
              border: voice.isTalking
                ? `1px solid ${ACCENT}80`
                : '1px solid rgba(168,85,247,0.25)',
              color: voice.isTalking ? '#fff' : ACCENT,
              boxShadow: voice.isTalking ? `0 0 16px rgba(168,85,247,0.4)` : 'none',
            }}
          >
            {voice.isTalking ? '🎙 SPEAKING' : '🎤 HOLD TO TALK'}
          </button>
        )}
      </div>

      {/* Team answer status */}
      <div className="space-y-2">
        {match.teams.filter(t => t.playerIds.length > 0).map(team => {
          const submitted = !!match.answers[team.id] || (match.answeredTeams ?? []).includes(team.id);
          return (
            <div
              key={team.id}
              className="flex items-center gap-3 px-3 py-2.5 rounded-xl"
              style={{
                background: submitted ? `${team.color}12` : 'rgba(255,255,255,0.02)',
                border: `1px solid ${submitted ? `${team.color}30` : 'rgba(255,255,255,0.06)'}`,
              }}
            >
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: team.color }} />
              <span
                className="font-mono text-xs flex-1"
                style={{ color: submitted ? team.color : 'rgba(255,255,255,0.4)' }}
              >
                {team.name}
              </span>
              {submitted ? (
                <span className="font-mono text-[12px] text-white/50">{t.wwwGame.answerSubmitted}</span>
              ) : (
                <span className="font-mono text-[12px] text-white/25">{t.wwwGame.waiting}</span>
              )}
            </div>
          );
        })}
      </div>

      {/* Captain answer input */}
      {isCaptain && !isSpectator && !hasSubmitted && (
        <div className="space-y-2">
          <p className="font-mono text-[12px] text-white/40 uppercase tracking-wide">{t.wwwGame.captainSendAnswer}</p>
          <div className="flex gap-2">
            <input
              value={answerText}
              onChange={e => onAnswerChange(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') onSubmit(); }}
              placeholder={t.wwwGame.teamAnswerPlaceholder}
              maxLength={200}
              autoFocus
              className="flex-1 bg-transparent font-mono text-[15px] text-white placeholder-white/20 outline-none px-3 py-3 rounded-xl border border-white/15 focus:border-white/35 transition-colors"
            />
            <button
              onClick={onSubmit}
              disabled={!answerText.trim()}
              className="px-4 py-3 rounded-xl font-mono text-sm font-bold transition-all active:scale-95 disabled:opacity-40"
              style={{ background: 'rgba(168,85,247,0.2)', border: `1px solid ${ACCENT}50`, color: ACCENT }}
            >
              ✓
            </button>
          </div>
        </div>
      )}
      {isCaptain && hasSubmitted && (
        <div
          className="text-center font-mono text-[13px] py-3 rounded-xl"
          style={{ background: 'rgba(168,85,247,0.08)', border: '1px solid rgba(168,85,247,0.2)', color: ACCENT }}
        >
          {t.wwwGame.answerSubmitted}
        </div>
      )}
      {!isCaptain && !isSpectator && (
        <div className="text-center font-mono text-xs text-white/30 py-2">
          {t.wwwGame.onlyCaptainCanSubmit}
        </div>
      )}
    </div>
  );
}

// ── JudgingScreen ─────────────────────────────────────────────────────────────
function JudgingScreen({
  match, isHost, onJudge,
}: {
  match: WWWMatchPublic; isHost: boolean; onJudge: (teamId: string, isCorrect: boolean) => void;
}) {
  const t = useT();
  const q = match.currentQuestion;
  if (!q) return null;
  const teams = match.teams.filter(tm => tm.playerIds.length > 0);
  const pendingCount = teams.filter(t => {
    const a: WWWAnswer | undefined = match.answers[t.id];
    return a && a.isCorrect === undefined;
  }).length;

  return (
    <div className="space-y-4 pt-2">
      <QuestionCard q={q} index={match.currentQuestionIndex} total={match.totalQuestions} />

      {/* Correct answer reveal */}
      <div
        className="px-4 py-4 rounded-2xl text-center"
        style={{ background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.25)' }}
      >
        <p className="font-mono text-[12px] text-white/40 uppercase tracking-wide mb-2">{t.wwwGame.correctAnswer}</p>
        <p className="font-display font-bold text-[18px] text-green-400">{q.correctAnswer}</p>
        {q.explanation && (
          <p className="font-mono text-[12px] text-white/30 mt-2">{q.explanation}</p>
        )}
      </div>

      {/* Answers to judge */}
      <div className="space-y-3">
        {teams.map(team => {
          const answer: WWWAnswer | undefined = match.answers[team.id];
          if (!answer) return (
            <div
              key={team.id}
              className="px-3 py-3 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.06)' }}
            >
              <span className="font-mono text-xs text-white/30">
                {team.name} {(match.answeredTeams ?? []).includes(team.id) ? '— პასუხი გამოცხადებამდე დამალულია 🔒' : t.wwwGame.noAnswerSubmitted}
              </span>
            </div>
          );
          const judged = answer.isCorrect !== undefined;
          return (
            <div
              key={team.id}
              className="rounded-xl overflow-hidden"
              style={{
                background: judged
                  ? (answer.isCorrect ? 'rgba(34,197,94,0.08)' : 'rgba(255,45,85,0.06)')
                  : `${team.color}0d`,
                border: `1px solid ${judged
                  ? (answer.isCorrect ? 'rgba(34,197,94,0.3)' : 'rgba(255,45,85,0.25)')
                  : `${team.color}25`}`,
              }}
            >
              <div
                className="px-3 py-2 border-b flex items-center gap-2"
                style={{ borderColor: 'rgba(255,255,255,0.06)' }}
              >
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: team.color }} />
                <span className="font-mono text-xs font-bold" style={{ color: team.color }}>{team.name}</span>
                {judged && (
                  <span
                    className="ml-auto font-mono text-[12px] font-bold"
                    style={{ color: answer.isCorrect ? '#22c55e' : '#ff2d55' }}
                  >
                    {answer.isCorrect ? t.wwwGame.correctShort : t.wwwGame.wrong}
                  </span>
                )}
              </div>
              <div className="px-3 py-3">
                <p className="font-mono text-[15px] text-white">{answer.answerText || <em className="text-white/30">{t.wwwGame.answerEmpty}</em>}</p>
              </div>
              {isHost && !judged && (
                <div className="px-3 pb-3 flex gap-2">
                  <button
                    onClick={() => onJudge(team.id, true)}
                    className="flex-1 py-2.5 rounded-xl font-mono text-[13px] font-bold transition-all active:scale-95"
                    style={{ background: 'rgba(34,197,94,0.15)', border: '1px solid rgba(34,197,94,0.4)', color: '#22c55e' }}
                  >
                    {t.wwwGame.correct}
                  </button>
                  <button
                    onClick={() => onJudge(team.id, false)}
                    className="flex-1 py-2.5 rounded-xl font-mono text-[13px] font-bold transition-all active:scale-95"
                    style={{ background: 'rgba(255,45,85,0.1)', border: '1px solid rgba(255,45,85,0.35)', color: '#ff2d55' }}
                  >
                    {t.wwwGame.wrong}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {!isHost && pendingCount > 0 && (
        <div className="text-center font-mono text-xs text-white/30 py-2">{t.wwwGame.hostCheckingAnswers}</div>
      )}
    </div>
  );
}

// ── RoundResultScreen ─────────────────────────────────────────────────────────
function RoundResultScreen({
  match, isHost, onNext,
}: {
  match: WWWMatchPublic; isHost: boolean; onNext: () => void;
}) {
  const t = useT();
  const q = match.currentQuestion;
  const isLast = match.currentQuestionIndex + 1 >= match.totalQuestions;

  return (
    <div className="space-y-4 pt-2">
      {q && (
        <div
          className="px-4 py-4 rounded-2xl text-center"
          style={{ background: 'rgba(34,197,94,0.06)', border: '1px solid rgba(34,197,94,0.2)' }}
        >
          <p className="font-mono text-[12px] text-white/40 uppercase tracking-wide mb-2">{t.wwwGame.correctAnswerWas}</p>
          <p className="font-display font-bold text-[18px] text-green-400">{q.correctAnswer}</p>
          {q.explanation && (
            <p className="font-mono text-[12px] text-white/30 mt-2">{q.explanation}</p>
          )}
        </div>
      )}

      <div className="space-y-2">
        {match.teams.filter(t => t.playerIds.length > 0).map(team => {
          const answer: WWWAnswer | undefined = match.answers[team.id];
          return (
            <div
              key={team.id}
              className="flex items-center gap-3 px-4 py-3 rounded-xl"
              style={{ background: `${team.color}0d`, border: `1px solid ${team.color}25` }}
            >
              <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: team.color }} />
              <div className="flex-1 min-w-0">
                <p className="font-mono text-xs font-bold" style={{ color: team.color }}>{team.name}</p>
                {answer && (
                  <p className="font-mono text-[12px] text-white/40 truncate">{answer.answerText}</p>
                )}
              </div>
              {answer?.isCorrect !== undefined && (
                <span
                  className="font-mono text-sm font-bold"
                  style={{ color: answer.isCorrect ? '#22c55e' : '#ff2d55' }}
                >
                  {answer.isCorrect ? '✓' : '✗'}
                </span>
              )}
              <span
                className="font-display font-bold text-xl ml-1"
                style={{ color: team.color }}
              >
                {match.scores[team.id] ?? 0}
              </span>
            </div>
          );
        })}
      </div>

      {isHost ? (
        <button
          onClick={onNext}
          className="w-full py-4 rounded-2xl font-display font-bold text-[15px] transition-all active:scale-95"
          style={{ background: 'rgba(168,85,247,0.18)', border: `1px solid ${ACCENT}45`, color: ACCENT }}
        >
          {isLast ? t.wwwGame.results : t.wwwGame.nextQuestion.replace('{n}', String(match.currentQuestionIndex + 2))}
        </button>
      ) : (
        <div className="text-center font-mono text-xs text-white/30 py-2">{t.wwwGame.hostWillContinue}</div>
      )}
    </div>
  );
}

// ── FinishedScreen ────────────────────────────────────────────────────────────
function FinishedScreen({ match, onLeave, myId, spectator }: { match: WWWMatchPublic; onLeave: () => void; myId: string; spectator: boolean }) {
  const t = useT();
  const sorted = [...match.teams].sort((a, b) => (match.scores[b.id] ?? 0) - (match.scores[a.id] ?? 0));
  const winner = sorted[0];

  if (!match.dissolved) {
    const sc = (id: string) => match.scores[id] ?? 0;
    const myTeam = match.teams.find(tm => tm.playerIds.includes(myId))?.id ?? '';
    return (
      <GameResults title="რა? სად? როდის?" accent={ACCENT} mine={myTeam} isHost={false} spectator={spectator} onLobby={() => { void toLobbyTable('www', match.id); }} onExit={onLeave} shareTitle="რა? სად? როდის? · voidmafia.one" testId="www-results"
        rows={sorted.map((tm, i) => { const cap = match.players[tm.captainId ?? tm.playerIds[0] ?? '']; return { userId: tm.id, name: tm.name, avatar: cap?.avatar, avatarUrl: cap?.avatarUrl, frame: cap?.frame, place: i > 0 && sc(tm.id) === sc(sorted[i - 1]!.id) ? sorted.findIndex(x => sc(x.id) === sc(tm.id)) + 1 : i + 1, score: sc(tm.id), extra: `${tm.playerIds.length} მოთამაშე` }; })} />
    );
  }
  return (
    <div className="space-y-4 pt-4 text-center">
      {match.dissolved ? (
        <div>
          <p className="text-5xl mb-3">🚪</p>
          <p className="font-display font-bold text-xl text-white">
            {match.endReason === 'team_empty' ? 'თამაში დასრულდა — ერთ-ერთ გუნდში აღარავინ დარჩა' : 'თამაში დასრულდა — ჰოსტი წავიდა'}
          </p>
        </div>
      ) : (
      <div>
        <p className="font-mono text-[12px] text-white/30 uppercase tracking-wide mb-3">{t.wwwGame.winner}</p>
        <div
          className="w-20 h-20 rounded-full flex items-center justify-center mx-auto mb-4"
          style={{
            background: `${winner?.color ?? ACCENT}20`,
            border: `2px solid ${winner?.color ?? ACCENT}`,
            boxShadow: `0 0 32px ${winner?.color ?? ACCENT}40`,
          }}
        >
          <span className="text-4xl">🏆</span>
        </div>
        <p className="font-display font-bold text-2xl" style={{ color: winner?.color ?? ACCENT }}>
          {winner?.name ?? '?'}
        </p>
        <p className="font-mono text-sm text-white/40 mt-1">{t.wwwGame.points.replace('{n}', String(match.scores[winner?.id ?? ''] ?? 0))}</p>
      </div>
      )}

      <div className="space-y-2">
        {sorted.map((team, i) => (
          <div
            key={team.id}
            className="flex items-center gap-3 px-4 py-3 rounded-xl"
            style={{ background: `${team.color}0d`, border: `1px solid ${team.color}25` }}
          >
            <span className="font-mono text-lg">{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</span>
            <span className="font-mono text-sm flex-1 text-left" style={{ color: team.color }}>{team.name}</span>
            <span className="font-display font-bold text-xl" style={{ color: team.color }}>
              {match.scores[team.id] ?? 0}
            </span>
          </div>
        ))}
      </div>

      <button
        onClick={onLeave}
        className="w-full py-3 rounded-2xl font-mono text-[15px] transition-all active:scale-95"
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.12)', color: 'rgba(255,255,255,0.6)' }}
      >
        {t.wwwGame.gamesMenu}
      </button>
    </div>
  );
}

// ── Main WWWGame component ─────────────────────────────────────────────────────
export function WWWGame() {
  // Only what this screen draws is followed (the whole store would redraw it on every unrelated change); the actions never change.
  const match = useWWWStore(s => s.match);
  const error = useWWWStore(s => s.error);
  const minimized = useWWWStore(s => s.minimized);
  const nudgedBy = useWWWStore(s => s.nudgedBy);
  const {
    leaveMatch, startMatch, setRole, setQuestionCount, advanceDiscussion,
    submitAnswer, judgeAnswer, nextQuestion, sendChat,
    clearError, setMinimized, nudge, kick, transferHost,
  } = useWWWStore.getState();
  const t = useT();
  const profile = useAuthStore(s => s.profile);
  // Who this screen is at the table: the server says (a guest is their socket), the profile is the fallback.
  const myId = match?.myUserId || profile?.id || '';
  const myNickname = profile?.username ?? 'Player';

  const voice = useWWWVoice();

  // A watcher: at the screen and on the shared voice, never heard, never acting (see wwwService).
  const amSpectator = !!match?.amSpectator;

  // LiveKit voice (each match == one LiveKit room). Replaces the mesh voice when
  // enabled; watchers are listen-only (the server's token says so too — wwwVoiceRights).
  const { enabled: livekitEnabled, resolved: livekitResolved } = useLiveKitGate();
  // Voice isolation: during the private discussion each team gets its OWN LiveKit
  // room (A and B can't hear each other; the host and the watchers sit in the shared
  // room). In every other phase everyone shares one room so the host presents & reveals.
  const lkMyTeam = match ? (match.players[myId]?.teamId ?? null) : null;
  const lkRoomId = match?.id
    ? (match.status === 'discussion' && lkMyTeam ? `www_${match.id}_${lkMyTeam}` : `www_${match.id}`)
    : null;
  const lkVoice = useLivekitRoomVoice({
    roomId: lkRoomId,
    identity: myId || null,
    active: livekitEnabled && !!match?.id && match?.status !== 'finished',
    listenOnly: amSpectator,
  });

  const [chatOpen, setChatOpen] = useState(false);
  const [chatText, setChatText] = useState('');
  const [answerText, setAnswerText] = useState('');
  const [timeLeft, setTimeLeft] = useState<number | null>(null);
  const [showExit, setShowExit] = useState(false);
  const [showWatchers, setShowWatchers] = useState(false);
  const [menuFor, setMenuFor] = useState<{ target: MenuTarget; viewer: { id: string; isHost: boolean; canModerate: boolean; isPlayer: boolean } } | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const { wakeToast, watchToast } = useTableToasts({ nudgedBy, watchers: match?.spectators, myUserId: myId, active: !!match });

  // Auto-join the legacy mesh voice — skipped when LiveKit owns voice. A watcher is never on the mesh: a mesh
  // cannot let somebody listen without being part of it, and the server turns them away.
  useEffect(() => {
    if (!match || amSpectator) return;
    if (!livekitResolved || livekitEnabled) return;
    voice.joinVoice(match.id);
    return () => {
      voice.leave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match?.id, livekitResolved, livekitEnabled, amSpectator]);

  // Timer countdown
  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!match?.timerEndsAt) { setTimeLeft(null); return; }
    const tick = () => {
      const left = Math.max(0, Math.ceil((match.timerEndsAt! - Date.now()) / 1000));
      setTimeLeft(left);
    };
    tick();
    timerRef.current = setInterval(tick, 500);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [match?.timerEndsAt]);

  const handleSendChat = useCallback(() => {
    if (!chatText.trim()) return;
    sendChat(chatText.trim(), myNickname);
    setChatText('');
  }, [chatText, sendChat, myNickname]);

  const handleSubmitAnswer = useCallback(() => {
    if (!answerText.trim()) return;
    submitAnswer(answerText.trim());
    setAnswerText('');
  }, [answerText, submitAnswer]);

  if (!match) return null;

  const isHost = match.hostId === myId;
  const myPlayer = match.players[myId];
  const isCaptain = myPlayer?.isCaptain ?? false;
  const amParticipant = !!myPlayer && !amSpectator;
  const host = match.players[match.hostId];

  /**
   * Tapping somebody: their menu. The kit's menu decides what to offer from `isPlayer`/`isHost`; WWW's rules are
   * narrower, so they are said per person: wake-up between participants only, hand-over only to somebody who can
   * fairly hold the table (canTakeHost — a watcher counts, and is still shown as a watcher).
   */
  const pick: Pick = userId => {
    const p = match.players[userId];
    const w = p ? null : match.spectators.find(s => s.userId === userId);
    const who = p ?? w;
    if (!who) return;
    setShowWatchers(false);
    const eligible = isHost && canTakeHost(match, userId);
    setMenuFor({
      target: { userId, nickname: who.nickname, avatar: who.avatar, avatarUrl: who.avatarUrl, frame: who.frame, isPlayer: !!p, isHost: userId === match.hostId, canHandOver: eligible },
      viewer: { id: myId, isHost, canModerate: match.canModerate, isPlayer: amParticipant && !!p },
    });
  };

  const leaveHint = amSpectator
    ? undefined
    : isHost && match.status !== 'finished'
      ? 'ჰოსტი ხარ — გასვლა თამაშს ყველასთვის დასრულებს'
      : 'გახვალ ოთახიდან — არც შენ გესმის, არც შენ გისმენენ. თამაში დანარჩენებისთვის გრძელდება.';

  /*
   * Minimized: still at the table, still on its voice, but the app is free. All that is left of the game is the
   * strip at the top of every page — the hooks above (the voice!) stay alive because this component still renders.
   */
  if (minimized) {
    const status = wakeToast
      ?? (match.status === 'finished' ? 'დასრულდა'
        : match.status === 'discussion' && timeLeft !== null ? `⏱ ${timeLeft}წმ`
        : match.status === 'waiting' ? 'ლობი'
        : `${t.wwwGame.questionAbbr} ${match.currentQuestionIndex + 1}/${match.totalQuestions}`);
    return (
      <RoomPill icon="❓" status={status} tone={TONE} label="რა? სად? როდის?-ში დაბრუნება"
        mic={livekitEnabled && !amSpectator ? { on: lkVoice.micEnabled, enabled: lkVoice.connected && !lkVoice.dead && !lkVoice.forceMuted, toggle: lkVoice.toggleMic } : null}
        onReturn={() => setMinimized(false)} />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{ background: '#03000d' }}
    >
      {/* Header */}
      <div
        className="flex items-center gap-3 px-4 py-3 border-b flex-shrink-0"
        style={{ borderColor: 'rgba(168,85,247,0.15)', background: 'rgba(168,85,247,0.05)' }}
      >
        {/* Back is not leaving: stay at the table (the strip at the top) or really go. */}
        <DoorButton onClick={() => setShowExit(true)} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-base">🧠</span>
            <span className="font-display font-bold text-sm truncate" style={{ color: ACCENT }}>{t.wwwGame.gameTitle}</span>
            <StatusBadge status={match.status} />
          </div>
          <p className="font-mono text-[12px] text-white/30 mt-0.5 flex items-center gap-1.5 min-w-0">
            {host && match.status !== 'waiting' && (
              <button type="button" onClick={() => pick(host.userId)} className="flex items-center gap-1 min-w-0 active:opacity-70" aria-label={host.nickname}>
                <CrownIcon size={11} />
                <span className="truncate" style={{ maxWidth: 90 }}><TableName userId={host.userId} name={host.nickname} /></span>
                <span>·</span>
              </button>
            )}
            <span className="flex-shrink-0">
              {match.status !== 'waiting' && match.status !== 'finished'
                ? `${t.wwwGame.questionAbbr} ${match.currentQuestionIndex + 1}/${match.totalQuestions}`
                : `${t.wwwGame.code}: ${match.code}`}
            </span>
          </p>
        </div>
        <WatchBadge count={match.spectators.length} ids={[...Object.keys(match.players), ...match.spectators.map(w => w.userId)]} onClick={() => setShowWatchers(true)} accent={TABLE_ACCENT} />
        <button
          onClick={() => setChatOpen(o => !o)}
          className="relative w-8 h-8 flex items-center justify-center rounded-lg transition-all active:scale-90 flex-shrink-0"
          style={{
            background: 'rgba(168,85,247,0.1)',
            border: `1px solid ${chatOpen ? ACCENT + '50' : 'rgba(168,85,247,0.25)'}`,
            color: chatOpen ? ACCENT : 'rgba(255,255,255,0.4)',
          }}
        >
          💬
          {match.chat.length > 0 && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-purple-500" />
          )}
        </button>
      </div>

      {amSpectator && match.status !== 'finished' && <SpectatorBanner accent={TABLE_ACCENT} />}

      {/* Error banner */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            onClick={clearError}
            className="mx-4 mt-3 px-3 py-2 rounded-xl text-xs font-mono cursor-pointer flex-shrink-0"
            style={{ background: 'rgba(255,45,85,0.1)', border: '1px solid rgba(255,45,85,0.3)', color: '#ff2d55' }}
          >
            {error} ✕
          </motion.div>
        )}
      </AnimatePresence>

      {/* Team panels */}
      <div className="flex gap-2 px-4 py-2 flex-shrink-0">
        {match.teams.filter(t => t.playerIds.length > 0 || match.scores[t.id] !== undefined).map(team => (
          <TeamPanel
            key={team.id}
            team={team}
            match={match}
            myId={myId}
            speakingSocketIds={voice.speakingSocketIds}
            peers={voice.peers}
            isTalking={voice.isTalking}
            onPick={pick}
          />
        ))}
      </div>

      {/* Voice status — LiveKit bar when enabled, else the legacy mesh status */}
      {livekitEnabled ? (
        match.status !== 'finished' && <div className="px-4 pb-1 flex-shrink-0"><LiveKitVoiceBarView voice={lkVoice} listenOnlyLabel="🎧 მხოლოდ მოსმენა" /></div>
      ) : voice.joined && (
        <div className="px-4 pb-1 flex-shrink-0">
          <VoiceStatusBar status={voice.status} peers={voice.peers} />
        </div>
      )}

      {/* Main content */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {match.status === 'waiting' && (
          <WaitingScreen match={match} isHost={isHost} myId={myId} onStart={startMatch} onSetRole={setRole} onSetQuestions={setQuestionCount} onPick={pick} />
        )}
        {match.status === 'question' && (
          <QuestionScreen match={match} isHost={isHost} onAdvance={advanceDiscussion} />
        )}
        {match.status === 'discussion' && (
          <DiscussionScreen
            match={match}
            isHost={isHost}
            myId={myId}
            isCaptain={isCaptain}
            isSpectator={amSpectator}
            answerText={answerText}
            onAnswerChange={setAnswerText}
            onSubmit={handleSubmitAnswer}
            timeLeft={timeLeft}
            voice={voice}
          />
        )}
        {match.status === 'judging' && (
          <JudgingScreen match={match} isHost={isHost} onJudge={judgeAnswer} />
        )}
        {match.status === 'round_result' && (
          <RoundResultScreen match={match} isHost={isHost} onNext={nextQuestion} />
        )}
        {match.status === 'finished' && (
          <FinishedScreen match={match} onLeave={() => setShowExit(true)} myId={myId} spectator={amSpectator} />
        )}
      </div>

      {/* Chat panel */}
      <AnimatePresence>
        {chatOpen && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
            className="absolute bottom-0 left-0 right-0 flex flex-col rounded-t-2xl"
            style={{ background: 'rgba(8,4,20,0.97)', border: '1px solid rgba(168,85,247,0.2)', maxHeight: '50vh' }}
          >
            <div
              className="flex items-center justify-between px-4 py-3 border-b"
              style={{ borderColor: 'rgba(168,85,247,0.1)' }}
            >
              <span className="font-mono text-xs text-white/50">{t.wwwGame.chat}</span>
              <button onClick={() => setChatOpen(false)} className="text-white/40 text-sm">✕</button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-2 space-y-1" style={{ maxHeight: '30vh' }}>
              {match.chat.length === 0 && (
                <p className="font-mono text-xs text-white/20 text-center py-4">{t.wwwGame.chatEmpty}</p>
              )}
              {match.chat.map((msg, i) => {
                const ch = msg.channel ?? 'broadcast';
                const team = ch === 'team_a' || ch === 'team_b' ? match.teams.find(t => t.id === ch) : null;
                const nameColor = team ? team.color : ACCENT;
                const tag = ch === 'broadcast' ? '📢' : team ? `● ${team.name}` : '';
                return (
                  <div key={i} className="flex gap-2 text-xs font-mono items-baseline">
                    {tag && <span style={{ color: nameColor, fontSize: 10, flexShrink: 0 }}>{tag}</span>}
                    <span style={{ color: nameColor }}><TableName userId={msg.userId} name={msg.nickname} />:</span>
                    <span className="text-white/70 flex-1">{msg.text}</span>
                  </div>
                );
              })}
            </div>
            {amSpectator ? (
              <p className="px-4 py-3 border-t font-mono text-[12px] text-white/35 text-center" style={{ borderColor: 'rgba(168,85,247,0.1)' }}>უყურებ — ჩატში წერა მხოლოდ მოთამაშეებს შეუძლიათ</p>
            ) : (
            <div className="flex gap-2 px-4 py-3 border-t" style={{ borderColor: 'rgba(168,85,247,0.1)' }}>
              <input
                value={chatText}
                onChange={e => setChatText(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') handleSendChat(); }}
                placeholder={t.wwwGame.messagePlaceholder}
                className="flex-1 bg-transparent text-xs text-white font-mono outline-none placeholder-white/20 px-3 py-2 rounded-xl border border-white/10 focus:border-white/25"
              />
              <button
                onClick={handleSendChat}
                className="px-3 py-2 rounded-xl text-xs font-mono transition-all active:scale-95"
                style={{ background: 'rgba(168,85,247,0.15)', border: '1px solid rgba(168,85,247,0.3)', color: ACCENT }}
              >
                →
              </button>
            </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <RoomGuide game="www" accent={ACCENT} spectator={amSpectator} phase={match.status === 'waiting' ? 'lobby' : match.status === 'finished' ? 'over' : 'playing'} />
      <TableDock prefix="www" matchId={match.id} meId={myId} hostId={match.hostId} canModerate={!!match.canModerate} playing={match.status !== 'waiting' && match.status !== 'finished'} over={match.status === 'finished'} noChat />
      {showWatchers && (
        <WatchersSheet watchers={match.spectators} myId={myId} accent={TABLE_ACCENT}
          onPick={w => pick(w.userId)} onClose={() => setShowWatchers(false)} />
      )}

      <TableToasts wakeToast={wakeToast} watchToast={watchToast} accent={TABLE_ACCENT} />

      {showExit && (
        <ExitMenu tone={TONE} watching={amSpectator} leaveHint={leaveHint} onClose={() => setShowExit(false)}
          onStay={() => { setShowExit(false); setMinimized(true); }}
          onLeave={() => { setShowExit(false); leaveMatch(); }} />
      )}

      {menuFor && (
        <PlayerMenu target={menuFor.target} viewer={menuFor.viewer} actions={{ nudge, kick, transferHost }} tone={TONE.ring}
          onClose={() => setMenuFor(null)} onProfile={id => setProfileId(id)} />
      )}

      {/* The profile opens above the table: the app's own profile card sits beneath this overlay otherwise. */}
      <PlayerProfileModal playerId={profileId} onClose={() => setProfileId(null)} />
    </motion.div>
  );
}
