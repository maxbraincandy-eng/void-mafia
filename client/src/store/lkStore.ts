import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import type { LkState, LkListItem, LkWatchItem, LkSettings } from '@/types/lk';

/** Must match services/lkCore.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: LkState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface LkStore {
  room: LkState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  emotes: EmoteEntry[];
  list: LkListItem[];
  watchList: LkWatchItem[];
  busy: boolean;
  error: string | null;
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;
  /** A line said to the whole table ("the host ended the game"). */
  toast: { text: string; at: number } | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  start: () => Promise<boolean>;
  roll: () => Promise<boolean>;
  move: (piece: number) => Promise<boolean>;
  setSettings: (patch: Partial<LkSettings>) => Promise<boolean>;
  addBot: () => Promise<boolean>;
  removeBot: (botId: string) => Promise<boolean>;
  setAuto: (on: boolean) => Promise<boolean>;
  terminate: () => Promise<boolean>;
  rematch: () => Promise<boolean>;
  toLobby: () => Promise<boolean>;
  emote: (e: string) => void;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
}

function seat(d: LkState, prev: LkState | null): Partial<LkStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useLkStore = create<LkStore>((set, get) => {
  /** A request about the room we are in. */
  const ask = async (event: string, extra: Record<string, unknown> = {}): Promise<boolean> => {
    const { room } = get();
    if (!room) return false;
    try {
      const r = await emitWithAck<any, any>(`lk:${event}`, { matchId: room.id, ...extra });
      if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; }
      return true;
    } catch (e: any) { set({ error: e.message }); return false; }
  };
  return {
    room: null, stateAt: 0, emotes: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null, toast: null,

    ...tableActions('lk', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),

    fetchList: async () => { try { set({ list: unwrap<LkListItem[]>(await emitWithAck<void, any>('lk:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<LkWatchItem>('lk'); if (l) set({ watchList: l }); },

    createRoom: async nickname => {
      set({ busy: true, error: null });
      try { const d = unwrap<LkState>(await emitWithAck<any, any>('lk:create', { nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
      catch (e: any) { set({ busy: false, error: e.message }); return false; }
    },
    joinRoom: async (code, nickname) => {
      set({ busy: true, error: null });
      try { const d = unwrap<LkState>(await emitWithAck<any, any>('lk:join', { code, nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
      catch (e: any) { set({ busy: false, error: e.message }); return false; }
    },
    spectateMatch: async (code, nickname) => {
      set({ busy: true, error: null });
      try { const d = unwrap<LkState>(await emitWithAck<any, any>('lk:spectate', { code, nickname })); set(seat(d, get().room)); return true; }
      catch (e: any) { set({ busy: false, error: e.message }); return false; }
    },
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null, emotes: [] });
      try { await emitWithAck<any, any>('lk:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    start: () => ask('start'),
    roll: () => ask('roll'),
    move: piece => ask('move', { piece }),
    setSettings: settings => ask('settings', { settings }),
    addBot: () => ask('bot_add'),
    removeBot: botId => ask('bot_remove', { botId }),
    setAuto: on => ask('auto', { on }),
    terminate: () => ask('terminate'),
    rematch: () => ask('rematch'),
    toLobby: () => ask('lobby'),
    emote: e => {
      const { room } = get();
      if (!room) return;
      try { (socket as any).emit('lk:emote', { matchId: room.id, e }); } catch { /* ignore */ }
    },
  };
});

(socket as any).on('lk:state', (d: LkState) => {
  if (left.has(d.id)) return;
  useLkStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('lk:emote', (d: { id: string; u: string; e: string }) => {
  useLkStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('lk:notice', (d: { id: string; text: string }) => {
  if (!d.text || (d as { key?: string }).key) return; // the table dock shows who dropped (key) and clears it
  useLkStore.setState(s => (s.room?.id === d.id ? { toast: { text: String(d.text ?? ''), at: Date.now() } } : {}));
});
(socket as any).on('lk:list_update', (l: LkListItem[]) => useLkStore.setState({ list: l }));
(socket as any).on('lk:gone', (d: { id: string }) => {
  left.add(d?.id);
  useLkStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, emotes: [], closed: true }));
});
bindTableEvents('lk', {
  onNudged: from => useLkStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useLkStore.getState().room;
    if (r) left.add(r.id);
    useLkStore.setState({ room: null, emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<LkState>('lk:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useLkStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useLkStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useLkStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useLkStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useLkStore.getState().joinRoom(stale.code, name);
  else useLkStore.setState({ room: null, emotes: [] });
});
