/**
 * The two teams at a table of ალიასი / ვოროვსკოი: the score header (points, target, progress) and the member lists.
 * Sized in pixels, so that "large text" mode cannot stretch two columns past a 320 px phone. Declared at module level
 * and memoized: a row is never rebuilt under a finger.
 */
import { memo } from 'react';
import { TableName } from '@/components/ui/tableUi';
import { isBotId } from '@/store/tableExtras';
import type { AliasPublicState } from '@/types/alias';
import { PlayerAvatar } from './PlayerAvatar';
import { CrownIcon } from './icons';
import { fmtPts, type TeamLook } from './vorFormat';

type Player = AliasPublicState['players'][number];

export const ScoreHeader = memo(function ScoreHeader({ teams, scores, target, activeTeam }: {
  teams: TeamLook[]; scores: AliasPublicState['scores']; target: number; activeTeam: number;
}) {
  return (
    <div className="grid grid-cols-2 gap-2" data-testid="alias-scores">
      {[0, 1].map(t => {
        const team = teams[t]!;
        const on = activeTeam === t;
        const done = Math.max(0, Math.min(1, scores[t]! / Math.max(1, target)));
        return (
          <div key={t} className="min-w-0 rounded-2xl" data-active={on || undefined}
            style={{ padding: '8px 10px 10px', background: team.bg, border: `1.5px solid ${on ? team.color : 'transparent'}`, boxShadow: on ? `0 0 16px ${team.color}33` : undefined }}>
            <div className="flex items-center justify-between" style={{ gap: 6 }}>
              <span className="font-display font-bold truncate" style={{ fontSize: 13, lineHeight: 1.3, color: team.color }}>{team.name}</span>
              {on && <span className="font-display font-bold flex-shrink-0 rounded-full" style={{ fontSize: 11, lineHeight: '16px', padding: '0 7px', color: '#0a0a18', background: team.color }}>რიგი</span>}
            </div>
            <p className="font-display font-black tabular-nums" style={{ lineHeight: 1.1, margin: '1px 0 6px', color: '#fff' }}>
              <span style={{ fontSize: 30 }}>{fmtPts(scores[t]!)}</span>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'rgba(255,255,255,0.6)' }}> / {target}</span>
            </p>
            <div role="progressbar" aria-label={team.name} aria-valuemin={0} aria-valuemax={target} aria-valuenow={scores[t]!}
              style={{ height: 5, borderRadius: 3, background: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
              <div className="motion-safe:transition-[width] motion-safe:duration-500" style={{ width: `${done * 100}%`, height: '100%', borderRadius: 3, background: team.color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
});

/** One member: face (with the host's crown), name, and what is to be said about them. Tapping opens the player menu. */
export const RosterRow = memo(function RosterRow({ player: p, color, isHost, isMe, turn, turnLabel, nameColor = '#fff', onPick }: {
  player: Player; color: string; isHost: boolean; isMe: boolean;
  /** `now` is describing at this moment; `next` is the one the table is waiting for. */
  turn?: 'now' | 'next'; turnLabel?: string; nameColor?: string; onPick: (p: Player) => void;
}) {
  const notes = [isMe && 'შენ', turn && turnLabel, !p.connected && 'გათიშულია', isBotId(p.userId) && 'ბოტი'].filter(Boolean).join(' · ');
  return (
    <button type="button" onClick={() => onPick(p)} aria-label={p.nickname} aria-current={turn ? 'true' : undefined} data-testid="alias-player" data-turn={turn}
      className="w-full flex items-center text-left rounded-xl motion-safe:active:scale-[0.97] motion-safe:transition-transform"
      style={{ minHeight: 46, gap: 7, padding: '4px 5px', background: turn ? `${color}2b` : 'rgba(255,255,255,0.045)', border: `1px ${turn === 'next' ? 'dashed' : 'solid'} ${turn ? color : 'transparent'}` }}>
      <span className="relative flex-shrink-0 flex">
        <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={30} dim={!p.connected} />
        {isHost && <span aria-label="ჰოსტი" className="absolute flex" style={{ top: -5, right: -4 }}><CrownIcon size={13} /></span>}
      </span>
      <span className="min-w-0 flex-1">
        <span className="font-display font-bold" style={{
          fontSize: 13, lineHeight: 1.25, color: nameColor, opacity: p.connected ? 1 : 0.55, overflow: 'hidden', overflowWrap: 'anywhere',
          display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: notes ? 1 : 2,
        }}>
          <TableName userId={p.userId} name={p.nickname} />
        </span>
        {notes && <span className="block font-mono truncate" style={{ fontSize: 11, lineHeight: 1.3, color: p.connected ? color : 'rgba(255,255,255,0.6)' }}>{notes}</span>}
      </span>
    </button>
  );
});

/** Both member lists side by side, under their team's colour. */
export const TeamRosters = memo(function TeamRosters({ teams, players, hostId, myId, turnId, turnNow, turnLabel, onPick }: {
  teams: TeamLook[]; players: Player[]; hostId: string; myId: string;
  turnId: string | null | undefined; turnNow: boolean; turnLabel: string; onPick: (p: Player) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 items-start" data-testid="alias-rosters">
      {[0, 1].map(t => {
        const team = teams[t]!;
        const list = players.filter(p => p.team === t);
        return (
          <section key={t} className="min-w-0 rounded-2xl" aria-label={team.name}
            style={{ padding: 4, background: 'var(--vm-surface-1, rgba(255,255,255,0.04))', border: '1px solid var(--vm-hairline, rgba(255,255,255,0.1))', borderTop: `2px solid ${team.color}` }}>
            <p className="flex items-center justify-between font-display font-bold" style={{ fontSize: 12, lineHeight: 1.3, padding: '3px 6px 5px', gap: 6, color: team.color }}>
              <span className="truncate">{team.name}</span>
              <span className="flex-shrink-0" style={{ color: 'rgba(255,255,255,0.55)' }}>{list.length}</span>
            </p>
            <div className="flex flex-col" style={{ gap: 4 }}>
              {list.map(p => (
                <RosterRow key={p.userId} player={p} color={team.color} isHost={p.userId === hostId} isMe={p.userId === myId}
                  turn={p.userId === turnId ? (turnNow ? 'now' : 'next') : undefined} turnLabel={turnLabel} onPick={onPick} />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
});
