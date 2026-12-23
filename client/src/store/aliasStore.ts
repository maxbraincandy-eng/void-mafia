import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { SFX } from '@/lib/audioEngine';
import { haptic } from '@/lib/haptics';
import { useAuthStore } from '@/store/authStore';
import type { AliasPublicState, AliasListItem, AliasGuess, AliasWatchItem } from '@/types/alias';

function unwrap<T>(res: any): T { if (!res.ok) throw new Error(res.error ?? 'Unknown error'); return res.data as T; }

/**
 * Tables this screen has stood up from. The server stops sending them, but a state that was
 * already on its way — or one from a table the server still thinks we are at — must not put the
 * screen back at a table we left: that is the "duplicate room" a player is thrown into.
 */
const leftTables = new Set<string>();

/**
 * Sit at a table. If the screen was at another one, that one is left for good as far as this
 * screen is concerned — the server has stood us up from it, and anything it still had in flight
 * must not pull us back.
 */
function seat(m: AliasPublicState, set: (p: Partial<AliasStore>) => void, prev: AliasPublicState | null): void {
  if (prev && prev.id !== m.id) leftTables.add(prev.id);
  leftTables.delete(m.id);
  set({ match: m, minimized: false, isLoading: false, guesses: [] });
}

interface AliasStore {
  match: AliasPublicState | null;
  /** Still at the table, with its voice, but looking at the rest of the app. */
  minimized: boolean;
  /** Set when the host or staff removed us; the app shows it once, then it is cleared. */
  notice: 'kicked-host' | 'kicked-staff' | null;
  /** The last "wake up" aimed at us. */
  nudgedBy: { from: string; at: number } | null;
  matchList: AliasListItem[];
  /** Tables that can be watched — fetched when the watch screen opens. */
  watchList: AliasWatchItem[];
  guesses: AliasGuess[];
  isLoading: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  createMatch: (nickname: string, opts?: { maxPlayers?: number; targetScore?: number; roundSeconds?: number; pack?: 'alias' | 'vor' }) => Promise<void>;
  joinMatch: (code: string, nickname: string) => Promise<void>;
  /** Sit down to watch a table. Resolves true when the viewer is in. */
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  switchTeam: () => Promise<void>;
  setMinimized: (minimized: boolean) => void;
  clearNotice: () => void;
  /** Remove someone from the table — the host, or staff. */
  kick: (userId: string) => Promise<boolean>;
  /** The host hands the table to a player. */
  transferHost: (userId: string) => Promise<boolean>;
  /** "Wake up": resolves 'ok', 'cooldown' (they were just woken) or 'error'. */
  nudge: (userId: string) => Promise<'ok' | 'cooldown' | 'error'>;
  leaveMatch: () => Promise<void>;
  startMatch: () => Promise<void>;
  startTurn: () => Promise<void>;
  mark: (got: boolean) => Promise<void>;
  /** ალიასი — the host's lobby settings; the other team's „აკრძალული!“ on the card in play. */
  settings: (patch: Partial<AliasPublicState['settings']>) => Promise<void>;
  forbidden: () => Promise<void>;
  rematch: () => Promise<void>;
  /** ვოროვსკოი — the host's lobby settings, his word list, the explainer's marks, the host's review. */
  vorSettings: (patch: { roundSeconds?: number; targetScore?: number; skipPenalty?: 0 | 1; teamNames?: [string, string] }) => Promise<void>;
  vorImport: (json: string, mode: 'replace' | 'add') => Promise<{ ok: true; added: number; duplicates: number; total: number } | { ok: false; error: string }>;
  vorResetWords: () => Promise<void>;
  vorMark: (mark: 'ok' | 'half' | 'skip') => Promise<void>;
  vorFlip: (index: number) => Promise<void>;
  vorConfirm: () => Promise<void>;
  sendGuess: (text: string, nickname: string) => void;
  clearError: () => void;
}

