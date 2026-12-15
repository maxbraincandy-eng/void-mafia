import { create } from 'zustand';
import { emitWithAck } from '@/lib/socket';
import { socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { BnkState, BnkListItem, BnkWatchItem, BnkSettings } from '@/types/bnk';

/** Must match services/bnkCore.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: BnkState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

interface BnkStore {
  room: BnkState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  list: BnkListItem[];
  watchList: BnkWatchItem[];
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
  setSettings: (patch: Partial<BnkSettings>) => Promise<boolean>;
  /** Open one of my cards in the reveal phase. */
  reveal: (cat: string) => Promise<boolean>;
  /** The speaker is done. */
  endTurn: () => Promise<boolean>;
  /** The special card, with what it needs (a player, a card kind). */
  special: (args: { target?: string; cat?: string }) => Promise<boolean>;
  ready: (on: boolean) => Promise<boolean>;
  vote: (target: string) => Promise<boolean>;
  /** "კიდევ ერთი თამაში": the same room, a new game at once. */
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

function seat(d: BnkState, prev: BnkState | null): Partial<BnkStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useBnkStore = create<BnkStore>((set, get) => {
  const call = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>(event, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  };
  const enter = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    set({ busy: true, error: null });
    try { const d = unwrap<BnkState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  return {
    room: null, stateAt: 0, list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    ...tableActions('bnk', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { try { set({ list: unwrap<BnkListItem[]>(await emitWithAck<void, any>('bnk:list')) }); } catch { /* a convenience */ } },
    fetchWatchList: async () => { const l = await fetchWatchItems<BnkWatchItem>('bnk'); if (l) set({ watchList: l }); },
    createRoom: nickname => enter('bnk:create', { nickname, engine: ENGINE }),
    joinRoom: (code, nickname) => enter('bnk:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('bnk:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null });
      try { await emitWithAck<any, any>('bnk:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    start: () => call('bnk:start', {}),
    setSettings: patch => call('bnk:settings', { settings: patch }),
    reveal: cat => call('bnk:reveal', { cat }),
    endTurn: () => call('bnk:end_turn', {}),
    special: args => call('bnk:special', args),
    ready: on => call('bnk:ready', { on }),
    vote: target => call('bnk:vote', { target }),
    again: () => call('bnk:again', {}),
  };
});

(socket as any).on('bnk:state', (d: BnkState) => {
  if (left.has(d.id)) return;
  useBnkStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('bnk:list_update', (l: BnkListItem[]) => useBnkStore.setState({ list: l }));
(socket as any).on('bnk:gone', (d: { id: string }) => {
  left.add(d?.id);
  useBnkStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, closed: true }));
});
bindTableEvents('bnk', {
  onNudged: from => useBnkStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useBnkStore.getState().room;
    if (r) left.add(r.id);
    useBnkStore.setState({ room: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<BnkState>('bnk:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useBnkStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useBnkStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useBnkStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useBnkStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useBnkStore.getState().joinRoom(stale.code, name);
  else useBnkStore.setState({ room: null });
});
