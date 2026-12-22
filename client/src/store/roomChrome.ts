import { useEffect, useState } from 'react';
import { create } from 'zustand';

/**
 * What the room's top-left menu needs to know and the room's screens cannot hand it directly: the table dock says "a game is on,
 * this is the host, here is the confirm to end it", the eye badge says "this many are watching, here is the list", and the
 * top bar says "put 😊 / 💬 here". One of each lives at a time (a person sits in one room), so a plain store is enough.
 */
export interface RoomDockInfo {
  prefix: string; matchId: string; meId: string; hostId: string; accent: string;
  /** The host may end the game that is going on (the confirm is the dock's own). */
  canEnd: boolean; playing: boolean; over: boolean;
  askEnd: () => void;
}
export interface RoomWatchInfo { count: number; open: () => void }

interface RoomChrome {
  dock: RoomDockInfo | null; watch: RoomWatchInfo | null; slot: HTMLElement | null;
  setDock: (d: RoomDockInfo | null) => void; setWatch: (w: RoomWatchInfo | null) => void; setSlot: (e: HTMLElement | null) => void;
}
export const useRoomChrome = create<RoomChrome>(set => ({
  dock: null, watch: null, slot: null,
  setDock: dock => set({ dock }),
  setWatch: watch => set({ watch }),
  setSlot: slot => set({ slot }),
}));

/** The line just under the top bar that holds `slot`, in px from the top of the screen — where panels hanging from the bar start. */
export function useSlotBottom(slot: HTMLElement | null, fallback = 56): number {
  const [px, setPx] = useState(fallback);
  useEffect(() => {
    if (!slot) return;
    const m = () => { const r = slot.getBoundingClientRect(); if (r.height) setPx(Math.round(r.bottom + 8)); };
    m();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(m) : null;
    ro?.observe(slot); window.addEventListener('resize', m);
    const t = window.setInterval(m, 1500);
    return () => { ro?.disconnect(); window.removeEventListener('resize', m); window.clearInterval(t); };
  }, [slot]);
  return px;
}
