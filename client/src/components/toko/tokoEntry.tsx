/**
 * ბადის დერბი (თოკო) — the way into an online room, on the shared table entry (components/ui/tableEntry). Derby's
 * adapter: its accent, its store (room-family, mirrored by roomEntryStore) and the one setting `toko:create` takes
 * (a duel: two players, one lake).
 */
import { TableEntry, useEntryHost, type TableEntryAdapter } from '@/components/ui/tableEntry';
import { useTokoStore } from '@/store/tokoStore';
import type { TkListItem, TkWatchItem } from '@/types/toko';
import { roomEntryStore } from './roomEntryStore';
import { ACCENT, C, Shell } from './derbyUi';

type Room = TkListItem & { isPrivate?: boolean };
type Watch = TkWatchItem & { isPrivate?: boolean };

const useTokoEntry = roomEntryStore<ReturnType<typeof useTokoStore.getState>, Room, Watch>(useTokoStore, {
  create: (s, nick, o: { duel?: boolean }) => s.createRoom(nick, o.duel === true),
  join: (s, code, nick) => s.joinRoom(code, nick),
  spectate: (s, code, nick) => s.spectateMatch(code, nick),
});

export const tokoAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'toko', name: 'ბადის დერბი', accent: ACCENT, accent2: '#1b6fa8',
  store: useTokoEntry,
  status: { isLobby: s => s === 'lobby', isLive: s => s === 'round' || s === 'results' },
  roomChips: r => [{ icon: 'users', label: r.duel ? '⚔️ დუელი' : 'ერთი ტბა ყველასთვის' }, { icon: 'clock', label: '75 წამი' }],
  createFields: [
    { kind: 'toggle', key: 'duel', label: '⚔️ დუელი', hint: 'ერთი მეგობარი — ერთი ტბა — ერთი გამარჯვებული (2 მოთამაშე)', default: false },
  ],
  texts: { playText: 'შეუერთდი ოთახს ან გამოიწვიე მეგობარი — ერთი ტბა ყველასთვის, ხმით.' },
};

/** The online page inside Derby's own frame: back goes to its menu. */
export function TokoEntry({ onBack }: { onBack: () => void }) {
  const eh = useEntryHost({ title: 'ოთახები', sub: 'ერთი ტბა ყველასთვის · ხმით' }, onBack);
  const closed = useTokoStore(s => s.closed);
  return (
    <Shell title={eh.title} sub={eh.sub} onClose={eh.onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '8px 16px 16px' }}>
          {closed && (
            <p className="font-mono text-center mb-3" role="alert" onClick={() => useTokoStore.getState().clearClosed()} style={{ fontSize: 12.5, color: C.gold, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          <TableEntry host={eh.host} adapter={tokoAdapter} onDone={() => {}} onRecord={() => {}} />
        </div>
      </div>
    </Shell>
  );
}
