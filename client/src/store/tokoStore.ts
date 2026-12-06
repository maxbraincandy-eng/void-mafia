import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { registerMatchResume } from '@/lib/matchResume';
import { useAuthStore } from '@/store/authStore';
import { tableActions, bindTableEvents, fetchWatchItems, myTableId, type TableNotice, type Nudge, type TableStore } from '@/store/tableExtras';
import { ENGINE, type Cast } from '@/components/toko/derbyCore';
import type {
  TkState, TkListItem, TkWatchItem, TkLiveRow, TkFeedItem, TkMine, TkBoard, TkScope, TkSoloRun, TkSoloDone, TkSoloMode, TkBeaten, TkWireCast,
} from '@/types/toko';

function unwrap<T>(res: any): T { if (!res?.ok) throw new Error(res?.error ?? 'Unknown error'); return res.data as T; }

/**
 * Rooms this screen has walked out of. The server stops sending them, but a state already on its way must not put
 * the screen back in a room it left.
 */
const left = new Set<string>();

/** Who this screen is: the profile, or — for a guest — the socket, which is what the server calls them. */
export const myId = (): string => myTableId(useAuthStore.getState().profile?.id);

/** Whether this person is watching the room and not playing in it. */
export const isWatching = (room: TkState | null, meId: string): boolean => !!room && room.spectators.some(w => w.userId === meId);

// ── The throws on their way to the server ───────────────────────────────────────

/**
 * The phone plays the round itself and tells the server only what it did: where, and when, it threw. They are sent
 * in small messages a few times a second, each saying how many the phone believes were heard; the answer says how
 * many were, so what is lost on the way is sent again. The last message says the phone is done.
 */
interface Pipe {
  matchId: string | null; round: number; casts: Array<Cast | null>; acked: number; inflight: boolean; timer: ReturnType<typeof setTimeout> | null;
  wantFinal: boolean; finalDone: boolean; tries: number;
  /** A phone that has just been reloaded in the middle of a round knows nothing of what the server has heard: it says nothing until it is told. */
  hold: boolean;
}
const pipe: Pipe = { matchId: null, round: 0, casts: [], acked: 0, inflight: false, timer: null, wantFinal: false, finalDone: false, tries: 0, hold: false };
const BATCH = 80;
const FLUSH_MS = 450;

function resetPipe(matchId: string | null, round: number): void {
  if (pipe.timer) clearTimeout(pipe.timer);
  Object.assign(pipe, { matchId, round, casts: [], acked: 0, inflight: false, timer: null, wantFinal: false, finalDone: false, tries: 0, hold: false });
}
function scheduleFlush(ms: number): void {
  if (pipe.timer || pipe.finalDone) return;
  pipe.timer = setTimeout(() => { pipe.timer = null; flush(); }, ms);
}
function flush(): void {
  if (!pipe.matchId || pipe.finalDone) return;
  if (pipe.hold) { scheduleFlush(300); return; }
  if (pipe.inflight) { scheduleFlush(250); return; }
  const from = pipe.acked;
  const slice = pipe.casts.slice(from, from + BATCH);
  const last = from + slice.length >= pipe.casts.length;
  const final = pipe.wantFinal && last;
  if (!slice.length && !final) return;
  pipe.inflight = true;
  const matchId = pipe.matchId, round = pipe.round;
  const guard = setTimeout(() => { pipe.inflight = false; scheduleFlush(300); }, 4000);
  const body = { matchId, from, casts: slice.map(c => (c ? [c.t, c.x, c.y] : [0, -1, -1])) };
  (socket as any).emit(final ? 'toko:done' : 'toko:casts', body, (res: any) => {
    clearTimeout(guard);
    if (pipe.matchId !== matchId || pipe.round !== round) return;
    pipe.inflight = false;
    const have = res?.ok ? res.data?.have : undefined;
    if (typeof have === 'number' && have >= 0) {
      pipe.acked = Math.min(have, pipe.casts.length);
      pipe.tries = 0;
      if (final && pipe.acked >= pipe.casts.length) { pipe.finalDone = true; return; }
      if (pipe.acked < pipe.casts.length || pipe.wantFinal) scheduleFlush(final ? 120 : 80);
    } else {
      // Turned away (too often, or the round is not on): try again a little later — a few times, then let the room go on without it.
      if (++pipe.tries < 8) scheduleFlush(300);
    }
  });
}

