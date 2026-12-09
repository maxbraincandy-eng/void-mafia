import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import type { GuessState, GuessListItem, GuessWatchItem, GuessBoard, GuessSettings, TeamId } from '@/types/guess';

/** Must match services/guessService.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 1;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: GuessState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface GuessStore {
  room: GuessState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  /** The clock difference to the server (ms), so that a phase's end is the same moment on every phone. */
  skew: number;
  emotes: EmoteEntry[];
  list: GuessListItem[];
  watchList: GuessWatchItem[];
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
  act: (event: 'team' | 'shuffle' | 'clue' | 'guess' | 'skip' | 'foul', data?: Record<string, unknown>) => Promise<boolean>;
  pickTeam: (t: TeamId | null) => Promise<boolean>;
  setSettings: (patch: Partial<GuessSettings>) => Promise<boolean>;
  rematch: () => Promise<void>;
  emote: (e: string) => void;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
  board: () => Promise<GuessBoard | null>;
}

function seat(d: GuessState, prev: GuessState | null): Partial<GuessStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

export const useGuessStore = create<GuessStore>((set, get) => ({
  room: null, stateAt: 0, skew: 0, emotes: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,

  ...tableActions('guess', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),

  fetchList: async () => { try { set({ list: unwrap<GuessListItem[]>(await emitWithAck<void, any>('guess:list')) }); } catch { /* a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<GuessWatchItem>('guess'); if (l) set({ watchList: l }); },


  createRoom: async nickname => {
    set({ busy: true, error: null });
    try { const d = unwrap<GuessState>(await emitWithAck<any, any>('guess:create', { nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<GuessState>(await emitWithAck<any, any>('guess:join', { code, nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<GuessState>(await emitWithAck<any, any>('guess:spectate', { code, nickname })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    set({ room: null, emotes: [] });
    try { await emitWithAck<any, any>('guess:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  start: async () => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('guess:start', { matchId: room.id }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  act: async (event, data = {}) => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>(`guess:${event}`, { matchId: room.id, ...data }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  pickTeam: async t => get().act('team', { team: t }),
  setSettings: async patch => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('guess:settings', { matchId: room.id, settings: patch }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('guess:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('guess:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },
  board: async () => {
    try { return unwrap<GuessBoard>(await emitWithAck<any, any>('guess:board', { scope: 'all' })); } catch { return null; }
  },
}));

(socket as any).on('guess:state', (d: GuessState) => {
  if (left.has(d.id)) return;
  useGuessStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('guess:emote', (d: { id: string; u: string; e: string }) => {
  useGuessStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('guess:list_update', (l: GuessListItem[]) => useGuessStore.setState({ list: l }));
(socket as any).on('guess:gone', (d: { id: string }) => {
  left.add(d?.id);
  useGuessStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, emotes: [], closed: true }));
});
bindTableEvents('guess', {
  onNudged: from => useGuessStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useGuessStore.getState().room;
    if (r) left.add(r.id);
    useGuessStore.setState({ room: null, emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<GuessState>('guess:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useGuessStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useGuessStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useGuessStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useGuessStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useGuessStore.getState().joinRoom(stale.code, name);
  else useGuessStore.setState({ room: null, emotes: [] });
});
