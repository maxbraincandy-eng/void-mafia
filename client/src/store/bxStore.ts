import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import { ENGINE, type CharId, type BxEvent } from '@/components/ballistix/bxCore';
import { Pipe } from '@/components/ballistix/bxPipe';
import type { StageSeat } from '@/components/ballistix/bxStage';
import type { BxState, BxListItem, BxWatchItem, BxMode, BxPicture } from '@/types/bx';

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/**
 * Rooms this screen has walked out of. The server stops sending them, but a state already on its way must not put
 * the screen back in a room it left.
 */
const left = new Set<string>();

/** Who this screen is: the profile, or — for a guest — the socket, which is what the server calls them. */
export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);

/** Whether this person is watching the room and not playing in it. */
export const isWatching = (room: BxState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

// ── The arena, as the server plays it ─────────────────────────────────────────────

/** Who is at which seat, in the order of the world's bodies: what the stage needs to put a name over a head. */
let seatsFor: BxState | null = null;
let seatList: StageSeat[] = [];
export function seatsOf(room: BxState | null): StageSeat[] {
  if (room === seatsFor) return seatList;
  seatsFor = room;
  const out: StageSeat[] = [];
  for (const p of room?.players ?? []) out[p.seat] = { char: p.char, team: p.team, nickname: p.nickname };
  seatList = out.map(s => s ?? { char: 'sensei' as CharId, team: 0, nickname: '' });
  return seatList;
}

/** What happened in the arena, passed to whoever draws it, at the moment it is shown. */
const listeners = new Set<(events: BxEvent[]) => void>();
export const bxEvents = {
  on(fn: (events: BxEvent[]) => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

/** The conversation about the arena: pictures in, thumbs out. One for the whole screen (see bxPipe.ts). */
export const bxPipe = new Pipe({
  seats: () => seatsOf(useBxStore.getState().room),
  mySeat: () => { const r = useBxStore.getState().room; return r && !r.amSpectator ? r.mySeat : -1; },
  send: m => {
    const room = useBxStore.getState().room;
    if (room && room.status === 'round') { try { (socket as any).emit('bx:in', { matchId: room.id, ...m }); } catch { /* the next one carries the stick */ } }
  },
  onEvents: ev => { for (const fn of listeners) fn(ev); },
});

// ── The store ───────────────────────────────────────────────────────────────────

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface BxStore {
  room: BxState | null;
  emotes: EmoteEntry[];
  list: BxListItem[];
  watchList: BxWatchItem[];
  busy: boolean;
  error: string | null;
  /** Set when the room closed under somebody who was watching; shown once, then cleared. */
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  measure: () => Promise<void>;
  createRoom: (nickname: string, mode: BxMode, opts?: { target?: number; arena?: string }) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  /** Sit down to watch a room. Resolves true when the viewer is in. */
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  /** A lobby change: the rider, the side, the kind of room, the target, the arena, a computer player. Resolves true when the server took it. */
  act: (event: 'pick' | 'team' | 'mode' | 'target' | 'arena' | 'add_bot' | 'remove_bot', body?: Record<string, unknown>) => Promise<boolean>;
  start: () => Promise<boolean>;
  rematch: () => Promise<void>;
  emote: (e: string) => void;
  clearClosed: () => void;
  clearError: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
}

/** What to keep when a room (state) arrives. */
function seat(d: BxState, prev: BxState | null): Partial<BxStore> {
  if (prev && prev.id !== d.id) { left.add(prev.id); bxPipe.reset(); }
  left.delete(d.id);
  // a new match begins (or the room is another): the old ice is forgotten
  if (!prev || prev.id !== d.id || (prev.status !== 'round' && d.status === 'round')) bxPipe.reset();
  return { room: d, busy: false, closed: false };
}

export const useBxStore = create<BxStore>((set, get) => ({
  room: null, emotes: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,

  ...tableActions('bx', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),

  fetchList: async () => { try { set({ list: unwrap<BxListItem[]>(await emitWithAck<void, any>('bx:list')) }); } catch { /* the list is a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<BxWatchItem>('bx'); if (l) set({ watchList: l }); },

  /** The way to the server and back, a few times; the quickest answer is believed. The phone's own rider is shown that far ahead. */
  measure: async () => {
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try { unwrap(await emitWithAck<void, any>('bx:time')); best = Math.min(best, Date.now() - t0); } catch { /* try the next */ }
    }
    if (Number.isFinite(best)) bxPipe.rtt = Math.max(20, Math.min(600, best));
  },

  createRoom: async (nickname, mode, opts = {}) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<BxState>(await emitWithAck<any, any>('bx:create', { nickname, mode, target: opts.target, arena: opts.arena, engine: ENGINE }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<BxState>(await emitWithAck<any, any>('bx:join', { code, nickname, engine: ENGINE }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<BxState>(await emitWithAck<any, any>('bx:spectate', { code, nickname }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    bxPipe.reset();
    set({ room: null, emotes: [] });
    try { await emitWithAck<any, any>('bx:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  act: async (event, body = {}) => {
    const { room } = get();
    if (!room) return false;
    try {
      const r = await emitWithAck<any, any>(`bx:${event}`, { matchId: room.id, ...body });
      if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; }
      return true;
    } catch (e: any) { set({ error: e.message }); return false; }
  },
  start: async () => {
    const { room } = get();
    if (!room) return false;
    try {
      const r = await emitWithAck<any, any>('bx:start', { matchId: room.id });
      if (!r.ok) { set({ error: r.error }); return false; }
      return true;
    } catch (e: any) { set({ error: e.message }); return false; }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('bx:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('bx:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },
}));

// ── What the server tells us ────────────────────────────────────────────────────

(socket as any).on('bx:state', (d: BxState) => {
  if (left.has(d.id)) return;
  useBxStore.setState(s => {
    if (s.room && s.room.id !== d.id) return {};
    return seat(d, s.room);
  });
});
(socket as any).on('bx:snap', (d: BxPicture) => {
  const room = useBxStore.getState().room;
  if (!room || room.id !== d.id) return;
  bxPipe.ingest(d, Date.now());
});
(socket as any).on('bx:emote', (d: { id: string; u: string; e: string }) => {
  useBxStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('bx:list_update', (l: BxListItem[]) => useBxStore.setState({ list: l }));
// The last player went while somebody was watching: the room is over.
(socket as any).on('bx:gone', (d: { id: string }) => {
  left.add(d?.id);
  useBxStore.setState(s => {
    if (s.room?.id !== d?.id) return {};
    bxPipe.reset();
    return { room: null, emotes: [], closed: true };
  });
});
// Somebody woke us up (the sound and the buzz are the kit's); or the host or staff took us off the table.
bindTableEvents('bx', {
  onNudged: from => useBxStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useBxStore.getState().room;
    if (r) left.add(r.id);
    bxPipe.reset();
    useBxStore.setState({ room: null, emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

/**
 * Back after a reload or a drop: the server holds the seat, and this asks for it. A lobby that forgot us is walked
 * back into by its code; anything later is over — except a watcher, who sits down again.
 */
registerMatchResume<BxState>('bx:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useBxStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useBxStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useBxStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useBxStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useBxStore.getState().joinRoom(stale.code, name);
  else useBxStore.setState({ room: null, emotes: [] });
});

// A way for a browser test to look at the arena (the development build only; none of this is in the app that is shipped).
if (import.meta.env.DEV) {
  (window as unknown as { __bxDebug: () => unknown }).__bxDebug = () => {
    const room = useBxStore.getState().room;
    const v = bxPipe.view(Date.now());
    return {
      room: room ? { id: room.id, status: room.status, mode: room.mode, mySeat: room.mySeat, wins: room.wins, target: room.target, arena: room.arena } : null,
      phase: v?.phase, scores: v?.scores, pictures: bxPipe.pictures, rtt: bxPipe.rtt,
      balls: v?.balls.map(b => ({ x: Math.round(b.x), y: Math.round(b.y), owner: b.owner })),
      paddles: v?.paddles.map(p => ({ u: Math.round(p.u), len: Math.round(p.len), shotCd: p.shotCd, abilCd: p.abilCd, abilT: p.abilT, gone: p.gone })),
    };
  };
}