export const useAliasStore = create<AliasStore>((set, get) => ({
  match: null, minimized: false, notice: null, nudgedBy: null, matchList: [], watchList: [], guesses: [], isLoading: false, error: null,

  fetchList: async () => { try { const r = await emitWithAck<void, any>('alias:list'); set({ matchList: unwrap(r) }); } catch (e: any) { set({ error: e.message }); } },
  fetchWatchList: async () => { try { const r = await emitWithAck<void, any>('alias:watch_list'); set({ watchList: unwrap(r) }); } catch (e: any) { set({ error: e.message }); } },
  createMatch: async (nickname, opts) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('alias:create', { nickname, ...opts }); const m = unwrap<AliasPublicState>(r); seat(m, set, get().match); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  joinMatch: async (code, nickname) => { set({ isLoading: true, error: null }); try { const r = await emitWithAck<any, any>('alias:join', { code, nickname }); const m = unwrap<AliasPublicState>(r); seat(m, set, get().match); } catch (e: any) { set({ isLoading: false, error: e.message }); } },
  spectateMatch: async (code, nickname) => {
    set({ isLoading: true, error: null });
    try { const r = await emitWithAck<any, any>('alias:spectate', { code, nickname }); const m = unwrap<AliasPublicState>(r); seat(m, set, get().match); return true; }
    catch (e: any) { set({ isLoading: false, error: e.message }); return false; }
  },
  switchTeam: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:switch_team', { matchId: match.id }); } catch { /* ignore */ } },
  setMinimized: (minimized) => set(s => (s.match ? { minimized } : {})),
  clearNotice: () => set({ notice: null }),
  kick: async (userId) => { const { match } = get(); if (!match) return false; try { const r = await emitWithAck<any, any>('alias:kick', { matchId: match.id, targetUserId: userId }); return !!r.ok; } catch { return false; } },
  transferHost: async (userId) => { const { match } = get(); if (!match) return false; try { const r = await emitWithAck<any, any>('alias:transfer_host', { matchId: match.id, targetUserId: userId }); return !!r.ok; } catch { return false; } },
  nudge: async (userId) => {
    const { match } = get(); if (!match) return 'error';
    try { const r = await emitWithAck<any, any>('alias:nudge', { matchId: match.id, targetUserId: userId }); return r.ok ? 'ok' : r.error === 'cooldown' ? 'cooldown' : 'error'; }
    catch { return 'error'; }
  },
  leaveMatch: async () => {
    const { match } = get();
    if (!match) return;
    leftTables.add(match.id);
    set({ match: null, minimized: false, guesses: [] });
    try { await emitWithAck<any, any>('alias:leave', { matchId: match.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  startMatch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('alias:start', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  startTurn: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:start_turn', { matchId: match.id }); } catch { /* ignore */ } },
  mark: async (got) => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:mark', { matchId: match.id, got, cardNo: match.turn?.cardNo }); } catch { /* ignore */ } },
  settings: async patch => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('alias:settings', { matchId: match.id, ...patch }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  // A refusal (the card has just changed, or it is too soon) is nothing to report: the next state shows what stands.
  forbidden: async () => { const { match } = get(); if (!match?.turn) return; try { await emitWithAck<any, any>('alias:forbidden', { matchId: match.id, cardNo: match.turn.cardNo }); } catch { /* ignore */ } },
  rematch: async () => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('alias:rematch', { matchId: match.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  vorSettings: async patch => { const { match } = get(); if (!match) return; try { const r = await emitWithAck<any, any>('alias:vor_settings', { matchId: match.id, ...patch }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); } },
  vorImport: async (json, mode) => {
    const { match } = get(); if (!match) return { ok: false, error: 'no table' };
    try { const r = await emitWithAck<any, any>('alias:vor_import', { matchId: match.id, json, mode }); return r.ok ? { ok: true, ...r.data } : { ok: false, error: String(r.error ?? 'error') }; }
    catch (e: any) { return { ok: false, error: String(e?.message ?? 'error') }; }
  },
  vorResetWords: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:vor_reset_words', { matchId: match.id }); } catch { /* ignore */ } },
  vorMark: async mark => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:vor_mark', { matchId: match.id, mark }); } catch { /* ignore */ } },
  vorFlip: async index => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:vor_flip', { matchId: match.id, index }); } catch { /* ignore */ } },
  vorConfirm: async () => { const { match } = get(); if (!match) return; try { await emitWithAck<any, any>('alias:vor_confirm', { matchId: match.id }); } catch { /* ignore */ } },
  sendGuess: (text, nickname) => { const { match } = get(); if (!match) return; try { (socket as any).emit('alias:guess', { matchId: match.id, text, nickname }); } catch { /* ignore */ } },
  clearError: () => set({ error: null }),
}));

(socket as any).on('alias:state', (d: AliasPublicState) => { if (!leftTables.has(d.id)) useAliasStore.setState({ match: d }); });
// Someone woke us up: a sound and a buzz, whatever the screen is showing.
(socket as any).on('alias:nudged', (d: { from: string }) => {
  SFX.wake(); haptic('heavy');
  useAliasStore.setState({ nudgedBy: { from: String(d?.from ?? ''), at: Date.now() } });
});
// The host or staff removed us. Back to the app, with the reason shown once.
(socket as any).on('alias:kicked', (d: { by?: 'host' | 'staff' }) => {
  const m = useAliasStore.getState().match;
  if (m) leftTables.add(m.id);
  useAliasStore.setState({ match: null, minimized: false, guesses: [], notice: d?.by === 'staff' ? 'kicked-staff' : 'kicked-host' });
});
(socket as any).on('alias:list_update', (l: AliasListItem[]) => useAliasStore.setState({ matchList: l }));
(socket as any).on('alias:guess', (g: AliasGuess) => useAliasStore.setState(s => ({ guesses: [...s.guesses, g].slice(-40) })));

/** Whatever the lobby knows us as — needed to walk back into a match. */
function myNickname(): string { return useAuthStore.getState().profile?.username ?? 'Player'; }

/**
 * Reconnect / reload recovery.
 *
 * A new socket means the server was holding a dead handle for us and this
 * screen would sit frozen until we asked. Nothing to come back to means the
 * match is over — unless we were dropped from a LOBBY, where the server removes
 * disconnected players outright and the way back is simply to walk in again.
 */
registerMatchResume<AliasPublicState>('alias:resume', d => {
  if (d) { if (!leftTables.has(d.id)) useAliasStore.setState({ match: d }); return; }
  const stale = useAliasStore.getState().match;
  if (!stale) return;
  // A watcher who dropped is not held a place: sit down to watch again, unless the table is gone.
  if (stale.amSpectator) {
    if (stale.status === 'finished') { useAliasStore.setState({ match: null, guesses: [] }); return; }
    void useAliasStore.getState().spectateMatch(stale.code, myNickname()).then(ok => {
      if (!ok) useAliasStore.setState({ match: null, guesses: [], error: null });
    });
    return;
  }
  if (stale.status === 'waiting') void useAliasStore.getState().joinMatch(stale.code, myNickname());
  else useAliasStore.setState({ match: null, guesses: [] });
});
