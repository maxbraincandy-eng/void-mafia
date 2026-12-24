/** The New Year calendar on this phone, and how far the phone's clock is from the server's. */
import { create } from 'zustand';
import { emitWithAck, socket } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import type { PlayerCosmetics, Res } from '@/types/index';

export interface NyBox { day: string; coins: number | null; frame: boolean; state: 'opened' | 'today' | 'locked' | 'missed' }
export interface NyCalendar { active: boolean; eligible: boolean; today: string; nextAt: number; now: number; boxes: NyBox[] }
export interface NyOpened { day: string; coins: number; frame: string | null; already: boolean; balance: number; cosmetics: PlayerCosmetics }

interface NewYearStore {
  cal: NyCalendar | null;
  /** whose calendar it is */
  owner: string | null;
  open: boolean;
  /** server time minus this phone's */
  offset: number;
  synced: boolean;
  setOpen: (v: boolean) => void;
  refresh: (profileId: string) => Promise<void>;
  openBox: (day: string) => Promise<NyOpened>;
  sync: () => Promise<void>;
}

const ask = <T>(event: string, data?: object) => emitWithAck<object | undefined, Res<T>>(event as any, data);
export const serverNow = (): number => Date.now() + useNewYearStore.getState().offset;

export const useNewYearStore = create<NewYearStore>((set, get) => ({
  cal: null, owner: null, open: false, offset: 0, synced: false,
  setOpen: open => set({ open }),
  refresh: async profileId => {
    if (get().owner !== profileId) set({ owner: profileId, cal: null });
    try {
      const sent = Date.now();
      const r = await ask<NyCalendar>('ny:calendar');
      if (r.ok && get().owner === profileId) set({ cal: r.data, offset: r.data.now - (sent + Date.now()) / 2, synced: true });
    } catch { /* next time */ }
  },
  openBox: async day => {
    const r = await ask<NyOpened>('ny:open', { day });
    if (!r.ok) throw new Error(r.error);
    useAuthStore.setState(s => (s.profile ? { profile: { ...s.profile, cosmetics: r.data.cosmetics } } : s));
    set(s => s.cal ? { cal: { ...s.cal, boxes: s.cal.boxes.map(b => b.day === day ? { ...b, state: 'opened', coins: r.data.already ? b.coins : r.data.coins } : b) } } : s);
    const owner = get().owner;
    if (owner) void get().refresh(owner);
    return r.data;
  },
  sync: async () => {
    try {
      const sent = Date.now();
      const r = await ask<{ now: number }>('ny:time');
      if (r.ok) set({ offset: r.data.now - (sent + Date.now()) / 2, synced: true });
    } catch { /* the phone's own clock then */ }
  },
}));

// a box waiting is asked again after a reconnection (the day may have turned meanwhile)
socket.on('connect', () => {
  const s = useNewYearStore.getState();
  if (s.cal && s.owner) void s.refresh(s.owner);
});
