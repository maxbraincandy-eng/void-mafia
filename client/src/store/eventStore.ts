/**
 * Live meetups on this phone: the list, the badge's numbers, and the one live room the phone is in (which stays while the person looks
 * elsewhere — components/events/EventHost.tsx keeps its sound).
 */
import { create } from 'zustand';
import { socket, emitWithAck } from '@/lib/socket';
import { eventText } from '@/components/events/strings';
import type { CommunityEvent } from '@/types/index';

export interface EvPerson { id: string; name: string; avatar: string; avatarUrl: string | null }
export type EvRole = 'host' | 'cohost' | 'speaker' | 'listener';
export interface EvStage extends EvPerson { role: Exclude<EvRole, 'listener'>; muted: boolean; micOn: boolean; camOn: boolean; camAllowed: boolean; online: boolean }
export interface EvState {
  id: string; title: string; startedAt: number | null; durationMin: number; hostId: string; cohostId: string | null;
  stage: EvStage[]; hands: EvPerson[]; audience: EvPerson[]; audienceCount: number;
  slides: Array<{ id: string; url: string }>; slide: number; pinned: string;
  cams: Array<{ userId: string; ready: boolean }>; video: 'sfu' | 'p2p'; p2pVoice: boolean; peak: number;
}
export interface EvChat extends Omit<EvPerson, 'id'> { id: string; userId: string; text: string; at: number }
export interface EvQuestion { id: string; authorId: string; authorName: string; text: string; at: number; votes: number; voters: string[]; answered: boolean }
export interface EvSummary { live: Array<{ id: string; title: string }>; soon: number; next: { id: string; title: string; eventAt: number } | null }
export interface EvDetail {
  event: CommunityEvent;
  /** the viewer is staff: may end or cancel it */
  staff: boolean;
  speaker: { lectures: number; ratingCount: number; ratingAvg: number; followers: number; followedByMe: boolean };
  comments: Array<{ stars: number; comment: string }>;
}
type Res<T> = { ok: boolean; data?: T; error?: string };

/** Ask the server; the answer's data, or its words thrown. */
export async function evAsk<T = null>(event: string, data?: object, timeout?: number): Promise<T> {
  const r = await emitWithAck<object | undefined, Res<T>>(event, data, timeout);
  if (!r?.ok) throw new Error(r?.error || 'შეცდომა');
  return r.data as T;
}

interface EventStore {
  events: CommunityEvent[];
  loaded: boolean;
  summary: EvSummary | null;
  /** the event whose sheet should be open (from a banner, a notification, a link) */
  focusId: string | null;
  roomId: string | null;
  state: EvState | null;
  chat: EvChat[];
  questions: EvQuestion[];
  staff: boolean;
  minimized: boolean;
  reactions: Array<{ key: number; emoji: string }>;
  notice: string | null;
  refresh: () => Promise<void>;
  refreshSummary: () => Promise<void>;
  focus: (id: string | null) => void;
  enter: (id: string) => Promise<boolean>;
  leave: () => void;
  setMinimized: (v: boolean) => void;
  say: (text: string | null) => void;
  /** an action inside the live room; a refusal is shown as the room's notice */
  act: (event: string, data?: object) => Promise<boolean>;
}

const OUT = { roomId: null, state: null, chat: [], questions: [], staff: false, minimized: false, reactions: [] };
let reactKey = 0;

