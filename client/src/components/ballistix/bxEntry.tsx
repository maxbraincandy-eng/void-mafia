/**
 * ბალისტიქსი — the way into an online room, on the shared table entry (components/ui/tableEntry). Ballistix's adapter:
 * its accent, its store (room-family, mirrored by roomEntryStore) and the three settings its `bx:create` takes
 * (mode solo/duo, the target score from TARGETS, the arena from ARENAS: bxCore clamps them the same way on the server).
 */
import { TableEntry, useEntryHost, type TableEntryAdapter } from '@/components/ui/tableEntry';
import { roomEntryStore } from '@/components/toko/roomEntryStore';
import { useBxStore } from '@/store/bxStore';
import type { BxListItem, BxMode, BxWatchItem } from '@/types/bx';
import { Shell } from '@/components/toko/derbyUi';
import { ARENAS, ARENA_NAMES, DEFAULT_TARGET, TARGETS, type ArenaId } from './bxCore';
import { ACCENT, C } from './bxUi';

type Room = BxListItem & { isPrivate?: boolean };
type Watch = BxWatchItem & { isPrivate?: boolean };

const useBxEntry = roomEntryStore<ReturnType<typeof useBxStore.getState>, Room, Watch>(useBxStore, {
  create: (s, nick, o: { mode?: BxMode; target?: number; arena?: ArenaId }) => s.createRoom(nick, o.mode === 'duo' ? 'duo' : 'solo', { target: o.target, arena: o.arena }),
  join: (s, code, nick) => s.joinRoom(code, nick),
  spectate: (s, code, nick) => s.spectateMatch(code, nick),
});

export const bxAdapter: TableEntryAdapter<Room, Watch> = {
  prefix: 'bx', name: 'ბალისტიქსი', accent: ACCENT, accent2: '#6d4fe0',
  store: useBxEntry,
  status: { isLobby: s => s === 'lobby', isLive: s => s === 'round' || s === 'results' },
  roomChips: r => [
    { icon: 'users', label: r.mode === 'duo' ? 'დუო' : 'ყველა თავისთვის' },
    ...(r.target != null ? [{ icon: 'target' as const, label: `${r.target} ქულა`, detail: `მიზანი: ${r.target} ქულა` }] : []),
    ...(r.arena ? [{ label: ARENA_NAMES[r.arena] ?? r.arena }] : []),
  ],
  createFields: [
    { kind: 'segmented', key: 'mode', label: 'რეჟიმი', icon: 'users', default: 'solo', options: [{ value: 'solo', label: 'ყველა თავისთვის' }, { value: 'duo', label: 'დუო (ორ გუნდად)' }] },
    { kind: 'choice', key: 'target', testKey: 'target', label: 'სადამდე თამაშობთ (ქულა)', icon: 'target', values: TARGETS, default: DEFAULT_TARGET },
    { kind: 'segmented', key: 'arena', label: 'არენა', icon: 'target', default: 'classic', options: ARENAS.map(a => ({ value: a, label: ARENA_NAMES[a] })) },
  ],
  texts: { playText: 'შეუერთდი ოთახს და ითამაშე ბალისტიქსი 2–4 მოთამაშესთან ერთად, ხმით.' },
};

/** The online page inside Ballistix's own frame: back goes to its menu. */
export function BxEntry({ onBack }: { onBack: () => void }) {
  const eh = useEntryHost({ title: 'ოთახები', sub: '2–4 მოთამაშე · ხმით' }, onBack);
  const closed = useBxStore(s => s.closed);
  return (
    <Shell title={eh.title} sub={eh.sub} onClose={eh.onBack} back>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto w-full" style={{ maxWidth: 460, padding: '8px 16px 16px' }}>
          {closed && (
            <p className="font-mono text-center mb-3" role="alert" onClick={() => useBxStore.getState().clearClosed()} style={{ fontSize: 12.5, color: C.gold, padding: '8px 10px', borderRadius: 12, background: 'rgba(255,210,74,0.12)', border: '1px solid rgba(255,210,74,0.4)' }}>
              ოთახი დაიხურა — ბოლო მოთამაშემაც დატოვა.
            </p>
          )}
          <TableEntry host={eh.host} adapter={bxAdapter} onDone={() => {}} onRecord={() => {}} />
        </div>
      </div>
    </Shell>
  );
}
