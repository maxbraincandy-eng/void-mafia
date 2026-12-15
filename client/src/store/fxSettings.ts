import { create } from 'zustand';

/** 🔊 / 📳 for the table games' sounds: remembered on this phone (a convenience, so every access is guarded). */
const KEY = 'fx-settings-v1';
export interface FxSettings { sound: boolean; vibration: boolean; volume: number }
const DEFAULTS: FxSettings = { sound: true, vibration: true, volume: 0.6 };

export function parseFx(raw: string | null | undefined): FxSettings {
  try {
    const o = JSON.parse(raw ?? '');
    const v = Number(o?.volume);
    return { sound: o?.sound !== false, vibration: o?.vibration !== false, volume: Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : DEFAULTS.volume };
  } catch { return { ...DEFAULTS }; }
}
const load = (): FxSettings => { try { return parseFx(localStorage.getItem(KEY)); } catch { return { ...DEFAULTS }; } };

interface Store extends FxSettings { set: (p: Partial<FxSettings>) => void }
export const useFxSettings = create<Store>((set, get) => ({
  ...load(),
  set: p => {
    const n: Partial<FxSettings> = { ...p };
    if (n.volume !== undefined) n.volume = Math.min(1, Math.max(0, Number(n.volume) || 0));
    set(n);
    const { sound, vibration, volume } = get();
    try { localStorage.setItem(KEY, JSON.stringify({ sound, vibration, volume })); } catch { /* a convenience */ }
  },
}));