export const useEventStore = create<EventStore>((set, get) => ({
  events: [], loaded: false, summary: null, focusId: null, notice: null, ...OUT,
  refresh: async () => {
    try { set({ events: await evAsk<CommunityEvent[]>('ev:list'), loaded: true }); }
    catch { set({ loaded: true }); }
  },
  refreshSummary: async () => { try { set({ summary: await evAsk<EvSummary>('ev:summary') }); } catch { /* next time */ } },
  focus: id => set({ focusId: id }),
  enter: async id => {
    if (get().roomId === id && get().state) { set({ minimized: false }); return true; }
    try {
      const d = await evAsk<{ state: EvState; chat: EvChat[]; questions: EvQuestion[]; staff: boolean }>('ev:enter', { id });
      if (!d) return false;
      set({ roomId: id, state: d.state, chat: d.chat, questions: d.questions, staff: d.staff, minimized: false, notice: null, focusId: null });
      return true;
    } catch (e: any) { set({ notice: e.message }); return false; }
  },
  leave: () => { if (get().roomId) socket.emit('ev:leave' as any, {}, () => {}); set(OUT); },
  setMinimized: v => set({ minimized: v }),
  say: text => set({ notice: text }),
  act: async (event, data) => {
    const id = get().roomId;
    if (!id) return false;
    try { await evAsk(event, { id, ...data }, event === 'ev:slide_add' ? 30_000 : undefined); return true; }
    catch (e: any) { set({ notice: e.message }); return false; }
  },
}));

const mine = (m: { id?: string }) => !!m?.id && m.id === useEventStore.getState().roomId;
let changeTimer: ReturnType<typeof setTimeout> | null = null;

socket.on('ev:state' as any, (s: EvState) => { if (mine(s)) useEventStore.setState({ state: s }); });
socket.on('ev:chat' as any, (m: { id: string; msg: EvChat }) => { if (mine(m)) useEventStore.setState(st => ({ chat: [...st.chat.slice(-99), m.msg] })); });
socket.on('ev:chat_deleted' as any, (m: { id: string; msgId: string }) => { if (mine(m)) useEventStore.setState(st => ({ chat: st.chat.filter(x => x.id !== m.msgId) })); });
socket.on('ev:questions' as any, (m: { id: string; list: EvQuestion[] }) => { if (mine(m)) useEventStore.setState({ questions: m.list }); });
socket.on('ev:react' as any, (m: { id: string; emoji: string }) => {
  if (!mine(m) || useEventStore.getState().minimized || document.hidden) return;
  const key = ++reactKey;
  useEventStore.setState(st => ({ reactions: [...st.reactions.slice(-5), { key, emoji: m.emoji }] }));
  setTimeout(() => useEventStore.setState(st => ({ reactions: st.reactions.filter(r => r.key !== key) })), 1700);
});
socket.on('ev:removed' as any, (m: { id: string; banned: boolean }) => {
  if (!mine(m)) return;
  useEventStore.setState({ ...OUT, notice: m.banned ? eventText().banned : eventText().removed });
});
// The end: the sheet of the event opens (the listener's asks for a rating, the speaker's shows who came).
socket.on('ev:ended' as any, (m: { id: string }) => { if (mine(m)) useEventStore.setState({ ...OUT, focusId: m.id }); });
socket.on('ev:changed' as any, () => {
  // everybody is told at once: not everybody asks at once
  if (changeTimer) return;
  changeTimer = setTimeout(() => {
    changeTimer = null;
    const s = useEventStore.getState();
    void s.refreshSummary();
    if (s.loaded) void s.refresh();
  }, 500 + Math.random() * 1500);
});

// The line came back (a new socket): go into the room again.
if (typeof window !== 'undefined') {
  window.addEventListener('vm:auth-ready', () => {
    const { roomId } = useEventStore.getState();
    void useEventStore.getState().refreshSummary();
    if (!roomId) return;
    evAsk<{ state: EvState; chat: EvChat[]; questions: EvQuestion[]; staff: boolean }>('ev:enter', { id: roomId })
      .then(d => { if (d && useEventStore.getState().roomId === roomId) useEventStore.setState({ state: d.state, chat: d.chat, questions: d.questions, staff: d.staff }); })
      .catch(e => { if (useEventStore.getState().roomId === roomId && socket.connected) useEventStore.setState({ ...OUT, notice: e.message }); });
  });
}
