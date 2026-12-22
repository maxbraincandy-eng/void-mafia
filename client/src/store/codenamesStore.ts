import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, type TableStore, type WatchableStore } from '@/store/tableExtras';
import type { CnPublicState, CnListItem, CnWatchItem } from '@/types/codenames';

function unwrap<T>(res: any): T { if (!res.ok) throw new Error(res.error ?? 'Unknown error'); return res.data as T; }

/**
 * Tables this screen has stood up from. The server stops sending them, but a state that was already on its way
 * must not put the screen back at a table we left (see aliasStore).
 */
const leftTables = new Set<string>();

interface CnStore extends TableStore, WatchableStore<CnWatchItem> {
  match: CnPublicState | null;
  matchList: CnListItem[];
  isLoading: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  createMatch: (nickname: string, opts?: { maxPlayers?: number }) => Promise<void>;
  joinMatch: (code: string, nickname: string) => Promise<void>;
  switchTeam: () => Promise<void>;
  toggleSpymaster: () => Promise<void>;
  /** Stand up from the table — a player or a watcher. The table goes on without us. */
  leaveMatch: () => Promise<void>;
  startMatch: () => Promise<void>;
  giveClue: (word: string, number: number) => Promise<void>;
  guess: (index: number) => Promise<void>;
  pass: () => Promise<void>;
  rematch: () => Promise<void>;
  clearError: () => void;
}

/** Sit at a table; the one the screen was at before is left for good as far as this screen is concerned. */
function seat(m: CnPublicState, prev: CnPublicState | null): Partial<CnStore> {
  if (prev && prev.id !== m.id) leftTables.add(prev.id);
  leftTables.delete(m.id);
  return { match: m, minimized: false, isLoading: false };
}

export const useCodenamesStore = create<CnStore>((set, get) => ({
  match: null, matchList: [], watchList: [], isLoading: false, error: null,
  minimized: false, notice: null, nudgedBy: null,

  ...tableActions('cn', () => get().match?.id ?? null),
  setMinimized: (minimized) => set(s => (s.match ? { minimized } : {})),
  clearNotice: () => set({ notice: null }),

  fetchList: async () => { try { const r = await emitWithAck<void, any>('cn:list'); set({ matchList: unwrap(r) }); } catch (e: any) { set({ error: e.message }); } },
  fetchWatchList: async () => { const l = await fetchWatchItems<CnWatchItem>('cn'); if (l) set({ watchList: l }); },
  createMatch: async (nickname, opts) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('cn:create', { nickname, ...opts }); set(seat(unwrap(r), get().match)); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  joinMatch: async (code, nickname) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('cn:join', { code, nickname }); set(seat(unwrap(r), get().match)); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  spectateMatch: async (code, nickname) => {
    set({ isLoading: true, error: null });
    try { const r = await emitWithAck<any, any>('cn:spectate', { code, nickname }); set(seat(unwrap(r), get().match)); return true; }
    catch (e: any) { set({ isLoading: false, error: e.message }); return false; }
  },
  switchTeam: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('cn:switch_team', { matchId: match.id }); } catch { /* ignore */ } },
  toggleSpymaster: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('cn:spymaster', { matchId: match.id }); } catch { /* ignore */ } },
  leaveMatch: async () => {
    const { match } = get();
    if (!match) return;
    leftTables.add(match.id);
    set({ match: null, minimized: false });
    try { await emitWithAck<any, any>('cn:leave', { matchId: match.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  startMatch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('cn:start', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  giveClue: async (word, number) => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('cn:clue', { matchId: match.id, word, number }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  guess: async (index) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('cn:guess', { matchId: match.id, index }); } catch { /* ignore */ } },
  pass: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('cn:pass', { matchId: match.id }); } catch { /* ignore */ } },
  rematch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('cn:rematch', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  clearError: () => set({ error: null }),
}));

(socket as any).on('cn:state', (d: CnPublicState) => { if (!leftTables.has(d.id)) useCodenamesStore.setState({ match: d }); });
(socket as any).on('cn:list_update', (l: CnListItem[]) => useCodenamesStore.setState({ matchList: l }));
// Somebody woke us up (the sound and the buzz are the kit's); or the host or staff took us off the table.
bindTableEvents('cn', {
  onNudged: from => useCodenamesStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const m = useCodenamesStore.getState().match;
    if (m) leftTables.add(m.id);
    useCodenamesStore.setState({ match: null, minimized: false, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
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
 * A watcher who dropped is not held a place: they sit down to watch again.
 */
registerMatchResume<CnPublicState>('cn:resume', d => {
  if (d) { if (!leftTables.has(d.id)) useCodenamesStore.setState({ match: d }); return; }
  const stale = useCodenamesStore.getState().match;
  if (!stale) return;
  if (stale.amSpectator) {
    if (stale.status === 'finished') { useCodenamesStore.setState({ match: null, minimized: false }); return; }
    void useCodenamesStore.getState().spectateMatch(stale.code, myNickname()).then(ok => {
      if (!ok) useCodenamesStore.setState({ match: null, minimized: false, error: null });
    });
    return;
  }
  if (stale.status === 'waiting') void useCodenamesStore.getState().joinMatch(stale.code, myNickname());
  else useCodenamesStore.setState({ match: null, minimized: false });
});
