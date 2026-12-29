import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore, type BotActions } from '@/store/tableExtras';
import type { AucState, AucListItem, AucWatchItem, AucBoard, AucPoolEntry, AucImportResult, AucSettings, AucChatLine } from '@/types/auc';

/** Must match services/aucService.ts: a phone and a server that disagree must not play together. */
export const ENGINE = 4;

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/** Rooms this screen has walked out of: a state already on its way must not put the screen back in one. */
const left = new Set<string>();

export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);
export const isWatching = (room: AucState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface AucStore {
  room: AucState | null;
  /** When the latest state arrived here (ms): the time left in it is counted from there. */
  stateAt: number;
  /** The clock difference to the server (ms), so that a phase's end is the same moment on every phone. */
  skew: number;
  emotes: EmoteEntry[];
  /** 💬 What has been said in this room since this phone came in. */
  chat: AucChatLine[];
  list: AucListItem[];
  watchList: AucWatchItem[];
  busy: boolean;
  error: string | null;
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  syncClock: () => Promise<void>;
  createRoom: (nickname: string) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  start: () => Promise<boolean>;
  bid: (amount: number) => Promise<boolean>;
  pass: () => Promise<boolean>;
  veto: () => Promise<boolean>;
  steal: (victim: string, lot: string) => Promise<boolean>;
  setSettings: (patch: Partial<AucSettings>) => Promise<boolean>;
  rematch: () => Promise<void>;
  emote: (e: string) => void;
  abort: () => Promise<boolean>;
  vote: (team: string) => Promise<boolean>;
  endVote: () => Promise<boolean>;
  ally: (to: string) => Promise<boolean>;
  allyAnswer: (yes: boolean) => Promise<boolean>;
  gift: (to: string) => Promise<boolean>;
  timeout: () => Promise<boolean>;
  say: (text: string) => Promise<string | null>;
  mute: (target: string, on: boolean) => Promise<boolean>;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
  addBot: BotActions['addBot'];
  removeBot: BotActions['removeBot'];
  importPool: (text: string, mode: 'merge' | 'replace') => Promise<AucImportResult | null>;
  poolList: () => Promise<AucPoolEntry[] | null>;
  poolRemove: (name: string) => Promise<number | null>;
  poolSet: (name: string, strength: number) => Promise<number | null>;
  poolAdd: (name: string, strength: number) => Promise<{ result: 'added' | 'updated'; total: number } | null>;
  poolInfo: () => Promise<number | null>;
  board: () => Promise<AucBoard | null>;
}

function seat(d: AucState, prev: AucState | null): Partial<AucStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  return { room: d, stateAt: Date.now(), busy: false, closed: false };
}

/** One request about the room I am in: true when it was done, otherwise the reason goes on the screen. */
async function callRoom(event: string, data: Record<string, unknown>): Promise<boolean> {
  const room = useAucStore.getState().room;
  if (!room) return false;
  try {
    const r = await emitWithAck<any, any>(`auc:${event}`, { matchId: room.id, ...data });
    if (!r?.ok) { useAucStore.setState({ error: r?.error ?? 'error' }); return false; }
    return true;
  } catch (e: any) { useAucStore.setState({ error: e.message }); return false; }
}