/** A throw was made: it goes to the server with the next message. */
export function pushCast(c: Cast): void { pipe.casts.push(c); scheduleFlush(FLUSH_MS); }
/** The round is over for this phone: everything not yet sent goes, and the last word with it. */
export function finishCasts(): void { pipe.wantFinal = true; if (pipe.timer) { clearTimeout(pipe.timer); pipe.timer = null; } flush(); }
/** The throws this phone has made in the round it is playing, as the server heard them (for a phone that came back). */
export const castsSoFar = (): Cast[] => pipe.casts.filter((c): c is Cast => !!c);

// ── The store ───────────────────────────────────────────────────────────────────

export interface FeedEntry extends TkFeedItem { id: number; at: number }
export interface EmoteEntry { id: number; u: string; e: string; at: number }
let seq = 1;

interface TokoStore {
  room: TkState | null;
  /** The server's clock minus ours, as measured by the last ping (or, failing that, by the latest state). */
  offset: number;
  live: TkLiveRow[];
  feed: FeedEntry[];
  emotes: EmoteEntry[];
  list: TkListItem[];
  watchList: TkWatchItem[];
  me: { saved: boolean; stats: TkMine | null } | null;
  board: TkBoard | null;
  busy: boolean;
  error: string | null;
  /** Set when the room closed under somebody who was watching; shown once, then cleared. */
  closed: boolean;
  notice: TableNotice | null;
  nudgedBy: Nudge | null;
  beaten: TkBeaten | null;

