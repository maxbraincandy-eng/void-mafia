/** ალიასი — the waiting lobby: the shared table waiting room with two teams side by side. */
import { TableWaitingRoom } from '@/components/ui/tableEntry';
import type { AliasPublicState } from '@/types/alias';
import type { TeamLook } from './vorFormat';

type Player = AliasPublicState['players'][number];

export function AliasWaitingRoom({ match, teams, amSpectator, isHost, error, onClearError, onPick, onSwitchTeam, onStart }: {
  match: AliasPublicState; teams: TeamLook[]; amSpectator: boolean; isHost: boolean; error: string | null;
  onClearError: () => void; onPick: (p: Player) => void; onSwitchTeam: () => void; onStart: () => void;
}) {
  return (
    <TableWaitingRoom<Player>
      prefix="alias" accent="#4d9fff" layout="teams" teams={teams} rule={{ minPlayers: 2, minPerTeam: 1 }}
      code={match.code} hostId={match.hostId} myUserId={match.myUserId} maxPlayers={match.maxPlayers} players={match.players}
      chips={[{ icon: 'target', label: `${match.settings.targetScore} ქულამდე` }, { icon: 'clock', label: `${match.settings.roundSeconds}წმ რაუნდი` }]}
      amSpectator={amSpectator} isHost={isHost} error={error} onClearError={onClearError} onPick={onPick} onSwitchTeam={onSwitchTeam} onStart={onStart} />
  );
}
