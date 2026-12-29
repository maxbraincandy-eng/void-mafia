import { create } from 'zustand';
import type { SanctionAction } from '@/components/mod/modShared';

/** A question the admin tools ask before doing something: a sanction form, or a plain confirmation (with or without a text). */
export type ModAsk =
  | { kind: 'sanction'; action: SanctionAction; targetId: string; name: string }
  | {
    kind: 'confirm'; title: string; text?: string; confirm: string; danger?: boolean;
    input?: { label: string; placeholder?: string; required?: boolean; initial?: string; templates?: readonly string[]; max?: number };
    /** Does the thing; the returned words are shown as done. Throwing keeps the question open and shows why. */
    run: (value: string) => Promise<string | void>;
  };

export type ModQuickTab = 'reports' | 'susp' | 'restr' | 'live' | 'recent' | 'search' | 'room';
export interface ModQuickCounts { openReports: number; unassigned: number; suspiciousOnline: number }

const HIDE_KEY = 'vm_modq_hidden2'; // a new key: the shield was vanishing for good after one tap on "დამალვა" — everyone gets it back
const Y_KEY = 'vm_modq_y';

function readHidden(): boolean { try { return localStorage.getItem(HIDE_KEY) === '1'; } catch { return false; } }
function writeHidden(v: boolean): void { try { localStorage.setItem(HIDE_KEY, v ? '1' : '0'); } catch { /* private window */ } }
export function readFloatY(): number {
  try { const n = Number(localStorage.getItem(Y_KEY)); return Number.isFinite(n) && n >= 12 && n <= 85 ? n : 40; } catch { return 40; }
}
export function writeFloatY(y: number): void { try { localStorage.setItem(Y_KEY, String(Math.round(y))); } catch { /* ignore */ } }

interface ModQuickStore {
  open: boolean;
  tab: ModQuickTab;
  /** The floating shield is hidden by the moderator; the top-bar button and More-menu entry stay. */
  hidden: boolean;
  counts: ModQuickCounts | null;
  /** The full panel (components/mod/ModConsole), above every game screen. */
  full: boolean;
  /** The player card, above whichever panel opened it. */
  card: { id: string; name: string } | null;
  openCard: (id: string, name: string) => void;
  closeCard: () => void;
  ask: ModAsk | null;
  /** The room control screen (components/mod/RoomControl): a live-board table key. */
  room: string | null;
  setRoom: (key: string | null) => void;
  /** «გაუქმება» for the last reversible action, on screen for 10 seconds. */
  undo: { text: string; run: () => Promise<unknown>; n: number } | null;
  offerUndo: (text: string, run: () => Promise<unknown>) => void;
  clearUndo: () => void;
  setAsk: (a: ModAsk | null) => void;
  /** Short result line shown over the panels. */
  flash: { text: string; bad: boolean; n: number } | null;
  say: (text: string, bad?: boolean) => void;
  /** Bumped after every action so that open lists load again. */
  rev: number;
  bump: () => void;
  setFull: (v: boolean) => void;
  openPanel: (tab?: ModQuickTab) => void;
  close: () => void;
  setTab: (t: ModQuickTab) => void;
  setHidden: (v: boolean) => void;
  setCounts: (c: ModQuickCounts | null) => void;
}

export const useModQuickStore = create<ModQuickStore>((set) => ({
  open: false,
  tab: 'reports',
  hidden: readHidden(),
  counts: null,
  full: false,
  // The quick sheet gives way to the full panel; closing the full panel closes what it had opened.
  setFull: (full) => set(full ? { full, open: false } : { full, card: null, ask: null, room: null }),
  card: null,
  openCard: (id, name) => set({ card: { id, name } }),
  closeCard: () => set({ card: null }),
  ask: null,
  setAsk: (ask) => set({ ask }),
  room: null,
  setRoom: (room) => set({ room }),
  undo: null,
  offerUndo: (text, run) => set(s => ({ undo: { text, run, n: (s.undo?.n ?? 0) + 1 } })),
  clearUndo: () => set({ undo: null }),
  flash: null,
  say: (text, bad = false) => set(s => ({ flash: { text, bad, n: (s.flash?.n ?? 0) + 1 } })),
  rev: 0,
  bump: () => set(s => ({ rev: s.rev + 1 })),
  openPanel: (tab) => set(s => ({ open: true, tab: tab ?? s.tab })),
  close: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
  setHidden: (hidden) => { writeHidden(hidden); set({ hidden }); },
  setCounts: (counts) => set({ counts }),
}));