  fetchList: () => Promise<void>;
  fetchWatchList: () => Promise<void>;
  fetchMe: () => Promise<void>;
  fetchBoard: (scope: TkScope) => Promise<void>;
  syncClock: () => Promise<void>;
  createRoom: (nickname: string, duel?: boolean) => Promise<boolean>;
  joinRoom: (code: string, nickname: string) => Promise<boolean>;
  /** Sit down to watch a room. Resolves true when the viewer is in. */
  spectateMatch: (code: string, nickname: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  startRound: () => Promise<void>;
  rematch: () => Promise<void>;
  emote: (e: string) => void;
  soloStart: (mode: TkSoloMode, opts?: { target?: string; kind?: 'best' | 'day' }) => Promise<TkSoloRun | null>;
  soloFinish: (runId: string, casts: Cast[]) => Promise<TkSoloDone | 'early' | null>;
  clearClosed: () => void;
  clearError: () => void;
  clearBeaten: () => void;
  clearNotice: TableStore['clearNotice'];
  nudge: TableStore['nudge'];
  kick: TableStore['kick'];
  transferHost: TableStore['transferHost'];
}

const nowOffset = (d: TkState) => d.serverNow - Date.now();

/** What to keep when a room (state) arrives: the room, a rough clock, and — when a new round begins — a clean slate. */
function seat(d: TkState, prev: TkState | null): Partial<TokoStore> {
  if (prev && prev.id !== d.id) left.add(prev.id);
  left.delete(d.id);
  const fresh = !prev || prev.id !== d.id || prev.round !== d.round || (prev.status !== 'round' && d.status === 'round');
  return { room: d, offset: nowOffset(d), ...(fresh ? { live: [], feed: [], emotes: [] } : {}), busy: false, closed: false };
}

export const useTokoStore = create<TokoStore>((set, get) => ({
  room: null, offset: 0, live: [], feed: [], emotes: [], list: [], watchList: [], me: null, board: null, busy: false, error: null, closed: false,
  notice: null, nudgedBy: null, beaten: null,

  ...tableActions('toko', () => get().room?.id ?? null),
  clearNotice: () => set({ notice: null }),
  clearClosed: () => set({ closed: false }),
  clearError: () => set({ error: null }),
  clearBeaten: () => set({ beaten: null }),

  fetchList: async () => { try { set({ list: unwrap<TkListItem[]>(await emitWithAck<void, any>('toko:list')) }); } catch { /* the list is a convenience */ } },
  fetchWatchList: async () => { const l = await fetchWatchItems<TkWatchItem>('toko'); if (l) set({ watchList: l }); },
  fetchMe: async () => { try { set({ me: unwrap(await emitWithAck<void, any>('toko:me')) }); } catch { /* shown as nothing held yet */ } },
  fetchBoard: async scope => {
    try { set({ board: unwrap<TkBoard>(await emitWithAck<any, any>('toko:board', { scope })) }); }
    catch (e: any) { set({ error: e.message }); }
  },

  /** A few pings; the quickest answer is the one believed: its half-way point is the best guess at the server's moment. */
  syncClock: async () => {
    let best: { rtt: number; offset: number } | null = null;
    for (let i = 0; i < 4; i++) {
      const t0 = Date.now();
      try {
        const r = unwrap<{ now: number }>(await emitWithAck<void, any>('toko:time'));
        const t1 = Date.now();
        const rtt = t1 - t0;
        if (!best || rtt < best.rtt) best = { rtt, offset: r.now + rtt / 2 - t1 };
      } catch { /* try the next */ }
    }
    if (best) set({ offset: best.offset });
  },

  createRoom: async (nickname, duel) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<TkState>(await emitWithAck<any, any>('toko:create', { nickname, duel: !!duel, engine: ENGINE }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  joinRoom: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<TkState>(await emitWithAck<any, any>('toko:join', { code, nickname, engine: ENGINE }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  spectateMatch: async (code, nickname) => {
    set({ busy: true, error: null });
    try {
      const d = unwrap<TkState>(await emitWithAck<any, any>('toko:spectate', { code, nickname }));
      set(seat(d, get().room));
      return true;
    } catch (e: any) { set({ busy: false, error: e.message }); return false; }
  },
  leaveRoom: async () => {
    const { room } = get();
    if (!room) return;
    left.add(room.id);
    resetPipe(null, 0);
    set({ room: null, live: [], feed: [], emotes: [] });
    try { await emitWithAck<any, any>('toko:leave', { matchId: room.id }); } catch { /* the server drops us when the socket goes anyway */ }
  },
  startRound: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('toko:start', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  rematch: async () => {
    const { room } = get();
    if (!room) return;
    try { const r = await emitWithAck<any, any>('toko:rematch', { matchId: room.id }); if (!r.ok) set({ error: r.error }); } catch (e: any) { set({ error: e.message }); }
  },
  emote: e => {
    const { room } = get();
    if (!room) return;
    try { (socket as any).emit('toko:emote', { matchId: room.id, e }); } catch { /* ignore */ }
  },

  soloStart: async (mode, opts = {}) => {
    try { return unwrap<TkSoloRun>(await emitWithAck<any, any>('toko:solo_start', { mode, target: opts.target, kind: opts.kind, engine: ENGINE })); }
    catch (e: any) { set({ error: e.message }); return null; }
  },
  soloFinish: async (runId, casts) => {
    // The server will not take a round before its whole length has passed there: a phone a little ahead of it asks again.
    for (let i = 0; i < 6; i++) {
      try {
        return unwrap<TkSoloDone>(await emitWithAck<any, any>('toko:solo_finish', { runId, casts: casts.map(c => [c.t, c.x, c.y] as TkWireCast) }));
      } catch (e: any) {
        if (e?.message !== 'early') { set({ error: e.message }); return null; }
        await new Promise(r => setTimeout(r, 700));
      }
    }
    return 'early';
  },
}));

// ── What the server tells us ────────────────────────────────────────────────────

(socket as any).on('toko:state', (d: TkState) => {
  if (left.has(d.id)) return;
  useTokoStore.setState(s => {
    if (s.room && s.room.id !== d.id) return {};
    if (d.status === 'round') {
      // A new round begins (the room was waiting, or it was another round): the pipe to the server starts again, empty.
      if (s.room && (s.room.round !== d.round || s.room.status !== 'round')) resetPipe(d.id, d.round);
      // A phone that has only just come back (it has no room yet) is in the middle of a round it knows nothing of: it
      // waits for the server to say what it has heard (the answer to its resume) before it says anything.
      else if (!s.room && (pipe.matchId !== d.id || pipe.round !== d.round)) { resetPipe(d.id, d.round); pipe.hold = true; }
    }
    return seat(d, s.room);
  });
});
(socket as any).on('toko:live', (d: { id: string; rows: TkLiveRow[] }) => {
  useTokoStore.setState(s => (s.room?.id === d.id ? { live: d.rows } : {}));
});
(socket as any).on('toko:feed', (d: { id: string; items: TkFeedItem[] }) => {
  useTokoStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    const keep = s.feed.filter(f => at - f.at < 6000);
    return { feed: [...keep, ...d.items.map(i => ({ ...i, id: seq++, at }))].slice(-8) };
  });
});
(socket as any).on('toko:emote', (d: { id: string; u: string; e: string }) => {
  useTokoStore.setState(s => {
    if (s.room?.id !== d.id) return {};
    const at = Date.now();
    return { emotes: [...s.emotes.filter(x => at - x.at < 3000), { id: seq++, u: d.u, e: d.e, at }].slice(-10) };
  });
});
(socket as any).on('toko:list_update', (l: TkListItem[]) => useTokoStore.setState({ list: l }));
// The last player went while somebody was watching: the room is over.
(socket as any).on('toko:gone', (d: { id: string }) => {
  left.add(d?.id);
  useTokoStore.setState(s => (s.room?.id === d?.id ? { room: null, live: [], feed: [], emotes: [], closed: true } : {}));
});
(socket as any).on('toko:beaten', (d: TkBeaten) => useTokoStore.setState({ beaten: d }));
// Somebody woke us up (the sound and the buzz are the kit's); or the host or staff took us off the table.
bindTableEvents('toko', {
  onNudged: from => useTokoStore.setState({ nudgedBy: { from, at: Date.now() } }),
  onKicked: by => {
    const r = useTokoStore.getState().room;
    if (r) left.add(r.id);
    resetPipe(null, 0);
    useTokoStore.setState({ room: null, live: [], feed: [], emotes: [], notice: by === 'staff' ? 'kicked-staff' : 'kicked-host' });
  },
});

/** What `toko:resume` answers: the room, and — for somebody in a round — the throws the server has heard from them. */
export interface TkResume extends TkState { myCasts?: TkWireCast[]; received?: number }
/** Throws a phone that came back (after a reload) must start from, to be handed to the arena when it opens. */
export const resumedCasts = { casts: [] as Cast[], matchId: '', round: 0 };

/**
 * Back after a reload or a drop: the server holds the seat, and this asks for it. A lobby that forgot us is walked
 * back into by its code; anything later is over — except a watcher, who sits down again.
 */
registerMatchResume<TkResume>('toko:resume', d => {
  if (d) {
    if (left.has(d.id)) return;
    // A phone with no throws of its own for this round (it was reloaded) takes up where the server heard it last.
    if (d.status === 'round' && !d.amSpectator && (pipe.matchId !== d.id || pipe.round !== d.round || pipe.hold)) {
      resetPipe(d.id, d.round);
      const heard = (d.myCasts ?? []).map(c => ({ t: c[0], x: c[1], y: c[2] }));
      const received = Math.max(d.received ?? 0, heard.length);
      pipe.casts = [...heard, ...Array<null>(received - heard.length).fill(null)];
      pipe.acked = received;
      resumedCasts.casts = heard; resumedCasts.matchId = d.id; resumedCasts.round = d.round;
    }
    const { myCasts: _m, received: _r, ...state } = d;
    void _m; void _r;
    useTokoStore.setState(s => seat(state, s.room));
    return;
  }
  if (pipe.hold) pipe.hold = false;
  const stale = useTokoStore.getState().room;
  if (!stale) return;
  const name = useAuthStore.getState().profile?.username ?? 'Player';
  if (stale.amSpectator) {
    void useTokoStore.getState().spectateMatch(stale.code, name).then(ok => { if (!ok) useTokoStore.setState({ room: null, live: [], closed: true }); });
    return;
  }
  if (stale.status === 'lobby') void useTokoStore.getState().joinRoom(stale.code, name);
  else useTokoStore.setState({ room: null, live: [], feed: [], emotes: [] });
});
