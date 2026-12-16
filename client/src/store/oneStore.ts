import { create } from 'zustand';
import { emitWithAck } from '@/lib/socket';
import { socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { OneState, OneListItem, OneWatchItem, OneSettings } from '@/types/one';

/** Must match services/oneCore.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 2;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: OneState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

interface OneStore {
  room: OneState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  list: OneListItem[];
  watchList: OneWatchItem[];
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
  setSettings: (patch: Partial<OneSettings>) => Promise<boolean>;
  /** The exorcist's protection for the night (only he is answered). */
  act: (action: Record<string, unknown>) => Promise<boolean>;
  ready: (on: boolean) => Promise<boolean>;
  vote: (target: string) => Promise<boolean>;
  /** "ახალი რიტუალი": the same room and settings, a new game at once. */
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

function seat(d: OneState, prev: OneState | null): Partial<OneStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useOneStore = create<OneStore>((set, get) => {
  const call = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>(event, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  };
  const enter = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    set({ busy: true, error: null });
    try { const d = unwrap<OneState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  return {
    room: null, stateAt: 0, list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    ...tableActions('one', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { try { set({ list: unwrap<OneListItem[]>(await emitWithAck<void, any>('one:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<OneWatchItem>('one'); if (l) set({ watchList: l }); },
    createRoom: nickname => enter('one:create', { nickname, engine: ENGINE }),
    joinRoom: (code, nickname) => enter('one:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('one:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null });
      try { await emitWithAck<any, any>('one:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    start: () => call('one:start', {}),
    setSettings: patch => call('one:settings', { settings: patch }),
    act: action => call('one:act', { action }),
    ready: on => call('one:ready', { on }),
    vote: target => call('one:vote', { target }),
    again: () => call('one:again', {}),
  };
});

(socket as any).on('one:state', (d: OneState) => {
  if (left.has(d.id)) return;
  useOneStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('one:list_update', (l: OneListItem[]) => useOneStore.setState({ list: l }));
(socket as any).on('one:gone', (d: { id: string }) => {
  left.add(d?.id);
  useOneStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, closed: true }));
});
bindTableEvents('one', {
  onNudged: from => useOneStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useOneStore.getState().room;
    if (r) left.add(r.id);
    useOneStore.setState({ room: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<OneState>('one:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useOneStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useOneStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useOneStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useOneStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useOneStore.getState().joinRoom(stale.code, name);
  else useOneStore.setState({ room: null });
});
