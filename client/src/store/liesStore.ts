import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, type TableStore, type WatchableStore, type BotActions } from '@/store/tableExtras';
import type { LiesPublicState, LiesListItem, LiesBluffResult, LiesWatchItem } from '@/types/lies';

function unwrap<T>(res: any): T { if (!res.ok) throw new Error(res.error ?? 'Unknown error'); return res.data as T; }

/**
 * Tables this screen has stood up from. The server stops sending them, but a state that was already on its
 * way must not put the screen back at a table we left (the "duplicate room" a player gets thrown into).
 */
const leftTables = new Set<string>();

/** Sit at a table; the one the screen was at before is left for good, as far as this screen is concerned. */
function seat(m: LiesPublicState, set: (p: Partial<LiesStore>) => void, prev: LiesPublicState | null): void {
  if (prev && prev.id !== m.id) leftTables.add(prev.id);
  leftTables.delete(m.id);
  set({ match: m, minimized: false, isLoading: false });
}

interface LiesStore extends TableStore, WatchableStore<LiesWatchItem>, BotActions {
  match: LiesPublicState | null;
  matchList: LiesListItem[];
  isLoading: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  createMatch: (nickname: string, opts?: { maxPlayers?: number; rounds?: number }) => Promise<void>;
  joinMatch: (code: string, nickname: string) => Promise<void>;
  /** Stand up from the table — a player or a watcher. The game goes on for the others. */
  leaveMatch: () => Promise<void>;
  startMatch: () => Promise<void>;
  submitBluff: (text: string) => Promise<LiesBluffResult>;
  clearRejected: () => Promise<void>;
  guess: (optionId: string) => Promise<void>;
  nextRound: () => Promise<void>;
  rematch: () => Promise<void>;
  clearError: () => void;
}

export const useLiesStore = create<LiesStore>((set, get) => ({
  match: null, minimized: false, notice: null, nudgedBy: null, matchList: [], watchList: [], isLoading: false, error: null,

  ...tableActions('lies', () => get().match?.id ?? null),
  setMinimized: (minimized) => set(s => (s.match ? { minimized } : {})),
  clearNotice: () => set({ notice: null }),

  fetchList: async () => { try { const r = await emitWithAck<void, any>('lies:list'); set({ matchList: unwrap(r) }); } catch (e: any) { set({ error: e.message }); } },
  fetchWatchList: async () => { const l = await fetchWatchItems<LiesWatchItem>('lies'); if (l) set({ watchList: l }); },
  createMatch: async (nickname, opts) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('lies:create', { nickname, ...opts }); seat(unwrap<LiesPublicState>(r), set, get().match); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  joinMatch: async (code, nickname) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('lies:join', { code, nickname }); seat(unwrap<LiesPublicState>(r), set, get().match); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  spectateMatch: async (code, nickname) => {
    set({ isLoading: true, error: null });
    try { const r = await emitWithAck<any, any>('lies:spectate', { code, nickname }); seat(unwrap<LiesPublicState>(r), set, get().match); return true; }
    catch (e: any) { set({ isLoading: false, error: e.message }); return false; }
  },
  leaveMatch: async () => {
    const { match } = get();
    if (!match) return;
    leftTables.add(match.id);
    set({ match: null, minimized: false });
    try { await emitWithAck<any, any>('lies:leave', { matchId: match.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  startMatch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('lies:start', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  submitBluff: async (text) => {
    const { match } = get(); if (!match) return 'invalid';
    try { const r = await emitWithAck<any, any>('lies:bluff', { matchId: match.id, text }); if (!r.ok) { set({ error: r.error }); return 'invalid'; } return (r.data?.result ?? 'ok') as LiesBluffResult; }
    catch (e: any) { set({ error: e.message }); return 'invalid'; }
  },
  clearRejected: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('lies:clear_rejected', { matchId: match.id }); } catch { /* ignore */ } },
  guess: async (optionId) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('lies:guess', { matchId: match.id, optionId }); } catch { /* ignore */ } },
  nextRound: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('lies:next', { matchId: match.id }); } catch { /* ignore */ } },
  rematch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('lies:rematch', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  clearError: () => set({ error: null }),
}));

(socket as any).on('lies:state', (d: LiesPublicState) => { if (!leftTables.has(d.id)) useLiesStore.setState({ match: d }); });
(socket as any).on('lies:list_update', (l: LiesListItem[]) => useLiesStore.setState({ matchList: l }));
bindTableEvents('lies', {
  // Somebody woke us up: the sound and the buzz have played; the table says who it was.
  onNudged: from => useLiesStore.setState({ nudgedBy: { from, at: Date.now() } }),
  // The host or staff removed us. Back to the app, with the reason shown once.
  onKicked: by => {
    const m = useLiesStore.getState().match;
    if (m) leftTables.add(m.id);
    useLiesStore.setState({ match: null, minimized: false, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

/** Whatever the lobby knows us as — needed to walk back into a match. */
function myNickname(): string { return useAuthStore.getState().profile?.username ?? 'Player'; }

/**
 * Reconnect / reload recovery.
 *
 * A new socket means the server was holding a dead handle for us and this
 * screen would sit frozen until we asked. Nothing to come back to means the
 * match is over — unless we were dropped from a LOBBY, where the server removes
 * disconnected players outright and the way back is simply to walk in again.
 * A watcher who dropped is not held a place: they sit down to watch again,
 * unless the table is gone.
 */
registerMatchResume<LiesPublicState>('lies:resume', d => {
  if (d) { if (!leftTables.has(d.id)) useLiesStore.setState({ match: d }); return; }
  const stale = useLiesStore.getState().match;
  if (!stale) return;
  if (stale.amSpectator) {
    if (stale.status === 'finished') { useLiesStore.setState({ match: null, minimized: false }); return; }
    void useLiesStore.getState().spectateMatch(stale.code, myNickname()).then(ok => {
      if (!ok) useLiesStore.setState({ match: null, minimized: false, error: null });
    });
    return;
  }
  if (stale.status === 'waiting') void useLiesStore.getState().joinMatch(stale.code, myNickname());
  else useLiesStore.setState({ match: null, minimized: false });
});
