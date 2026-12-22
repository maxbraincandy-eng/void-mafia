/**
 * ყინულის ბიძგი — the way into an online room, on the shared table entry (components/ui/tableEntry). Polar Push's
 * adapter: its accent, its store (room-family, mirrored by roomEntryStore) and the one setting `ice:create` takes
 * (solo, or two teams).
 */
import { TableEntry, useEntryHost, type TableEntryAdapter } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useIceStore } from '@/store/iceStore';
import type { IceListItem, IceMode, IceWatchItem } from '@/types/ice';
import { Shell } from '@/components/toko/derbyUi';
import { ACCENT, C } from './iceUi';

type Room = IceListItem & { isPrivate?: boolean };
type Watch = IceWatchItem & { isPrivate?: boolean };

const useIceEntry = roomEntryStore<ReturnType<typeof useIceStore.getState>, Room, Watch>(useIceStore, {
  create: (s, nick, o: { mode?: IceMode }) => s.createRoom(nick, o.mode === 'duo' ? 'duo' : 'solo'),
  join: (s, code, nick) => s.joinRoom(code, nick),
  spectate: (s, code, nick) => s.spectateMatch(code, nick),
});

export const iceAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'ice', name: 'ყინულის ბიძგი', accent: ACCENT, accent2: '#2b7fd6',
  store: useIceEntry,
  status: { isLobby: s => s === 'lobby', isLive: s => s === 'round' || s === 'results' },
  roomChips: r => [{ icon: 'users', label: r.mode === 'duo' ? 'დუო' : 'ყველა თავისთვის' }],
  createFields: [
    { kind: 'segmented', key: 'mode', label: 'რეჟიმი', icon: 'users', default: 'solo', options: [{ value: 'solo', label: 'ყველა თავისთვის' }, { value: 'duo', label: 'დუო (ორ გუნდად)' }] },
  ],
  texts: { playText: 'შეუერთდი ოთახს და ითამაშე ყინულის ბიძგი 4 მოთამაშემდე, ხმით.' },
};

/** The online page inside Polar Push's own frame: back goes to its menu. */
export function IceEntry({ onBack }: { onBack: () => void }) {
  const eh = useEntryHost({ title: 'ოთახები', sub: '4 მოთამაშემდე · ხმით' }, onBack);
  const closed = useIceStore(s => s.closed);
  return (
    <Shell title={eh.title} sub={eh.sub} onClose={eh.onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '8px 16px 16px' }}>
          {closed && (
            <p className="font-mono text-center mb-3" role="alert" onClick={() => useIceStore.getState().clearClosed()} style={{ fontSize: 12.5, color: C.gold, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          <TableEntry host={eh.host} adapter={iceAdapter} onDone={() => {}} onRecord={() => {}} />
        </div>
      </div>
    </Shell>
  );
}
