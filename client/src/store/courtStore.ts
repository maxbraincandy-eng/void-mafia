import { create } from 'zustand';
import { emitWithAck } from '@/lib/socket';
import { socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { CourtState, CourtListItem, CourtWatchItem } from '@/types/court';

/** Must match services/courtService.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: CourtState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

interface CourtStore {
  room: CourtState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  list: CourtListItem[];
  watchList: CourtWatchItem[];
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
  setRounds: (rounds: number) => Promise<boolean>;
  ready: () => Promise<boolean>;
  callWitness: (target: string) => Promise<boolean>;
  pick: (card: number) => Promise<boolean>;
  /** „დავასრულე“ */
  done: () => Promise<boolean>;
  object: () => Promise<boolean>;
  cut: () => Promise<boolean>;
  vote: (guilty: boolean) => Promise<boolean>;
  react: (e: string) => Promise<boolean>;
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

function seat(d: CourtState, prev: CourtState | null): Partial<CourtStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useCourtStore = create<CourtStore>((set, get) => {
  const call = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>(event, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  };
  const enter = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    set({ busy: true, error: null });
    try { const d = unwrap<CourtState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  return {
    room: null, stateAt: 0, list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    ...tableActions('court', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { try { set({ list: unwrap<CourtListItem[]>(await emitWithAck<void, any>('court:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<CourtWatchItem>('court'); if (l) set({ watchList: l }); },
    createRoom: nickname => enter('court:create', { nickname, engine: ENGINE }),
    joinRoom: (code, nickname) => enter('court:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('court:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null });
      try { await emitWithAck<any, any>('court:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    start: () => call('court:start', {}),
    setRounds: rounds => call('court:settings', { settings: { rounds } }),
    ready: () => call('court:ready', {}),
    callWitness: target => call('court:witness', { target }),
    pick: card => call('court:pick', { card }),
    done: () => call('court:done', {}),
    object: () => call('court:object', {}),
    cut: () => call('court:cut', {}),
    vote: guilty => call('court:vote', { guilty }),
    react: e => call('court:react', { e }),
    again: () => call('court:again', {}),
  };
});

(socket as any).on('court:state', (d: CourtState) => {
  if (left.has(d.id)) return;
  useCourtStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('court:list_update', (l: CourtListItem[]) => useCourtStore.setState({ list: l }));
(socket as any).on('court:gone', (d: { id: string }) => {
  left.add(d?.id);
  useCourtStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, closed: true }));
});
bindTableEvents('court', {
  onNudged: from => useCourtStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useCourtStore.getState().room;
    if (r) left.add(r.id);
    useCourtStore.setState({ room: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<CourtState>('court:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useCourtStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useCourtStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useCourtStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useCourtStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useCourtStore.getState().joinRoom(stale.code, name);
  else useCourtStore.setState({ room: null });
});
