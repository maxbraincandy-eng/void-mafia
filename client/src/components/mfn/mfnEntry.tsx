/**
 * მაფიის ღამე — the way into an online room, on the shared table entry (components/ui/tableEntry). The game stays hidden
 * (MFN_VISIBLE), this only changes how its rooms page works. Its store has one list (`mfn:watch_list`: every public room,
 * running or not, with `canPlay` / `canWatch`), so the play list is the rooms with a seat and the watch list is all of them.
 * `mfn:create` takes the number of seats (4-16); the room's name is the lobby's setting (the host renames it there).
 */
import { TableEntry, useEntryHost, type TableEntryAdapter } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useMfnStore } from '@/store/mfnStore';
import type { MfnListItem } from '@/types/mfn';
import { S } from './mfnStrings';
import { C, Frame } from './mfnUi';

type Room = MfnListItem & { isPrivate?: boolean };
type Watch = Room & { spectatorCount: number };

const useMfnEntry = roomEntryStore<ReturnType<typeof useMfnStore.getState>, Room, Watch>(useMfnStore as any, {
  mapList: l => (l as MfnListItem[]).filter(m => m.canPlay),
  mapWatch: l => l as Watch[],
  create: (s, nick, o: { maxPlayers?: number }) => s.createRoom(nick, { maxPlayers: o.maxPlayers }),
  join: (s, code, nick) => s.joinRoom(code, nick),
  spectate: (s, code, nick) => s.spectateMatch(code, nick),
});

export const mfnAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'mfn', name: S.title, accent: C.gold, accent2: '#e0842a',
  store: useMfnEntry,
  status: { isLobby: s => s === 'lobby', isLive: s => s === 'play' || s === 'results' },
  roomChips: r => [{ label: r.name }, ...(r.bots > 0 ? [{ icon: 'users' as const, label: `🤖 ${r.bots}` }] : [])],
  createFields: [
    { kind: 'stepper', key: 'maxPlayers', label: S.maxPlayers, icon: 'users', min: 4, max: 16, default: 12 },
  ],
};

/** The online page inside the game's own frame: back goes to its home. */
export function MfnEntry({ onBack }: { onBack: () => void }) {
  const closed = useMfnStore(s => s.closed);
  const eh = useEntryHost({ title: S.rooms, sub: S.roomsSub }, onBack);
  return (
    <Frame title={eh.title} sub={eh.sub} onBack={eh.onBack}>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '6px 16px 24px' }}>
          {closed && <p className="font-mono text-center mb-3" role="alert" onClick={() => useMfnStore.getState().clearClosed()} style={{ fontSize: 12.5, color: '#ffe9b0', margin: 0, padding: '8px 10px', borderRadius: 12, background: 'rgba(240,162,54,.18)', border: '1px solid rgba(240,162,54,.5)' }}>{S.closed}</p>}
          <TableEntry host={eh.host} adapter={mfnAdapter} onDone={() => {}} onRecord={() => {}} />
        </div>
      </div>
    </Frame>
  );
}
