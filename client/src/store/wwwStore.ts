import { sendLine } from '@/components/chat/sendLine';
import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import {
  tableActions, bindTableEvents, fetchWatchItems,
  type TableStore, type WatchableStore,
} from '@/store/tableExtras';
import type { WWWMatchPublic, WWWListItem, WWWChatMsg, WWWWatchItem } from '@/types/www';

function unwrap<T>(res: { ok: boolean; data?: T; error?: string }): T {
  if (!res.ok) throw new Error((res as any).error ?? 'Unknown error');
  return (res as any).data as T;
}

/**
 * Tables this screen has stood up from. A state already on its way from one of them must not put the screen
 * back at a table we left (see aliasStore).
 */
const leftTables = new Set<string>();

interface WWWStore extends TableStore, WatchableStore<WWWWatchItem> {
  match: WWWMatchPublic | null;
  matchList: WWWListItem[];
  isLoading: boolean;
  error: string | null;

  fetchList: () => Promise<void>;
  createMatch: (nickname: string, opts?: { questionsCount?: number; discussionSeconds?: number; spectatorsAllowed?: boolean }) => Promise<void>;
  joinMatch: (code: string, nickname: string) => Promise<void>;
  /** Stand up — a participant or a watcher. The host's leaving ends the game for everybody (the door says so). */
  leaveMatch: () => Promise<void>;
  startMatch: () => Promise<void>;
  /** Lobby: a team, or to watch instead; a watcher may take a seat on a team. */
  setRole: (role: 'team_a' | 'team_b' | 'spectator') => Promise<void>;
  setQuestionCount: (count: number) => Promise<void>;
  advanceDiscussion: () => Promise<void>;
  submitAnswer: (answerText: string) => Promise<void>;
  judgeAnswer: (teamId: string, isCorrect: boolean) => Promise<void>;
  nextQuestion: () => Promise<void>;
  sendChat: (text: string, nickname?: string) => Promise<string | null | void>;
  clearError: () => void;
}

/** Sit at a table: the screen was elsewhere — that table is left for good as far as this screen is concerned. */
function seat(m: WWWMatchPublic, prev: WWWMatchPublic | null): Partial<WWWStore> {
  if (prev && prev.id !== m.id) leftTables.add(prev.id);
  leftTables.delete(m.id);
  return { match: m, minimized: false, isLoading: false };
}

/** The server's list row, in the kit's terms (older servers sent only WWW's own names). */
const toWatchItem = (x: any): WWWWatchItem => ({
  ...x,
  hostName: x.hostName ?? x.hostNickname ?? '?',
  hostNickname: x.hostNickname ?? x.hostName ?? '?',
  maxPlayers: x.maxPlayers ?? 12,
  spectatorCount: x.spectatorCount ?? 0,
});

