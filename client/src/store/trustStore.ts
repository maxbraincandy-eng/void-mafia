import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { TrustState, TrustListItem, TrustWatchItem, TrustBoard, TrustSettings, Choice } from '@/types/trust';

/** Must match services/trustService.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: TrustState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface TrustStore {
  room: TrustState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  /** The clock difference to the server (ms), so that a phase's end is the same moment on every phone. */
  skew: number;
  emotes: EmoteEntry[];
  list: TrustListItem[];
  watchList: TrustWatchItem[];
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
  choose: (c: Choice) => Promise<boolean>;
  setSettings: (patch: Partial<TrustSettings>) => Promise<boolean>;
  rematch: () => Promise<void>;
  emote: (e: string) => void;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
  addBot: BotActions['addBot'];
  removeBot: BotActions['removeBot'];
  board: () => Promise<TrustBoard | null>;
}

function seat(d: TrustState, prev: TrustState | null): Partial<TrustStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useTrustStore = create<TrustStore>((set, get) => ({
  room: null, stateAt: 0, skew: 0, emotes: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,

  ...tableActions('trust', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),

  fetchList: async () => { try { set({ list: unwrap<TrustListItem[]>(await emitWithAck<void, any>('trust:list')) }); } catch { /* a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<TrustWatchItem>('trust'); if (l) set({ watchList: l }); },


  createRoom: async nickname => {
    set({ busy: true, error: null });
    try { const d = unwrap<TrustState>(await emitWithAck<any, any>('trust:create', { nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<TrustState>(await emitWithAck<any, any>('trust:join', { code, nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<TrustState>(await emitWithAck<any, any>('trust:spectate', { code, nickname })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    set({ room: null, emotes: [] });
    try { await emitWithAck<any, any>('trust:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  start: async () => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('trust:start', { matchId: room.id }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  choose: async c => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('trust:choose', { matchId: room.id, choice: c }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  setSettings: async patch => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('trust:settings', { matchId: room.id, settings: patch }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('trust:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('trust:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },
  board: async () => {
    try { return unwrap<TrustBoard>(await emitWithAck<any, any>('trust:board', { scope: 'all' })); } catch { return null; }
  },
}));

(socket as any).on('trust:state', (d: TrustState) => {
  if (left.has(d.id)) return;
  useTrustStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('trust:emote', (d: { id: string; u: string; e: string }) => {
  useTrustStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('trust:list_update', (l: TrustListItem[]) => useTrustStore.setState({ list: l }));
(socket as any).on('trust:gone', (d: { id: string }) => {
  left.add(d?.id);
  useTrustStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, emotes: [], closed: true }));
});
bindTableEvents('trust', {
  onNudged: from => useTrustStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useTrustStore.getState().room;
    if (r) left.add(r.id);
    useTrustStore.setState({ room: null, emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<TrustState>('trust:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useTrustStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useTrustStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useTrustStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useTrustStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useTrustStore.getState().joinRoom(stale.code, name);
  else useTrustStore.setState({ room: null, emotes: [] });
});
