import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, type TableStore, type WatchableStore } from '@/store/tableExtras';
import type { SpyfallPublicState, SpyfallListItem, SpyfallWatchItem } from '@/types/spyfall';

function unwrap<T>(res: any): T { if (!res.ok) throw new Error(res.error ?? 'Unknown error'); return res.data as T; }

/**
 * Tables this screen has stood up from. The server stops sending them, but a state that was already on its
 * way must not put the screen back at a table we left (the "duplicate room" — see aliasStore).
 */
const leftTables = new Set<string>();

/** Sit at a table. A table the screen was at before is left for good, as far as this screen is concerned. */
function seat(m: SpyfallPublicState, set: (p: Partial<SpyfallStore>) => void, prev: SpyfallPublicState | null): void {
  if (prev && prev.id !== m.id) leftTables.add(prev.id);
  leftTables.delete(m.id);
  set({ match: m, minimized: false, isLoading: false });
}

interface SpyfallStore extends TableStore, WatchableStore<SpyfallWatchItem> {
  match: SpyfallPublicState | null;
  matchList: SpyfallListItem[];
  isLoading: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  createMatch: (nickname: string, opts?: { maxPlayers?: number; rounds?: number; discussSeconds?: number }) => Promise<void>;
  joinMatch: (code: string, nickname: string) => Promise<void>;
  /** Stand up — a player or a watcher. The table goes on without us. */
  leaveMatch: () => Promise<void>;
  startMatch: () => Promise<void>;
  beginVote: () => Promise<void>;
  vote: (targetId: string) => Promise<void>;
  accuse: (targetId: string) => Promise<void>;
  respondAccusation: (agree: boolean) => Promise<void>;
  guessLocation: (location: string) => Promise<void>;
  nextRound: () => Promise<void>;
  rematch: () => Promise<void>;
  clearError: () => void;
}

export const useSpyfallStore = create<SpyfallStore>((set, get) => ({
  match: null, minimized: false, notice: null, nudgedBy: null, matchList: [], watchList: [], isLoading: false, error: null,

  ...tableActions('spy', () => get().match?.id ?? null),
  setMinimized: (minimized) => set(s => (s.match ? { minimized } : {})),
  clearNotice: () => set({ notice: null }),

  fetchList: async () => { try { const r = await emitWithAck<void, any>('spy:list'); set({ matchList: unwrap(r) }); } catch (e: any) { set({ error: e.message }); } },
  fetchWatchList: async () => { const l = await fetchWatchItems<SpyfallWatchItem>('spy'); if (l) set({ watchList: l }); },
  createMatch: async (nickname, opts) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('spy:create', { nickname, ...opts }); seat(unwrap(r), set, get().match); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  joinMatch: async (code, nickname) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('spy:join', { code, nickname }); seat(unwrap(r), set, get().match); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  spectateMatch: async (code, nickname) => {
    set({ isLoading: true, error: null });
    try { const r = await emitWithAck<any, any>('spy:spectate', { code, nickname }); seat(unwrap(r), set, get().match); return true; }
    catch (e: any) { set({ isLoading: false, error: e.message }); return false; }
  },
  leaveMatch: async () => {
    const { match } = get();
    if (!match) return;
    leftTables.add(match.id);
    set({ match: null, minimized: false });
    try { await emitWithAck<any, any>('spy:leave', { matchId: match.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  startMatch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('spy:start', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  beginVote: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('spy:begin_vote', { matchId: match.id }); } catch { /* ignore */ } },
  vote: async (targetId) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('spy:vote', { matchId: match.id, targetId }); } catch { /* ignore */ } },
  accuse: async (targetId) => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('spy:accuse', { matchId: match.id, targetId }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  respondAccusation: async (agree) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('spy:accuse_respond', { matchId: match.id, agree }); } catch { /* ignore */ } },
  guessLocation: async (location) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('spy:guess', { matchId: match.id, location }); } catch { /* ignore */ } },
  nextRound: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('spy:next', { matchId: match.id }); } catch { /* ignore */ } },
  rematch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('spy:rematch', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  clearError: () => set({ error: null }),
}));

(socket as any).on('spy:state', (d: SpyfallPublicState) => { if (!leftTables.has(d.id)) useSpyfallStore.setState({ match: d }); });
(socket as any).on('spy:list_update', (l: SpyfallListItem[]) => useSpyfallStore.setState({ matchList: l }));
// Woken up (the kit plays the sound and the buzz), or removed by the host or staff: back to the app, told once why.
bindTableEvents('spy', {
  onNudged: from => useSpyfallStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const m = useSpyfallStore.getState().match;
    if (m) leftTables.add(m.id);
    useSpyfallStore.setState({ match: null, minimized: false, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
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
 * disconnected players outright and the way back is simply to walk in again,
 * or we were WATCHING, where a dropped watcher is not held a place and simply
 * sits down to watch again.
 */
registerMatchResume<SpyfallPublicState>('spy:resume', d => {
  if (d) { if (!leftTables.has(d.id)) useSpyfallStore.setState({ match: d }); return; }
  const stale = useSpyfallStore.getState().match;
  if (!stale) return;
  if (stale.amSpectator) {
    if (stale.status === 'finished') { useSpyfallStore.setState({ match: null, minimized: false }); return; }
    void useSpyfallStore.getState().spectateMatch(stale.code, myNickname()).then(ok => {
      if (!ok) useSpyfallStore.setState({ match: null, minimized: false, error: null });
    });
    return;
  }
  if (stale.status === 'waiting') void useSpyfallStore.getState().joinMatch(stale.code, myNickname());
  else useSpyfallStore.setState({ match: null, minimized: false });
});