export const useWWWStore = create<WWWStore>((set, get) => ({
  match: null,
  minimized: false,
  notice: null,
  nudgedBy: null,
  matchList: [],
  watchList: [],
  isLoading: false,
  error: null,

  ...tableActions('www', () => get().match?.id ?? null),
  setMinimized: (minimized) => set(s => (s.match ? { minimized } : {})),
  clearNotice: () => set({ notice: null }),

  fetchList: async () => {
    try {
      const res = await emitWithAck<void, any>('www:list');
      set({ matchList: unwrap<any[]>(res).map(toWatchItem) });
    } catch (e: any) { set({ error: e.message }); }
  },

  fetchWatchList: async () => {
    const items = await fetchWatchItems<WWWWatchItem>('www');
    if (items) set({ watchList: items.map(toWatchItem) });
  },

  createMatch: async (nickname, opts) => {
    set({ isLoading: true, error: null });
    try {
      const res = await emitWithAck<any, any>('www:create', { nickname, opts });
      set(seat(unwrap<WWWMatchPublic>(res), get().match));
    } catch (e: any) { set({ isLoading: false, error: e.message }); }
  },

  joinMatch: async (code, nickname) => {
    set({ isLoading: true, error: null });
    try {
      const res = await emitWithAck<any, any>('www:join', { code, nickname });
      set(seat(unwrap<WWWMatchPublic>(res), get().match));
    } catch (e: any) { set({ isLoading: false, error: e.message }); }
  },

  spectateMatch: async (code, nickname) => {
    set({ isLoading: true, error: null });
    try {
      const res = await emitWithAck<any, any>('www:spectate', { code, nickname });
      set(seat(unwrap<WWWMatchPublic>(res), get().match));
      return true;
    } catch (e: any) { set({ isLoading: false, error: e.message }); return false; }
  },

  leaveMatch: async () => {
    const { match } = get();
    if (!match) return;
    leftTables.add(match.id);
    set({ match: null, minimized: false });
    try { await emitWithAck<any, any>('www:leave', { matchId: match.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },

  startMatch: async () => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:start', { matchId: match.id });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  setRole: async (role: 'team_a' | 'team_b' | 'spectator') => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:set_role', { matchId: match.id, role });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  setQuestionCount: async (count: number) => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:set_questions', { matchId: match.id, count });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  advanceDiscussion: async () => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:advance_discussion', { matchId: match.id });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  submitAnswer: async (answerText) => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:submit_answer', { matchId: match.id, answerText });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  judgeAnswer: async (teamId, isCorrect) => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:judge', { matchId: match.id, teamId, isCorrect });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  nextQuestion: async () => {
    const { match } = get();
    if (!match) return;
    try {
      const res = await emitWithAck<any, any>('www:next_question', { matchId: match.id });
      if (!(res as any).ok) set({ error: (res as any).error });
    } catch (e: any) { set({ error: e.message }); }
  },

  sendChat: async (text) => {
    const { match } = get();
    if (!match || match.amSpectator) return;
    return sendLine('www:chat', { matchId: match.id, text });
  },


  clearError: () => set({ error: null }),
}));

// ── Socket listeners ───────────────────────────────────────────────────────
(socket as any).on('www:state', (data: WWWMatchPublic) => {
  if (leftTables.has(data.id)) return;
  useWWWStore.setState({ match: data });
});

(socket as any).on('www:chat', (msg: WWWChatMsg) => {
  const { match } = useWWWStore.getState();
  if (!match) return;
  useWWWStore.setState({ match: { ...match, chat: [...match.chat, msg].slice(-100) } });
});

(socket as any).on('www:list_update', (list: WWWListItem[]) => {
  useWWWStore.setState({ matchList: list });
});

// Woken up (the sound and the buzz are the kit's), or removed by the host or staff: back to the app, said once.
bindTableEvents('www', {
  onNudged: from => useWWWStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const m = useWWWStore.getState().match;
    if (m) leftTables.add(m.id);
    useWWWStore.setState({ match: null, minimized: false, notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

/** Whatever the lobby knows us as — needed to walk back into a match. */
function myNickname(): string { return useAuthStore.getState().profile?.username ?? 'Player'; }

/**
 * Reconnect / reload recovery (see lib/matchResume). Nothing to come back to: a watcher sits down to watch
 * again (a dropped watcher is not held a place); a team player dropped from the LOBBY walks back in; otherwise
 * the game is over for this screen.
 */
registerMatchResume<WWWMatchPublic>('www:resume', d => {
  if (d) { if (!leftTables.has(d.id)) useWWWStore.setState({ match: d }); return; }
  const stale = useWWWStore.getState().match;
  if (!stale) return;
  if (stale.status === 'finished') { useWWWStore.setState({ match: null, minimized: false }); return; }
  if (stale.amSpectator) {
    void useWWWStore.getState().spectateMatch(stale.code, myNickname()).then(ok => {
      if (!ok) useWWWStore.setState({ match: null, minimized: false, error: null });
    });
    return;
  }
  if (stale.status === 'waiting') {
    void useWWWStore.getState().joinMatch(stale.code, myNickname()).then(() => {
      // The lobby is gone (or will not have us back): do not sit on a screen of it.
      const s = useWWWStore.getState();
      if (s.error && s.match?.id === stale.id) useWWWStore.setState({ match: null, minimized: false, error: null });
    });
  } else useWWWStore.setState({ match: null, minimized: false });
});
