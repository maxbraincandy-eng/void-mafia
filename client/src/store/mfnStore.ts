import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { MfnState, MfnListItem, MfnSettings, MfnAct } from '@/types/mfn';

/** Must match services/mfnCore.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: MfnState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

export interface CreateOpts { name?: string; maxPlayers?: number; isPrivate?: boolean }

interface MfnStore {
  room: MfnState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  list: MfnListItem[];
  busy: boolean;
  error: string | null;
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;

  fetchList: () => Promise<void>;
  createRoom: (nickname: string, opts?: CreateOpts) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  start: () => Promise<boolean>;
  setSettings: (patch: Partial<MfnSettings>) => Promise<boolean>;
  /** A night choice (target null takes it back). Only I am answered. */
  act: (kind: MfnAct, target: string | null) => Promise<boolean>;
  nominate: (target: string | null) => Promise<boolean>;
  claim: (role: string) => Promise<boolean>;
  endTurn: () => Promise<boolean>;
  /** Don mode: the closer's one or two of the nominated, put to the vote. */
  splitPick: (ids: string[]) => Promise<boolean>;
  skip: (on: boolean) => Promise<boolean>;
  /** A vote: a nominee's id, '' to abstain, 'yes' / 'no' in the people's decision. */
  vote: (target: string) => Promise<boolean>;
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

function seat(d: MfnState, prev: MfnState | null): Partial<MfnStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useMfnStore = create<MfnStore>((set, get) => {
  const call = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>(event, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  };
  const enter = async (event: string, data: Record<string, unknown>): Promise<boolean> => {
    set({ busy: true, error: null });
    try { const d = unwrap<MfnState>(await emitWithAck<any, any>(event, data)); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  };
  return {
    room: null, stateAt: 0, list: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,
    ...tableActions('mfn', () => get().room?.id ?? null),
    clearNotice: () => set({ notice: null }),
    clearClosed: () => set({ closed: false }),
    clearError: () => set({ error: null }),
    fetchList: async () => { const l = await fetchWatchItems<MfnListItem>('mfn'); if (l) set({ list: l }); },
    createRoom: (nickname, opts = {}) => enter('mfn:create', { nickname, engine: ENGINE, ...opts }),
    joinRoom: (code, nickname) => enter('mfn:join', { code, nickname, engine: ENGINE }),
    spectateMatch: (code, nickname) => enter('mfn:spectate', { code, nickname }),
    leaveRoom: async () => {
      const { room } = get();
      if (!room) return;
      left.add(room.id);
      set({ room: null });
      try { await emitWithAck<any, any>('mfn:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    start: () => call('mfn:start', {}),
    setSettings: patch => call('mfn:settings', { settings: patch }),
    act: (kind, target) => call('mfn:act', { action: { kind, target } }),
    nominate: target => call('mfn:nominate', { target }),
    claim: role => call('mfn:claim', { role }),
    endTurn: () => call('mfn:end_turn', {}),
    splitPick: ids => call('mfn:split', { ids }),
    skip: on => call('mfn:skip', { on }),
    vote: target => call('mfn:vote', { target }),
    again: () => call('mfn:again', {}),
  };
});

(socket as any).on('mfn:state', (d: MfnState) => {
  if (left.has(d.id)) return;
  useMfnStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('mfn:list_update', (l: MfnListItem[]) => useMfnStore.setState({ list: l }));
(socket as any).on('mfn:gone', (d: { id: string }) => {
  left.add(d?.id);
  useMfnStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, closed: true }));
});
bindTableEvents('mfn', {
  onNudged: from => useMfnStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useMfnStore.getState().room;
    if (r) left.add(r.id);
    useMfnStore.setState({ room: null, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<MfnState>('mfn:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useMfnStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useMfnStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useMfnStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useMfnStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useMfnStore.getState().joinRoom(stale.code, name);
  else useMfnStore.setState({ room: null });
});
