import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import { ENGINE, type CharId, type IceEvent } from '@/components/ice/iceCore';
import { Pipe } from '@/components/ice/icePipe';
import type { StageSeat } from '@/components/ice/iceStage';
import type { IceState, IceListItem, IceWatchItem, IceMode, IcePicture } from '@/types/ice';

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/**
 * Rooms this screen has walked out of. The server stops sending them, but a state already on its way must not put
 * the screen back in a room it left.
 */
const left = new Set<string>();

/** Who this screen is: the profile, or — for a guest — the socket, which is what the server calls them. */
export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);

/** Whether this person is watching the room and not playing in it. */
export const isWatching = (room: IceState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

// ── The ice, as the server plays it ─────────────────────────────────────────────

/** Who is at which seat, in the order of the world's bodies: what the stage needs to put a name over a head. */
let seatsFor: IceState | null = null;
let seatList: StageSeat[] = [];
export function seatsOf(room: IceState | null): StageSeat[] {
  if (room === seatsFor) return seatList;
  seatsFor = room;
  const out: StageSeat[] = [];
  for (const p of room?.players ?? []) out[p.seat] = { char: p.char, team: p.team, nickname: p.nickname };
  seatList = out.map(s => s ?? { char: 'sensei' as CharId, team: 0, nickname: '' });
  return seatList;
}

/** What happened on the ice, passed to whoever draws it, at the moment it is shown. */
const listeners = new Set<(events: IceEvent[]) => void>();
export const iceEvents = {
  on(fn: (events: IceEvent[]) => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; },
};

/** The conversation about the ice: pictures in, thumbs out. One for the whole screen (see icePipe.ts). */
export const icePipe = new Pipe({
  seats: () => seatsOf(useIceStore.getState().room),
  mySeat: () => { const r = useIceStore.getState().room; return r && !r.amSpectator ? r.mySeat : -1; },
  send: m => {
    const room = useIceStore.getState().room;
    if (room && room.status === 'round') { try { (socket as any).emit('ice:in', { matchId: room.id, ...m }); } catch { /* the next one carries the stick */ } }
  },
  onEvents: ev => { for (const fn of listeners) fn(ev); },
});

// ── The store ───────────────────────────────────────────────────────────────────

export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface IceStore {
  room: IceState | null;
  emotes: EmoteEntry[];
  list: IceListItem[];
  watchList: IceWatchItem[];
  busy: boolean;
  error: string | null;
  /** Set when the room closed under somebody who was watching; shown once, then cleared. */
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  measure: () => Promise<void>;
  createRoom: (nickname: string, mode: IceMode) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  /** Sit down to watch a room. Resolves true when the viewer is in. */
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  /** A lobby change: the rider, the side, the kind of room, a computer player. Resolves true when the server took it. */
  act: (event: 'pick' | 'team' | 'mode' | 'add_bot' | 'remove_bot', body?: Record<string, unknown>) => Promise<boolean>;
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
function seat(d: IceState, prev: IceState | null): Partial<IceStore> {
  if (prev && prev.id !== d.id) { left.add(prev.id); icePipe.reset(); }
  left.delete(d.id);
  // a new match begins (or the room is another): the old ice is forgotten
  if (!prev || prev.id !== d.id || (prev.status !== 'round' && d.status === 'round')) icePipe.reset();
  return { room: d, busy: false, closed: false };
}

export const useIceStore = create<IceStore>((set, get) => ({
  room: null, emotes: [], list: [], watchList: [], busy: false, error: null, closed: false, notice: null, nudgedBy: null,

  ...tableActions('ice', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),

  fetchList: async () => { try { set({ list: unwrap<IceListItem[]>(await emitWithAck<void, any>('ice:list')) }); } catch { /* the list is a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<IceWatchItem>('ice'); if (l) set({ watchList: l }); },

  /** The way to the server and back, a few times; the quickest answer is believed. The phone's own rider is shown that far ahead. */
  measure: async () => {
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const t0 = Date.now();
      try { unwrap(await emitWithAck<void, any>('ice:time')); best = Math.min(best, Date.now() - t0); } catch { /* try the next */ }
    }
    if (Number.isFinite(best)) icePipe.rtt = Math.max(20, Math.min(600, best));
  },

  createRoom: async (nickname, mode) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<IceState>(await emitWithAck<any, any>('ice:create', { nickname, mode, engine: ENGINE }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<IceState>(await emitWithAck<any, any>('ice:join', { code, nickname, engine: ENGINE }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<IceState>(await emitWithAck<any, any>('ice:spectate', { code, nickname }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    icePipe.reset();
    set({ room: null, emotes: [] });
    try { await emitWithAck<any, any>('ice:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  act: async (event, body = {}) => {
    const { room } = get();
    if (!room) return false;
    try {
      const r = await emitWithAck<any, any>(`ice:${event}`, { matchId: room.id, ...body });
      if (!r?.ok) { set({ error: r?.error ?? 'error' }); return false; }
      return true;
    } catch (e: any) { set({ error: e.message }); return false; }
  },
  start: async () => {
    const { room } = get();
    if (!room) return false;
    try {
      const r = await emitWithAck<any, any>('ice:start', { matchId: room.id });
      if (!r.ok) { set({ error: r.error }); return false; }
      return true;
    } catch (e: any) { set({ error: e.message }); return false; }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('ice:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('ice:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },
}));

// ── What the server tells us ────────────────────────────────────────────────────

(socket as any).on('ice:state', (d: IceState) => {
  if (left.has(d.id)) return;
  useIceStore.setState(s => {
    if (s.room && s.room.id !== d.id) return {};
    return seat(d, s.room);
  });
});
(socket as any).on('ice:snap', (d: IcePicture) => {
  const room = useIceStore.getState().room;
  if (!room || room.id !== d.id) return;
  icePipe.ingest(d, Date.now());
});
(socket as any).on('ice:emote', (d: { id: string; u: string; e: string }) => {
  useIceStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('ice:list_update', (l: IceListItem[]) => useIceStore.setState({ list: l }));
// The last player went while somebody was watching: the room is over.
(socket as any).on('ice:gone', (d: { id: string }) => {
  left.add(d?.id);
  useIceStore.setState(s => {
    if (s.room?.id !== d?.id) return {};
    icePipe.reset();
    return { room: null, emotes: [], closed: true };
  });
});
// Somebody woke us up (the sound and the buzz are the kit's); or the host or staff took us off the table.
bindTableEvents('ice', {
  onNudged: from => useIceStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useIceStore.getState().room;
    if (r) left.add(r.id);
    icePipe.reset();
    useIceStore.setState({ room: null, emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

/**
 * Back after a reload or a drop: the server holds the seat, and this asks for it. A lobby that forgot us is walked
 * back into by its code; anything later is over — except a watcher, who sits down again.
 */
registerMatchResume<IceState>('ice:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    useIceStore.setState(s => seat(d, s.room));
    return;
  }
  const stale = useIceStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useIceStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useIceStore.setState({ room: null, closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useIceStore.getState().joinRoom(stale.code, name);
  else useIceStore.setState({ room: null, emotes: [] });
});

// A way for a browser test to look at the ice (the development build only; none of this is in the app that is shipped).
if (import.meta.env.DEV) {
  (window as unknown as { __iceDebug: () => unknown }).__iceDebug = () => {
    const room = useIceStore.getState().room;
    const v = icePipe.view(Date.now());
    const me = room && !room.amSpectator ? v?.bodies[room.mySeat] : undefined;
    return {
      room: room ? { id: room.id, status: room.status, round: room.round, mode: room.mode, mySeat: room.mySeat, wins: room.wins } : null,
      phase: v?.phase, clock: v?.clock, sudden: v?.sudden, radius: v?.radius, seg: v?.seg, rd: v?.rd, pictures: icePipe.pictures, rtt: icePipe.rtt,
      me: me ? { x: me.x, y: me.y, vx: me.vx, vy: me.vy, stamina: me.stamina, state: me.state, size: me.size, bomb: me.bomb, rockets: me.rockets } : null,
      bodies: v?.bodies.map(b => ({ x: Math.round(b.x), y: Math.round(b.y), state: b.state, char: b.char })),
      crates: v?.crates.length, rockets: v?.rockets.length,
    };
  };
}
