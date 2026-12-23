/** ალიასი — the waiting lobby: the shared table waiting room with two teams side by side. */
import { useState } from 'react';
import { TableWaitingRoom } from '@/components/ui/tableEntry';
import { Button } from '@/components/ui/kit';
import { RosterRow } from './TeamBoard';
import { AliasSettingsSheet, settingsChips, narrowNote } from './AliasSettings';
import type { AliasPublicState } from '@/types/alias';
import type { TeamLook } from './vorFormat';

type Player = AliasPublicState['players'][number];

export function AliasWaitingRoom({ match, teams, amSpectator, isHost, error, onClearError, onPick, onSwitchTeam, onStart }: {
  match: AliasPublicState; teams: TeamLook[]; amSpectator: boolean; isHost: boolean; error: string | null;
  onClearError: () => void; onPick: (p: Player) => void; onSwitchTeam: () => void; onStart: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const narrow = isHost ? narrowNote(match.deckInfo) : null;
  return (
    <>
    <TableWaitingRoom<Player>
      prefix="alias" accent="#4d9fff" layout="teams" teams={teams} rule={{ minPlayers: 2, minPerTeam: 1 }}
      code={match.code} hostId={match.hostId} myUserId={match.myUserId} maxPlayers={match.maxPlayers} players={match.players}
      chips={settingsChips(match.settings)}
      playerRow={p => <RosterRow player={p} color={teams[p.team]!.color} isHost={p.userId === match.hostId} isMe={p.userId === match.myUserId} onPick={onPick} />}
      belowPlayers={isHost && !amSpectator ? (
        <div>
          <Button variant="tonal" accent="#4d9fff" icon="settings" block onClick={() => setEditing(true)} data-testid="alias-settings-open">თამაშის პარამეტრები</Button>
          {narrow && <p className="font-mono text-center" style={{ fontSize: 12, lineHeight: 1.4, color: '#f5c542', marginTop: 6 }}>{narrow}</p>}
        </div>
      ) : undefined}
      amSpectator={amSpectator} isHost={isHost} error={error} onClearError={onClearError} onPick={onPick} onSwitchTeam={onSwitchTeam} onStart={onStart} />
    {editing && isHost && <AliasSettingsSheet match={match} onClose={() => setEditing(false)} />}
    </>
  );
}
