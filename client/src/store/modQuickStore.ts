import { create } from 'zustand';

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
  /** The full dashboard (ModPanel), lifted above games. */
  full: boolean;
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
  setFull: (full) => set({ full }),
  openPanel: (tab) => set(s => ({ open: true, tab: tab ?? s.tab })),
  close: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
  setHidden: (hidden) => { writeHidden(hidden); set({ hidden }); },
  setCounts: (counts) => set({ counts }),
}));
