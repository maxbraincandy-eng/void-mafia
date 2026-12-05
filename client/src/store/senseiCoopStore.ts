import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import type { CoopRoomView, CoopListItem, CoopWatchItem, CoopRole } from '@/types/senseiCoop';
import type { Sync } from '@/components/sensei/senseiCoop';

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/**
 * Rooms this screen has walked out of. The server stops sending them, but a state already on its
 * way must not put the screen back in a room it left.
 */
const left = new Set<string>();

/**
 * What the other phone says, as it arrives: waiting for the game to take it in on its next frame. It is
 * not in the store because it is far too frequent for a screen to be drawn from — the game reads it
 * sixty times a second and a store would be asked to tell React fifteen times a second about a thing
 * React does not draw.
 */
export const coopInbox = {
  states: [] as number[][],
  syncs: [] as Sync[],
  clear() { this.states.length = 0; this.syncs.length = 0; },
};

/**
 * What the two players say, as it reaches somebody who is watching: each message says who said it
 * (a watcher has no "other player" to assume) and which level it belongs to, so that what arrives a
 * moment before the screen knows a new level has begun can wait, and what is left over from the last
 * one is thrown away. Not in the store, for the same reason as the above.
 */
export const watchInbox = {
  states: [] as Array<{ r: CoopRole; s: number[]; rd: number }>,
  syncs: [] as Array<{ r: CoopRole; m: Sync; rd: number }>,
  clear() { this.states.length = 0; this.syncs.length = 0; },
};

/** Whether this person is watching the room and not playing in it. */
export function isWatching(room: CoopRoomView | null, meId: string): boolean {
  return !!room && room.spectators.some(w => w.userId === meId);
}

interface CoopStore {
  room: CoopRoomView | null;
  list: CoopListItem[];
  /** Rooms that can be watched — fetched when the watch screen opens. */
  watchList: CoopWatchItem[];
  /** Set when the room closed under somebody who was watching; shown once, then cleared. */
  notice: 'closed' | null;
  busy: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  createRoom: (nickname: string, level: number) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  /** Sit down to watch a room. Resolves true when the viewer is in. */
  spectateRoom: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  resume: () => Promise<void>;
  /** The host chooses the level and who is who. */
  config: (c: { level?: number; swap?: boolean }) => Promise<void>;
  /** The host begins a round — and, from the result of one, the next. */
  start: (level?: number) => Promise<boolean>;
  /** The host takes everybody back to the lobby. */
  toLobby: () => Promise<void>;
  sendState: (s: number[]) => void;
  sendSync: (sync: Sync) => void;
  clearNotice: () => void;
  clearError: () => void;
}

export const useSenseiCoopStore = create<CoopStore>((set, get) => ({
  room: null, list: [], watchList: [], notice: null, busy: false, error: null,

  fetchList: async () => { try { set({ list: unwrap<CoopListItem[]>(await emitWithAck<void, any>('sensei:list')) }); } catch { /* the list is a convenience */ } },
  fetchWatchList: async () => { try { set({ watchList: unwrap<CoopWatchItem[]>(await emitWithAck<void, any>('sensei:watch_list')) }); } catch { /* the list is a convenience */ } },

  createRoom: async (nickname, level) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<CoopRoomView>(await emitWithAck<any, any>('sensei:create', { nickname, level }));
      left.delete(d.id); coopInbox.clear();
      set({ room: d, busy: false, notice: null });
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<CoopRoomView>(await emitWithAck<any, any>('sensei:join', { code, nickname }));
      left.delete(d.id); coopInbox.clear();
      set({ room: d, busy: false, notice: null });
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    watchInbox.clear();
    try {
      const d = unwrap<CoopRoomView>(await emitWithAck<any, any>('sensei:spectate', { code, nickname }));
      left.delete(d.id);
      set({ room: d, busy: false, notice: null });
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    set({ room: null });
    coopInbox.clear(); watchInbox.clear();
    try { await emitWithAck<any, any>('sensei:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  resume: async () => {
    if (get().room) return;
    try {
      const d = unwrap<CoopRoomView | null>(await emitWithAck<void, any>('sensei:resume'));
      if (d && !left.has(d.id)) set({ room: d });
    } catch { /* offline; the next open asks again */ }
  },
  config: async c => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('sensei:config', { matchId: room.id, ...c }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  start: async level => {
    const { room } = get();
    if (!room) return false;
    try {
      const r = await emitWithAck<any, any>('sensei:start', { matchId: room.id, level });
      if (!r.ok) { set({ error: r.error }); return false; }
      return true;
    } catch (e: any) { set({ error: e.message }); return false; }
  },
  toLobby: async () => {
    const { room } = get();
    if (!room) return;
    try { await emitWithAck<any, any>('sensei:lobby', { matchId: room.id }); } catch { /* the room state will say */ }
  },

  sendState: s => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).volatile.emit('sensei:state', { matchId: room.id, s }); } catch { /* ignore */ }
  },
  sendSync: sync => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('sensei:sync', { matchId: room.id, sync }); } catch { /* ignore */ }
  },
  clearNotice: () => set({ notice: null }),
  clearError: () => set({ error: null }),
}));

