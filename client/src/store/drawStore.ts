import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, type TableStore, type WatchableStore } from '@/store/tableExtras';
import type { DrawPublicState, DrawListItem, DrawChat, DrawSeg, DrawWatchItem } from '@/types/draw';

function unwrap<T>(res: any): T { if (!res.ok) throw new Error(res.error ?? 'Unknown error'); return res.data as T; }

/**
 * Incoming remote strokes are kept OUTSIDE Zustand (they arrive at high rate)
 * and drained by the canvas each frame. `bump` forces a redraw signal.
 */
export const drawIncoming: { segs: DrawSeg[]; clear: boolean } = { segs: [], clear: false };

/**
 * Tables this screen has stood up from. The server stops sending them, but a state that was
 * already on its way must not put the screen back at a table we left (see aliasStore).
 */
const leftTables = new Set<string>();

interface DrawStore extends TableStore, WatchableStore<DrawWatchItem> {
  match: DrawPublicState | null;
  matchList: DrawListItem[];
  chat: DrawChat[];
  isLoading: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  createMatch: (nickname: string, opts?: { rounds?: number; drawSeconds?: number }) => Promise<void>;
  joinMatch: (code: string, nickname: string) => Promise<void>;
  /** Stand up — a player or a watcher. The table goes on for the others. */
  leaveMatch: () => Promise<void>;
  startMatch: () => Promise<void>;
  chooseWord: (word: string) => Promise<void>;
  sendGuess: (text: string) => void;
  sendSeg: (seg: DrawSeg) => void;
  clearCanvas: () => void;
  rematch: () => Promise<void>;
  clearError: () => void;
}

/** What is left behind when the screen is no longer at a table. */
const away = { match: null, minimized: false, chat: [] as DrawChat[] };
/** Off the table: its strokes still queued are not the next table's. */
function dropCanvas(): void { drawIncoming.segs.length = 0; drawIncoming.clear = true; }

export const useDrawStore = create<DrawStore>((set, get) => {
  /**
   * Sit at a table. If the screen was at another one, that one is left for good as far as this screen is
   * concerned — the server has stood us up from it, and anything it still had in flight must not pull us back.
   */
  const seat = (m: DrawPublicState) => {
    const prev = get().match;
    if (prev && prev.id !== m.id) leftTables.add(prev.id);
    leftTables.delete(m.id);
    // The canvas is not reset here: the drawing so far (`draw:canvas`) arrives just BEFORE this answer.
    set({ match: m, minimized: false, isLoading: false, chat: prev?.id === m.id ? get().chat : [] });
  };

  return {
    match: null, minimized: false, notice: null, nudgedBy: null, matchList: [], watchList: [], chat: [], isLoading: false, error: null,

    ...tableActions('draw', () => get().match?.id ?? null),

    fetchList: async () => { try { const r = await emitWithAck<void, any>('draw:list'); set({ matchList: unwrap(r) }); } catch (e: any) { set({ error: e.message }); } },
    fetchWatchList: async () => { const l = await fetchWatchItems<DrawWatchItem>('draw'); if (l) set({ watchList: l }); },
    createMatch: async (nickname, opts) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('draw:create', { nickname, ...opts }); seat(unwrap(r)); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
    joinMatch: async (code, nickname) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('draw:join', { code, nickname }); seat(unwrap(r)); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
    spectateMatch: async (code, nickname) => {
      set({ isLoading: true, error: null });
      try { const r = await emitWithAck<any, any>('draw:spectate', { code, nickname }); seat(unwrap(r)); return true; }
      catch (e: any) { set({ isLoading: false, error: e.message }); return false; }
    },
    setMinimized: (minimized) => set(s => (s.match ? { minimized } : {})),
    clearNotice: () => set({ notice: null }),
    leaveMatch: async () => {
      const { match } = get();
      if (!match) return;
      leftTables.add(match.id);
      dropCanvas();
      set(away);
      try { await emitWithAck<any, any>('draw:leave', { matchId: match.id }); } catch { /* the server drops us when the socket goes anyway */ }
    },
    startMatch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('draw:start', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
    chooseWord: async (word) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('draw:choose', { matchId: match.id, word }); } catch { /* ignore */ } },
    sendGuess: (text) => { const { match } = get(); if (!match || match.amSpectator) return; try { (socket as any).emit('draw:guess', { matchId: match.id, text }); } catch { /* ignore */ } },
    sendSeg: (seg) => { const { match } = get(); if (!match || match.amSpectator) return; try { (socket as any).emit('draw:seg', { matchId: match.id, seg }); } catch { /* ignore */ } },
    clearCanvas: () => { const { match } = get(); if (!match || match.amSpectator) return; try { (socket as any).emit('draw:clear', { matchId: match.id }); } catch { /* ignore */ } },
    rematch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('draw:rematch', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
    clearError: () => set({ error: null }),
  };
});

(socket as any).on('draw:state', (d: DrawPublicState) => { if (!leftTables.has(d.id)) useDrawStore.setState({ match: d }); });
(socket as any).on('draw:list_update', (l: DrawListItem[]) => useDrawStore.setState({ matchList: l }));
(socket as any).on('draw:chat', (c: DrawChat) => { if (useDrawStore.getState().match) useDrawStore.setState(s => ({ chat: [...s.chat, c].slice(-60) })); });
(socket as any).on('draw:seg', (seg: DrawSeg) => { drawIncoming.segs.push(seg); });
(socket as any).on('draw:canvas', (segs: DrawSeg[]) => { drawIncoming.segs.push(...segs); });
(socket as any).on('draw:clear', () => { drawIncoming.clear = true; });

// Woken up (a sound and a buzz — bindTableEvents plays them), or removed by the host or staff.
bindTableEvents('draw', {
  onNudged: from => useDrawStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const m = useDrawStore.getState().match;
    if (m) leftTables.add(m.id);
    dropCanvas();
    useDrawStore.setState({ ...away, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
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
 * disconnected players outright and the way back is simply to walk in again —
 * or we were watching: a watcher who dropped is not held a place, so sit down to
 * watch again (the drawing so far comes with it).
 */
registerMatchResume<DrawPublicState>('draw:resume', d => {
  if (d) { if (!leftTables.has(d.id)) useDrawStore.setState({ match: d }); return; }
  const stale = useDrawStore.getState().match;
  if (!stale) return;
  if (stale.amSpectator) {
    if (stale.status === 'finished') { useDrawStore.setState(away); return; }
    void useDrawStore.getState().spectateMatch(stale.code, myNickname()).then(ok => {
      if (!ok) useDrawStore.setState({ ...away, error: null });
    });
    return;
  }
  if (stale.status === 'waiting') void useDrawStore.getState().joinMatch(stale.code, myNickname());
  else useDrawStore.setState(away);
});
