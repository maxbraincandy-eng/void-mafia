/**
 * ყაველას თავგადასავალი — the way into an online room, on the shared table entry (components/ui/tableEntry).
 * Yavela's adapter: its accent and its store (room-family, mirrored by roomEntryStore). The engine has no settings of
 * its own (a room is a nickname and a seat), so the create screen is only the private switch.
 */
import { TableEntry, useEntryHost, type TableEntryAdapter } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useYavelaStore } from '@/store/yavelaStore';
import type { YListItem, YWatchItem } from '@/types/yavela';
import { Shell, C } from './yavelaUi';

type Room = YListItem & { status: string; isPrivate?: boolean };
type Watch = YWatchItem & { isPrivate?: boolean };

const useYavelaEntry = roomEntryStore<ReturnType<typeof useYavelaStore.getState>, Room, Watch>(useYavelaStore, {
  listStatus: 'lobby',
  create: (s, nick) => s.createRoom(nick),
  join: (s, code, nick) => s.joinRoom(code, nick),
  spectate: (s, code, nick) => s.spectateRoom(code, nick),
});

export const yavelaAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'yavela', name: 'ყაველას თავგადასავალი', accent: C.blue, accent2: '#5e5ce6',
  store: useYavelaEntry,
  status: { isLobby: s => s === 'lobby', isLive: s => s === 'round' || s === 'results' },
  roomChips: () => [],
  createFields: [],
  texts: { playText: 'შეუერთდი ოთახს და ითამაშე ერთსა და იმავე წვიმაში, ხმით.' },
};

/** The online page inside Yavela's own frame: back goes to its menu. */
export function YavelaEntry({ onBack }: { onBack: () => void }) {
  const eh = useEntryHost({ title: 'ონლაინი', sub: 'ერთსა და იმავე წვიმაში · ხმით' }, onBack);
  const closed = useYavelaStore(s => s.notice === 'closed');
  return (
    <Shell title={eh.title} sub={eh.sub} onClose={eh.onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '8px 16px 16px' }}>
          {closed && (
            <p className="font-mono text-center mb-3" role="alert" onClick={() => useYavelaStore.getState().clearNotice()} style={{ fontSize: 12.5, color: C.gold, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          <TableEntry host={eh.host} adapter={yavelaAdapter} onDone={() => {}} onRecord={() => {}} />
        </div>
      </div>
    </Shell>
  );
}
