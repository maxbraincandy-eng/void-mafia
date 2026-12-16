import { create } from 'zustand';
import { emitWithAck } from '@/lib/socket';
import { socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { GspState, GspListItem, GspWatchItem, GspSettings } from '@/types/gsp';

/** Must match services/gspCore.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: GspState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

interface GspStore {
  room: GspState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  list: GspListItem[];
  watchList: GspWatchItem[];
  busy: boolean;
  error: string | null;
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  start: () => Promise<boolean>;
  setSettings: (patch: Partial<GspSettings>) => Promise<boolean>;
  /** A Gossiper's night choice: `{ target }` and / or `{ rumor }` (only he is answered). */
  act: (action: Record<string, unknown>) => Promise<boolean>;
  ready: (on: boolean) => Promise<boolean>;
  vote: (target: string) => Promise<boolean>;
  /** "🙈 არ მინდა ჩემზე ჭორები": my own switch (lobby only). */
  setPrivacy: (on: boolean) => Promise<boolean>;
  /** "ახალი ღამე": the same room and settings, a new game at once. */
  again: () => Promise<boolean>;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
  addBot: BotActions['addBot'];
  removeBot: BotActions['removeBot'];
}

function seat(d: GspState, prev: GspState | null): Partial<GspStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useGspStore = create<GspStore>((set, get) => {
  const call = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>(event, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  };
  const enter = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    set({ busy: true, error: null });
    try { const d = unwrap<GspState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  return {
    room: null, stateAt: 0, list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    ...tableActions('gsp', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { try { set({ list: unwrap<GspListItem[]>(await emitWithAck<void, any>('gsp:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<GspWatchItem>('gsp'); if (l) set({ watchList: l }); },
    createRoom: nickname => enter('gsp:create', { nickname, engine: ENGINE }),
    joinRoom: (code, nickname) => enter('gsp:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('gsp:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null });
      try { await emitWithAck<any, any>('gsp:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    start: () => call('gsp:start', {}),
    setSettings: patch => call('gsp:settings', { settings: patch }),
    act: action => call('gsp:act', { action }),
    setPrivacy: on => call('gsp:privacy', { on }),
    ready: on => call('gsp:ready', { on }),
    vote: target => call('gsp:vote', { target }),
    again: () => call('gsp:again', {}),
  };
});

(socket as any).on('gsp:state', (d: GspState) => {
  if (left.has(d.id)) return;
  useGspStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('gsp:list_update', (l: GspListItem[]) => useGspStore.setState({ list: l }));
(socket as any).on('gsp:gone', (d: { id: string }) => {
  left.add(d?.id);
  useGspStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, closed: true }));
});
bindTableEvents('gsp', {
  onNudged: from => useGspStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useGspStore.getState().room;
    if (r) left.add(r.id);
    useGspStore.setState({ room: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<GspState>('gsp:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useGspStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useGspStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useGspStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useGspStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useGspStore.getState().joinRoom(stale.code, name);
  else useGspStore.setState({ room: null });
});