(socket as any).on('sensei:room', (d: CoopRoomView) => {
  if (left.has(d.id)) return;
  useSenseiCoopStore.setState(s => (s.room && s.room.id !== d.id ? {} : { room: d }));
});
(socket as any).on('sensei:peer_state', (d: { s: number[] }) => {
  coopInbox.states.push(d.s);
  if (coopInbox.states.length > 12) coopInbox.states.splice(0, coopInbox.states.length - 12);
});
(socket as any).on('sensei:peer_sync', (d: Sync) => {
  coopInbox.syncs.push(d);
  if (coopInbox.syncs.length > 300) coopInbox.syncs.splice(0, coopInbox.syncs.length - 300);
});
(socket as any).on('sensei:list_update', (l: CoopListItem[]) => useSenseiCoopStore.setState({ list: l }));
(socket as any).on('sensei:watch_state', (d: { r: CoopRole; s: number[]; rd: number }) => {
  if (!d || !Array.isArray(d.s)) return;
  watchInbox.states.push(d);
  if (watchInbox.states.length > 40) watchInbox.states.splice(0, watchInbox.states.length - 40);
});
(socket as any).on('sensei:watch_sync', (d: { r: CoopRole; m: Sync; rd: number }) => {
  if (!d || !d.m) return;
  watchInbox.syncs.push(d);
  if (watchInbox.syncs.length > 600) watchInbox.syncs.splice(0, watchInbox.syncs.length - 600);
});
// The last player went while somebody was watching: the room is over.
(socket as any).on('sensei:gone', (d: { id: string }) => {
  left.add(d?.id);
  watchInbox.clear();
  useSenseiCoopStore.setState(s => (s.room?.id === d?.id ? { room: null, notice: 'closed' } : {}));
});

/**
 * Back after a reload or a drop: the server holds the seat, and this asks for it. A lobby that forgot
 * us is walked back into by its code; a round in progress is taken up where it is.
 */
registerMatchResume<CoopRoomView>('sensei:resume', d => {
  if (d) { if (!left.has(d.id)) useSenseiCoopStore.setState({ room: d }); return; }
  const stale = useSenseiCoopStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  const me = useAuthStore.getState().profile?.id ?? (socket as any).id ?? '';
  // A watcher who dropped is not held a place: sit down to watch again, unless the room is gone.
  if (isWatching(stale, me)) {
    void useSenseiCoopStore.getState().spectateRoom(stale.code, name).then(ok => { if (!ok) useSenseiCoopStore.setState({ room: null, error: null, notice: 'closed' }); });
    return;
  }
  if (stale.status === 'lobby') void useSenseiCoopStore.getState().joinRoom(stale.code, name);
  else useSenseiCoopStore.setState({ room: null });
});
