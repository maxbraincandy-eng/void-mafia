import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import type { TelState, TelListItem, TelWatchItem, TelChains, Stroke } from '@/types/tel';

/** Must match services/telService.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: TelState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface TelStore {
  room: TelState | null;
  /** When the latest state arrived on this phone (ms): the "time left" in it is counted from there. */
  stateAt: number;
  /** Every chain in full, once the reveal begins (the screen shows as much as the state says) and at the end. */
  chains: TelChains | null;
  emotes: EmoteEntry[];
  list: TelListItem[];
  watchList: TelWatchItem[];
  busy: boolean;
  error: string | null;
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;
  /** The skew between this phone's clock and the server's (ms): what the server's "time left" is measured against. */
  skew: number;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  syncClock: () => Promise<void>;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  options: (o: { steps?: number; time?: number }) => Promise<boolean>;
  start: () => Promise<boolean>;
  submit: (body: { text?: string; strokes?: Stroke[] }) => Promise<boolean>;
  sendLaugh: (entry: number) => Promise<boolean>;
  hostNext: (what: 'entry' | 'chain') => Promise<void>;
  rematch: () => Promise<void>;
  emote: (e: string) => void;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
}

/** What to keep when a room (state) arrives. A match that begins again, or another room, forgets the drawings. */
function seat(d: TelState, prev: TelState | null): Partial<TelStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  const fresh = !prev || prev.id !== d.id || (prev.status !== d.status && d.status === 'lobby') || (prev.status === 'results' && d.status === 'play');
  return { room: d, stateAt: Date.now(), busy: false, closed: false, ...(fresh ? { chains: null } : {}) };
}

export const useTelStore = create<TelStore>((set, get) => ({
  room: null, stateAt: 0, chains: null, emotes: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null, skew: 0,

  ...tableActions('tel', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),

  fetchList: async () => { try { set({ list: unwrap<TelListItem[]>(await emitWithAck<void, any>('tel:list')) }); } catch { /* a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<TelWatchItem>('tel'); if (l) set({ watchList: l }); },

  /** The quickest of three answers is believed: the server's "time left" is then shown on this phone's own clock. */
  syncClock: async () => {
    let best: { rtt: number; skew: number } | null = null;
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try {
        const r = unwrap<{ now: number }>(await emitWithAck<void, any>('tel:time'));
        const t1 = Date.now();
        const rtt = t1 - t0;
        if (!best || rtt < best.rtt) best = { rtt, skew: r.now + rtt / 2 - t1 };
      } catch { /* try the next */ }
    }
    if (best) set({ skew: best.skew });
  },

  createRoom: async nickname => {
    set({ busy: true, error: null });
    try { const d = unwrap<TelState>(await emitWithAck<any, any>('tel:create', { nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<TelState>(await emitWithAck<any, any>('tel:join', { code, nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<TelState>(await emitWithAck<any, any>('tel:spectate', { code, nickname })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    set({ room: null, chains: null, emotes: [] });
    try { await emitWithAck<any, any>('tel:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  options: async o => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('tel:options', { matchId: room.id, ...o }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  start: async () => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('tel:start', { matchId: room.id }); if (!r.ok) { set({ error: r.error }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  submit: async body => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('tel:submit', { matchId: room.id, ...body }); return !!r?.ok; } catch { return false; }
  },
  sendLaugh: async entry => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('tel:laugh', { matchId: room.id, entry }); return !!r?.ok; } catch { return false; }
  },
  hostNext: async what => {
    const { room } = get();
    if (!room) return;
    try { await emitWithAck<any, any>('tel:next', { matchId: room.id, what }); } catch { /* the clock moves on anyway */ }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('tel:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('tel:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },
}));

(socket as any).on('tel:state', (d: TelState) => {
  if (left.has(d.id)) return;
  useTelStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('tel:chains', (d: TelChains) => {
  const room = useTelStore.getState().room;
  if (!room || room.id !== d.id) return;
  useTelStore.setState({ chains: d });
});
(socket as any).on('tel:emote', (d: { id: string; u: string; e: string }) => {
  useTelStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('tel:list_update', (l: TelListItem[]) => useTelStore.setState({ list: l }));
(socket as any).on('tel:gone', (d: { id: string }) => {
  left.add(d?.id);
  useTelStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, chains: null, emotes: [], closed: true }));
});
bindTableEvents('tel', {
  onNudged: from => useTelStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useTelStore.getState().room;
    if (r) left.add(r.id);
    useTelStore.setState({ room: null, chains: null, emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

/** Back after a reload or a drop: the server holds the seat, and this asks for it. */
registerMatchResume<TelState>('tel:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useTelStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useTelStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useTelStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useTelStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useTelStore.getState().joinRoom(stale.code, name);
  else useTelStore.setState({ room: null, chains: null, emotes: [] });
});