export const useAucStore = create<AucStore>((set, get) => ({
  room: null, stateAt: 0, skew: 0, emotes: [], chat: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,

  ...tableActions('auc', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),

  fetchList: async () => { try { set({ list: unwrap<AucListItem[]>(await emitWithAck<void, any>('auc:list')) }); } catch { /* a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<AucWatchItem>('auc'); if (l) set({ watchList: l }); },

  /** The quickest of three answers is believed. */
  syncClock: async () => {
    let best: { rtt: number; skew: number } | null = null;
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try {
        const r = unwrap<{ now: number }>(await emitWithAck<void, any>('auc:time'));
        const t1 = Date.now();
        const rtt = t1 - t0;
        if (!best || rtt < best.rtt) best = { rtt, skew: r.now + rtt / 2 - t1 };
      } catch { /* try the next */ }
    }
    if (best) set({ skew: best.skew });
  },

  createRoom: async nickname => {
    set({ busy: true, error: null });
    try { const d = unwrap<AucState>(await emitWithAck<any, any>('auc:create', { nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<AucState>(await emitWithAck<any, any>('auc:join', { code, nickname, engine: ENGINE })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try { const d = unwrap<AucState>(await emitWithAck<any, any>('auc:spectate', { code, nickname })); set(seat(d, get().room)); return true; }
    catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    set({ room: null, emotes: [], chat: [] });
    try { await emitWithAck<any, any>('auc:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  start: async () => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('auc:start', { matchId: room.id }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  bid: async amount => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('auc:bid', { matchId: room.id, amount }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  veto: async () => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('auc:veto', { matchId: room.id }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  steal: async (victim, lot) => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('auc:steal', { matchId: room.id, victim, lot }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  setSettings: async patch => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('auc:settings', { matchId: room.id, settings: patch }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  pass: async () => {
    const { room } = get();
    if (!room) return false;
    try { const r = await emitWithAck<any, any>('auc:pass', { matchId: room.id }); if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; } return true; }
    catch (e: any) { set({ error: e.message }); return false; }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('auc:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('auc:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },
  abort: async () => callRoom('abort', {}),
  vote: async team => callRoom('vote', { team }),
  endVote: async () => callRoom('endvote', {}),
  ally: async to => callRoom('ally', { to }),
  allyAnswer: async yes => callRoom('ally_answer', { yes }),
  gift: async to => callRoom('gift', { to }),
  timeout: async () => callRoom('timeout', {}),
  mute: async (target, on) => callRoom('mute', { target, on }),
  /** Says a line to the room; the answer is null when it went, or the reason it did not. */
  say: async text => {
    const { room } = get();
    if (!room) return 'არა';
    try { const r = await emitWithAck<any, any>('auc:say', { matchId: room.id, text }); return r?.ok ? null : (r?.error ?? 'ვერ გაიგზავნა'); }
    catch (e: any) { return e.message; }
  },
  importPool: async (text, mode) => {
    try { return unwrap<AucImportResult>(await emitWithAck<any, any>('auc:pool_import', { text, mode })); }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  poolList: async () => {
    try { return unwrap<AucPoolEntry[]>(await emitWithAck<any, any>('auc:pool_list', {})); }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  poolRemove: async name => {
    try { return unwrap<{ total: number }>(await emitWithAck<any, any>('auc:pool_remove', { name })).total; }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  poolSet: async (name, strength) => {
    try { return unwrap<{ strength: number }>(await emitWithAck<any, any>('auc:pool_set', { name, strength })).strength; }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  poolAdd: async (name, strength) => {
    try { return unwrap<{ result: 'added' | 'updated'; total: number }>(await emitWithAck<any, any>('auc:pool_add', { name, strength })); }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  poolInfo: async () => {
    try { return unwrap<{ total: number }>(await emitWithAck<any, any>('auc:pool_info', {})).total; } catch { return null; }
  },
  board: async () => {
    try { return unwrap<AucBoard>(await emitWithAck<any, any>('auc:board', { scope: 'all' })); } catch { return null; }
  },
}));

(socket as any).on('auc:state', (d: AucState) => {
  if (left.has(d.id)) return;
  useAucStore.setState(s => { if (s.room && s.room.id !== d.id) return {}; return seat(d, s.room); });
});
(socket as any).on('auc:emote', (d: { id: string; u: string; e: string }) => {
  useAucStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('auc:say', (d: { id: string; n: number; u: string; name: string; text: string; watcher: boolean }) => {
  useAucStore.setState(s => (s.room?.id !== d.id ? {} : { chat: [...s.chat, { n: d.n, u: d.u, name: d.name, text: d.text, watcher: d.watcher, at: Date.now() }].slice(-100) }));
});
(socket as any).on('auc:list_update', (l: AucListItem[]) => useAucStore.setState({ list: l }));
(socket as any).on('auc:gone', (d: { id: string }) => {
  left.add(d?.id);
  useAucStore.setState(s => (s.room?.id !== d?.id ? {} : { room: null, emotes: [], chat: [], closed: true }));
});
bindTableEvents('auc', {
  onNudged: from => useAucStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useAucStore.getState().room;
    if (r) left.add(r.id);
    useAucStore.setState({ room: null, emotes: [], chat: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

registerMatchResume<AucState>('auc:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useAucStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useAucStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useAucStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useAucStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useAucStore.getState().joinRoom(stale.code, name);
  else useAucStore.setState({ room: null, emotes: [], chat: [] });
});

/** The room's talk so far: on coming into a room and again after a dropped connection. */
async function loadAucChat(matchId: string): Promise<void> {
  try {
    const r = await emitWithAck<any, any>('auc:say_hist', { matchId });
    if (!r?.ok || useAucStore.getState().room?.id !== matchId) return;
    useAucStore.setState(s => {
      const past = (r.data as Omit<AucChatLine, 'at'>[]).map(l => ({ ...l, at: s.chat.find(x => x.n === l.n)?.at ?? 0 }));
      const seen = new Set(past.map(l => l.n));
      return { chat: [...past, ...s.chat.filter(l => !seen.has(l.n))].slice(-100) };
    });
  } catch { /* the lines that come are enough */ }
}
useAucStore.subscribe((s, prev) => { if (s.room && s.room.id !== prev.room?.id) void loadAucChat(s.room.id); });
(socket as any).on('connect', () => { window.setTimeout(() => { const id = useAucStore.getState().room?.id; if (id) void loadAucChat(id); }, 1500); });
