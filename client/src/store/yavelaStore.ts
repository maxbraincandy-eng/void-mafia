import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import type { YState, YListItem, YLiveRow, YMine, YBoard, YSoloRun, YSoloDone, YCounts, YWatchItem } from '@/types/yavela';

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/**
 * Rooms this screen has walked out of. The server stops sending them, but a state already on its
 * way must not put the screen back in a room it left.
 */
const left = new Set<string>();

/**
 * Where each player's thumb is, as the server last said — for somebody watching. It is read by the
 * arena sixty times a second and told about fifty times a second by the server, so it is not in the
 * store: a store would be asked to tell React about a thing React does not draw.
 */
export const watchPos = {
  x: new Map<string, number>(),
  clear() { this.x.clear(); },
};

// A handle for tests in the browser, in development only: a production build does not contain it.
if (import.meta.env.DEV && typeof window !== 'undefined') (window as unknown as Record<string, unknown>).__yavelaWatch = watchPos;

/** Whether this person is watching the room and not playing in it. */
export function isWatching(room: YState | null, meId: string): boolean {
  return !!room && room.spectators.some(w => w.userId === meId);
}

/** Who this screen is: the profile, or — for a guest — the socket, which is what the server calls them. */
export function myId(): string { return useAuthStore.getState().profile?.id ?? (socket as any).id ?? ''; }

interface YavelaStore {
  room: YState | null;
  /** The server's clock minus ours, as measured when the latest state arrived. */
  offset: number;
  live: YLiveRow[];
  list: YListItem[];
  /** Rooms that can be watched — fetched when the watch screen opens. */
  watchList: YWatchItem[];
  /** Set when the room closed under somebody who was watching; shown once, then cleared. */
  notice: 'closed' | null;
  me: { saved: boolean; stats: YMine | null } | null;
  board: YBoard | null;
  busy: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  fetchMe: () => Promise<void>;
  fetchBoard: (scope: 'top' | 'all') => Promise<void>;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  /** Sit down to watch a room. Resolves true when the viewer is in. */
  spectateRoom: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  /** Ask whether the server still holds a seat for us — after a reload, say. */
  resume: () => Promise<void>;
  startRound: () => Promise<void>;
  rematch: () => Promise<void>;
  report: (c: { counts: YCounts; hits: number; ms: number }, final?: boolean) => void;
  /** Where the thumb is, for whoever is watching. Does nothing when nobody is. */
  sendPos: (x: number) => void;
  clearNotice: () => void;
  soloStart: () => Promise<YSoloRun | null>;
  soloFinish: (runId: string, c: { counts: YCounts; hits: number; ms: number }) => Promise<YSoloDone | null>;
  clearError: () => void;
}

const nowOffset = (d: YState) => d.serverNow - Date.now();

export const useYavelaStore = create<YavelaStore>((set, get) => ({
  room: null, offset: 0, live: [], list: [], watchList: [], notice: null, me: null, board: null, busy: false, error: null,

  fetchList: async () => { try { set({ list: unwrap<YListItem[]>(await emitWithAck<void, any>('yavela:list')) }); } catch { /* the list is a convenience */ } },
  fetchWatchList: async () => { try { set({ watchList: unwrap<YWatchItem[]>(await emitWithAck<void, any>('yavela:watch_list')) }); } catch { /* the list is a convenience */ } },
  fetchMe: async () => { try { set({ me: unwrap(await emitWithAck<void, any>('yavela:me')) }); } catch { /* shown as nothing held yet */ } },
  fetchBoard: async scope => {
    try { set({ board: unwrap<YBoard>(await emitWithAck<any, any>('yavela:board', { scope })) }); }
    catch (e: any) { set({ error: e.message }); }
  },

  createRoom: async nickname => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<YState>(await emitWithAck<any, any>('yavela:create', { nickname }));
      left.delete(d.id);
      set({ room: d, offset: nowOffset(d), live: [], busy: false, notice: null });
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<YState>(await emitWithAck<any, any>('yavela:join', { code, nickname }));
      left.delete(d.id);
      set({ room: d, offset: nowOffset(d), live: [], busy: false, notice: null });
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<YState>(await emitWithAck<any, any>('yavela:spectate', { code, nickname }));
      left.delete(d.id); watchPos.clear();
      set({ room: d, offset: nowOffset(d), live: [], busy: false, notice: null });
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    watchPos.clear();
    set({ room: null, live: [] });
    try { await emitWithAck<any, any>('yavela:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  resume: async () => {
    if (get().room) return;
    try {
      const d = unwrap<YState | null>(await emitWithAck<void, any>('yavela:resume'));
      if (d && !left.has(d.id)) set({ room: d, offset: nowOffset(d), live: [] });
    } catch { /* offline; the next open asks again */ }
  },
  startRound: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('yavela:start', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('yavela:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  report: (c, final) => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('yavela:report', { matchId: room.id, counts: c.counts, hits: c.hits, ms: c.ms, final: !!final }); } catch { /* ignore */ }
  },

  soloStart: async () => {
    try { return unwrap<YSoloRun>(await emitWithAck<void, any>('yavela:solo_start')); } catch (e: any) { set({ error: e.message }); return null; }
  },
  soloFinish: async (runId, c) => {
    try { return unwrap<YSoloDone>(await emitWithAck<any, any>('yavela:solo_finish', { runId, counts: c.counts, hits: c.hits, ms: c.ms })); }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  sendPos: x => {
    const { room } = get();
    if (!room || room.status !== 'round' || room.spectators.length === 0) return;
    try { (socket as any).volatile.emit('yavela:pos', { matchId: room.id, x }); } catch { /* ignore */ }
  },
  clearNotice: () => set({ notice: null }),
  clearError: () => set({ error: null }),
}));

(socket as any).on('yavela:state', (d: YState) => {
  if (left.has(d.id)) return;
  useYavelaStore.setState(s => (s.room && s.room.id !== d.id ? {} : { room: d, offset: nowOffset(d) }));
});
(socket as any).on('yavela:live', (d: { id: string; rows: YLiveRow[] }) => {
  useYavelaStore.setState(s => (s.room?.id === d.id ? { live: d.rows } : {}));
});
(socket as any).on('yavela:list_update', (l: YListItem[]) => useYavelaStore.setState({ list: l }));
(socket as any).on('yavela:pos', (d: { u: string; x: number }) => { if (typeof d?.u === 'string' && typeof d.x === 'number') watchPos.x.set(d.u, d.x); });
// The last player went while somebody was watching: the room is over.
(socket as any).on('yavela:gone', (d: { id: string }) => {
  left.add(d?.id);
  useYavelaStore.setState(s => (s.room?.id === d?.id ? { room: null, live: [], notice: 'closed' } : {}));
});

/**
 * Back after a reload or a drop: the server holds the seat, and this asks for it. A lobby that
 * forgot us is walked back into by its code; anything later is over.
 */
registerMatchResume<YState>('yavela:resume', d => {
  if (d) { if (!left.has(d.id)) useYavelaStore.setState({ room: d, offset: nowOffset(d) }); return; }
  const stale = useYavelaStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  // A watcher who dropped is not held a place: sit down to watch again, unless the room is gone.
  if (isWatching(stale, myId())) {
    void useYavelaStore.getState().spectateRoom(stale.code, name).then(ok => { if (!ok) useYavelaStore.setState({ room: null, live: [], error: null, notice: 'closed' }); });
    return;
  }
  if (stale.status === 'lobby') void useYavelaStore.getState().joinRoom(stale.code, name);
  else useYavelaStore.setState({ room: null, live: [] });
});
