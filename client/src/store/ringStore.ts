import { create } from 'zustand';
import { emitWithAck } from '@/lib/socket';
import { socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import type { RingState, RingListItem, RingWatchItem, RingSettings } from '@/types/ring';

/** Must match services/ringService.ts. */
export const ENGINE = 1;
function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }
/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();
export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);

interface RingStore {
  room: RingState | null;
  stateAt: number;
  list: RingListItem[]; watchList: RingWatchItem[];
  busy: boolean; error: string | null; closed: boolean;
  notice: TableNotice | null; nudgedBy: Nudge | null;
  fetchList: () => Promise<void>; fetchWatchList: () => Promise<void>;
  createRoom: (nickname: string) => Promise<boolean>; joinRoom: (code: string, nickname: string) => Promise<boolean>; spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  /** Any in-room action; resolves to the server's data, or null when refused (the reason is in `error`). */
  act: (event: string, data?: Record<string, unknown>) => Promise<{ data: any } | null>;
  setSettings: (patch: Partial<RingSettings>) => void;
  clearClosed: () => void; clearError: () => void;
  clearNotice: TableStore['clearNotice']; nudge: TableStore['nudge']; kick: TableStore['kick']; transferHost: TableStore['transferHost'];
}

function seat(d: RingState, prev: RingState | null): Partial<RingStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useRingStore = create<RingStore>((set, get) => {
  const enter = async (event: string, data: Record<string, unknown>) => {
    set({ busy: true, error: null });
    try { const d = unwrap<RingState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  const act: RingStore['act'] = async (event, data = {}) => {
    const { room } = get();
    if (!room) return null;
    try {
      const r = await emitWithAck<any, any>(`ring:${event}`, { matchId: room.id, ...data });
      if (!r?.ok) { set({ error: r?.error ?? 'error' }); return null; }
      set({ error: null });
      return { data: r.data };
    } catch (e: any) { set({ error: e.message }); return null; }
  };
  return {
    room: null, stateAt: 0, list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    ...tableActions('ring', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { try { set({ list: unwrap<RingListItem[]>(await emitWithAck<void, any>('ring:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<RingWatchItem>('ring'); if (l) set({ watchList: l }); },
    createRoom: nickname => enter('ring:create', { nickname, engine: ENGINE }),
    joinRoom: (code, nickname) => enter('ring:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('ring:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null });
      try { await emitWithAck<any, any>('ring:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes */ }
    },
    act,
    setSettings: settings => { void act('settings', { settings }); },
  };
});

(socket as any).on('ring:state', (d: RingState) => {
  if (left.has(d.id)) return;
  useRingStore.setState(s => (s.room && s.room.id !== d.id ? {} : seat(d, s.room)));
});
(socket as any).on('ring:list_update', (l: RingListItem[]) => useRingStore.setState({ list: l }));
(socket as any).on('ring:gone', (d: { id: string }) => {
  left.add(d?.id);
  useRingStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, closed: true }));
});
bindTableEvents('ring', {
  onNudged: from => useRingStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useRingStore.getState().room;
    if (r) left.add(r.id);
    useRingStore.setState({ room: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<RingState>('ring:resume', d => {
  if (d) {
    if (!left.has(d.id)) useRingStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useRingStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  const st = useRingStore.getState();
  if (stale.amSpectator) void st.spectateMatch(stale.code, name).then(ok => { if (!ok) useRingStore.setState({ room: null, closed: true }); });
  else if (stale.status === 'lobby') void st.joinRoom(stale.code, name);
  else useRingStore.setState({ room: null });
});

// An invite link (`?ring=CODE`): kept here until the app has a signed-in person to seat.
let linkCode: string | null = null;
try { linkCode = new URLSearchParams(window.location.search).get('ring'); } catch { /* no window */ }
export async function joinFromLink(nickname: string): Promise<boolean> {
  const code = linkCode;
  if (!code) return false;
  linkCode = null;
  try { const u = new URL(window.location.href); u.searchParams.delete('ring'); window.history.replaceState(null, '', u.pathname + u.search + u.hash); } catch { /* keep the address */ }
  return useRingStore.getState().joinRoom(code, nickname);
}
