import { PlayerAvatar } from '@/components/alias/PlayerAvatar';
import { TableName } from '@/components/ui/tableUi';
import type { MfnState } from '@/types/mfn';
import { S, ROLE, WIN_COLOR } from './mfnStrings';
import { RoleCard } from './mfnArt';
import { RoleIcon } from './mfnIcons';
import { C, Panel, Btn, Chip, SmallLabel } from './mfnUi';

/** The end: who won, everybody's role, the way out. */
export function Results({ room, meId, isHost, spectator, onAgain, onLobby, onExit, onLog }: {
  room: MfnState; meId: string; isHost: boolean; spectator: boolean; onAgain: () => void; onLobby: () => void; onExit: () => void; onLog: () => void;
}) {
  const f = room.final;
  if (!f) return <p className="font-mono text-center" style={{ color: C.mute, padding: 30 }}>…</p>;
  const won = room.me.playing && f.winners.includes(meId);
  const col = WIN_COLOR[f.winner];
  return (
    <div className="flex flex-col" style={{ gap: 12 }} data-testid="mfn-results">
      <Panel style={{ padding: 18, textAlign: 'center', borderColor: col, background: `linear-gradient(180deg, ${col}26, ${C.panel})` }}>
        <p className="font-display font-black" style={{ fontSize: 23, margin: 0, color: col }} data-testid="mfn-winner">🏆 {S.winnerOf(f.winner)}</p>
        <p className="font-mono" style={{ fontSize: 12.5, color: C.mute, margin: '6px 0 0' }}>{S.winnerSub(f.winner)}</p>
        {room.me.playing && !spectator && <p className="font-display font-black" style={{ fontSize: 16, margin: '10px 0 0', color: won ? C.green : C.mute }} data-testid="mfn-my-result">{won ? S.youWon : S.youLost}</p>}
      </Panel>
      <div>
        <SmallLabel>{S.allRoles}</SmallLabel>
        <div className="flex flex-col" style={{ gap: 6 }}>
          {room.players.map(p => {
            const r = f.roles[p.userId]!;
            const win = f.winners.includes(p.userId);
            return (
              <Panel key={p.userId} tone={win ? 'green' : undefined} style={{ padding: '6px 10px', opacity: p.alive ? 1 : 0.8 }} testId={`mfn-final-${p.no}`}>
                <div className="flex items-center" style={{ gap: 10 }}>
                  <span className="font-mono font-bold" style={{ width: 22, textAlign: 'center', color: C.gold }}>{p.no}</span>
                  <PlayerAvatar pid={p.userId} name={p.nickname} avatar={p.avatar} avatarUrl={p.avatarUrl} frame={p.frame} size={32} />
                  <span className="font-display font-bold flex-1 min-w-0 truncate" style={{ fontSize: 14 }}><TableName userId={p.userId} name={p.nickname} />{p.userId === meId ? S.you : ''}</span>
                  {win && <span aria-hidden>🏆</span>}
                  <Chip color={ROLE[r].color}><RoleIcon role={r} size={16} />{ROLE[r].name}</Chip>
                </div>
              </Panel>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap" style={{ gap: 8 }}>{[...new Set(Object.values(f.roles))].map((r, i) => <div key={r} style={{ animation: `mfnRise .45s ${i * 0.07}s both` }}><RoleCard role={r} size={76} rotate={(i % 2 ? 1 : -1) * 1.2} /></div>)}</div>
      <Btn tone="ghost" small onClick={onLog} testId="mfn-open-log">📄 {S.fullLog}</Btn>
      {!spectator && isHost && <Btn onClick={onAgain} testId="mfn-again">{S.again}</Btn>}
      {!spectator && <Btn tone="ghost" small onClick={onLobby} testId="mfn-to-lobby">{S.toLobby}</Btn>}
      <Btn tone="ghost" small onClick={onExit} testId="mfn-exit">{S.exit}</Btn>
    </div>
  );
}
