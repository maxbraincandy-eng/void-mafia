import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import type { AgState, AgListItem, AgWatchItem, AgSettings, AgWork } from '@/types/ag';

/** Must match services/agService.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: AgState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

interface AgStore {
  room: AgState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  /** The newest answer to my own taps (fresher than the table's state), with the step it belongs to. */
  work: { step: number; at: number; view: AgWork } | null;
  list: AgListItem[];
  watchList: AgWatchItem[];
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
  /** Any of the game's actions (`ag:<event>`), for the table I am at. */
  act: (event: string, data?: Record<string, unknown>) => Promise<boolean>;
  setSettings: (s: Partial<AgSettings>) => Promise<boolean>;
  tap: (t: number, cell?: number) => void;
  shoo: () => void;
  /** One act in the village's shared event; the answer says whether it counted. */
  eventTap: (t: number, cell?: number) => Promise<'hit' | 'early' | 'miss' | null>;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
}

function seat(d: AgState, prev: AgState | null): Partial<AgStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useAgStore = create<AgStore>((set, get) => {
  const enter = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    set({ busy: true, error: null });
    try { const d = unwrap<AgState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  const quick = (event: string, data: Record<string, unknown>) => {
    const { room } = get();
    if (!room) return;
    (socket as any).emit(event, { matchId: room.id, ...data }, (r: any) => {
      if (!r?.ok || !r.data) return;
      const cur = get().room;
      if (cur?.id === room.id && cur.step === room.step) set({ work: { step: room.step, at: Date.now(), view: r.data as AgWork } });
    });
  };
  const { nudge, kick, transferHost } = tableActions('ag', () => get().room?.id ?? null);
  return {
    room: null, stateAt: 0, work: null, list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    nudge, kick, transferHost,
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { try { set({ list: unwrap<AgListItem[]>(await emitWithAck<void, any>('ag:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<AgWatchItem>('ag'); if (l) set({ watchList: l }); },
    createRoom: nickname => enter('ag:create', { nickname, engine: ENGINE }),
    joinRoom: (code, nickname) => enter('ag:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('ag:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null, work: null });
      try { await emitWithAck<any, any>('ag:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    act: async (event, data = {}) => {
      const { room } = get();
      if (!room) return false;
      try { const r = await emitWithAck<any, any>(`ag:${event}`, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
      catch (e: any) { set({ error: e.message }); return false; }
    },
    setSettings: settings => get().act('settings', { settings }),
    tap: (t, cell) => quick('ag:tap', { t, cell }),
    shoo: () => quick('ag:shoo', {}),
    eventTap: (t, cell) => new Promise(resolve => {
      const { room } = get();
      if (!room) return resolve(null);
      (socket as any).emit('ag:event_tap', { matchId: room.id, t, cell }, (r: any) => resolve(r?.ok ? r.data.flash : null));
    }),
  };
});

(socket as any).on('ag:state', (d: AgState) => {
  if (left.has(d.id)) return;
  useAgStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('ag:list_update', (l: AgListItem[]) => useAgStore.setState({ list: l }));
(socket as any).on('ag:gone', (d: { id: string }) => {
  left.add(d?.id);
  useAgStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, work: null, closed: true }));
});
bindTableEvents('ag', {
  onNudged: from => useAgStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useAgStore.getState().room;
    if (r) left.add(r.id);
    useAgStore.setState({ room: null, work: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<AgState>('ag:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useAgStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useAgStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useAgStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useAgStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useAgStore.getState().joinRoom(stale.code, name);
  else useAgStore.setState({ room: null });
});
