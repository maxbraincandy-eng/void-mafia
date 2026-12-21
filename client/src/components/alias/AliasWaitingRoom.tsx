/** ალიასი — the waiting lobby: room code, capacity, the two teams side by side, the owner's start. */
import { useState } from 'react';
import { TableName } from '@/components/ui/tableUi';
import { GameInviteButton } from '@/components/social/GameInviteButton';
import type { AliasPublicState } from '@/types/alias';
import { CrownIcon } from './icons';
import { PlayerAvatar } from './PlayerAvatar';
import type { MenuTarget } from './PlayerMenu';
import type { TeamLook } from './vorFormat';
import { ACC, CARD, GRAD, CapacityBar, IcCopy, IcSwap, IcTarget, IcClock, Meta } from './AliasLobbyUi';

type Player = AliasPublicState['players'][number];

export function AliasWaitingRoom({ match, teams, amSpectator, isHost, error, onClearError, onPick, onSwitchTeam, onStart }: {
  match: AliasPublicState; teams: TeamLook[]; amSpectator: boolean; isHost: boolean; error: string | null;
  onClearError: () => void; onPick: (p: Player) => void; onSwitchTeam: () => void; onStart: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const myId = match.myUserId;
  const a = match.players.filter(p => p.team === 0).length, b = match.players.filter(p => p.team === 1).length;
  const ready = a >= 1 && b >= 1;
  const copy = () => {
    try { void navigator.clipboard?.writeText(match.code); } catch { /* ignore */ }
    setCopied(true); window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="pt-1 space-y-3" data-testid="alias-waiting">
      <div className="p-4" style={CARD}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex-1 min-w-0" style={{ minWidth: 150 }}>
            <p className="font-mono text-[12px] text-white/65 uppercase tracking-widest">ოთახის კოდი</p>
            <button onClick={copy} aria-label="კოდის კოპირება" className="flex items-center gap-2 mt-0.5 min-h-[44px] active:scale-95 transition-transform">
              <span className="font-mono font-bold text-[26px] tracking-[0.22em]" style={{ color: ACC }} data-testid="alias-code">{match.code}</span>
              <span className="text-white/65"><IcCopy /></span>
            </button>
            <p className="font-mono text-[12px] h-4 mt-0.5" style={{ color: '#7fe0a0', opacity: copied ? 1 : 0, transition: 'opacity 150ms' }} aria-live="polite">დაკოპირდა</p>
          </div>
          {/* the guide's “?” sits 8px to the right of this button: leave it room */}
          {!amSpectator && <span style={{ marginRight: 36 }}><GameInviteButton game="alias" code={match.code} /></span>}
        </div>
        <div className="mt-2 flex items-center gap-2.5">
          <div className="flex-1 min-w-0"><CapacityBar now={match.players.length} max={match.maxPlayers} /></div>
          <span className="font-mono text-[12px] text-white/80 font-bold whitespace-nowrap">{match.players.length}/{match.maxPlayers}</span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1">
          <Meta icon={<IcTarget />}>{match.settings.targetScore} ქულამდე</Meta>
          <Meta icon={<IcClock />}>{match.settings.roundSeconds}წმ რაუნდი</Meta>
        </div>
      </div>

      <div className="flex gap-2.5">
        {[0, 1].map(t => {
          const L = teams[t]!;
          const list = match.players.filter(p => p.team === t);
          return (
            <section key={t} className="flex-1 min-w-0 rounded-2xl p-2.5" style={{ background: L.bg, border: `1px solid ${L.border}` }} data-testid={`alias-team-${t}`} aria-label={L.name}>
              <div className="flex items-center gap-1.5 px-1 pb-2 mb-1.5" style={{ borderBottom: `1px solid ${L.color}33` }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: L.color, flexShrink: 0 }} />
                <p className="font-display font-bold text-[13px] flex-1 min-w-0 truncate" style={{ color: L.color }}>{L.name}</p>
                <span className="font-mono text-[12px] text-white/70">{list.length}</span>
              </div>
              <div className="space-y-0.5">
                {list.length === 0 && <p className="font-mono text-[12px] text-white/65 text-center py-3">ცარიელია</p>}
                {list.map(p => (
                  <button key={p.userId} onClick={() => onPick(p)} className="w-full flex items-center gap-2 px-1 min-h-[44px] rounded-xl text-left active:scale-[0.98] transition-transform" style={p.userId === myId ? { background: 'rgba(255,255,255,0.07)' } : undefined}>
                    <PlayerAvatar name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={28} dim={!p.connected} />
                    <span className="flex-1 min-w-0">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono text-[12.5px] text-white/90 truncate"><TableName userId={p.userId} name={p.nickname} /></span>
                        {p.userId === myId && <span className="font-mono text-[12px] px-1.5 rounded-full flex-shrink-0" style={{ color: ACC, border: `1px solid ${ACC}66` }}>შენ</span>}
                      </span>
                      {p.userId === match.hostId && <span className="flex items-center gap-1 font-mono text-[12px] text-white/65"><CrownIcon size={10} />მფლობელი</span>}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {!amSpectator && (
        <button onClick={onSwitchTeam} data-testid="alias-switch-team" className="w-full h-11 rounded-2xl font-mono text-[13px] text-white/70 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform" style={{ border: '1px solid rgba(255,255,255,0.16)', background: 'rgba(255,255,255,0.03)' }}>
          <IcSwap />გუნდის შეცვლა
        </button>
      )}

      {isHost ? (
        <div>
          <button onClick={onStart} disabled={!ready} data-testid="alias-start" className="w-full h-12 rounded-2xl font-display font-bold text-[15px] text-white active:scale-[0.98] transition-transform disabled:opacity-40" style={{ background: GRAD }}>
            თამაშის დაწყება
          </button>
          {!ready && <p className="text-center font-mono text-[12px] text-white/65 mt-2">დასაწყებად თითო გუნდში მინიმუმ ერთი მოთამაშე სჭირდება.</p>}
        </div>
      ) : (
        <p className="text-center font-mono text-[13px] text-white/65 py-1">{amSpectator ? 'მფლობელი დაიწყებს თამაშს…' : 'ელოდები მფლობელს…'}</p>
      )}
      {error && <p className="text-center font-mono text-[12px]" style={{ color: '#ff8ca3' }} role="alert" onClick={onClearError}>{error}</p>}
    </div>
  );
}
