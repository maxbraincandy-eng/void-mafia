import { create } from 'zustand';
import { useSenseiCoopStore } from '@/store/senseiCoopStore';
import { useYavelaStore } from '@/store/yavelaStore';
import { useTokoStore } from '@/store/tokoStore';
import { useIceStore } from '@/store/iceStore';
import { useBxStore } from '@/store/bxStore';
import { useGalStore } from '@/store/galStore';
import { useTelStore } from '@/store/telStore';
import { useAucStore } from '@/store/aucStore';
import { useTrustStore } from '@/store/trustStore';
import { useIdentityStore } from '@/store/identityStore';
import { useDecodeStore } from '@/store/decodeStore';
import { useRingStore } from '@/store/ringStore';
import { useMineStore } from '@/store/mineStore';
import { useOneStore } from '@/store/oneStore';
import { useGspStore } from '@/store/gspStore';
import { useCourtStore } from '@/store/courtStore';
import { useAgStore } from '@/store/agStore';
import { useMfnStore } from '@/store/mfnStore';
import { useBnkStore } from '@/store/bnkStore';
import { useLkStore } from '@/store/lkStore';
import { useGuessStore } from '@/store/guessStore';

/**
 * Which of the games that have rooms is open — and whether it has been put aside.
 *
 * THE PROBLEM THIS EXISTS FOR
 * ───────────────────────────
 * A game was opened by the hub, drawn by the hub, and gone the moment the hub was: leave the Games page
 * for another tab and the game closed, and with it the room and the voice. ალიასი can be left without
 * leaving — a room is a place, and you can stand in it while you look at your messages — because its
 * table lives in the store and the app draws it. These two have rooms now, with voices, so they need the
 * same. The overlay is drawn from here by the app itself (see MainApp), above all the pages, and
 * "minimized" means: still in the room, still on its voice, the screen given back to the app, one
 * button at the top of every page to return.
 *
 * Only one is open at a time. Opening the other leaves the first one's room, as closing it would.
 */

export type DockGame = 'sensei' | 'yavela' | 'toko' | 'ice' | 'bx' | 'gal' | 'tel' | 'auc' | 'trust' | 'identity' | 'decode' | 'ring' | 'mine' | 'one' | 'gsp' | 'mfn' | 'bnk' | 'guess' | 'lk' | 'court' | 'ag';

interface GameDock {
  open: DockGame | null;
  /** Put aside: the room goes on, the voice goes on, the app is free. */
  minimized: boolean;
  /** Open one — or, when it is the one already open, come back to it. */
  show: (g: DockGame) => void;
  close: (g?: DockGame) => void;
  setMinimized: (minimized: boolean) => void;
}

export const useGameDock = create<GameDock>(set => ({
  open: null, minimized: false,
  show: g => set(s => (s.open === g ? { minimized: false } : { open: g, minimized: false })),
  close: g => set(s => (!g || s.open === g ? { open: null, minimized: false } : {})),
  // There is nothing to put aside unless something is open.
  setMinimized: minimized => set(s => (s.open ? { minimized } : {})),
}));

/** Whether the game is put aside while a room is still held — the pill is on screen, and the app makes room for it. */
export function useDockPill(): boolean {
  const open = useGameDock(s => s.open);
  const minimized = useGameDock(s => s.minimized);
  const senseiRoom = useSenseiCoopStore(s => !!s.room);
  const yavelaRoom = useYavelaStore(s => !!s.room);
  const tokoRoom = useTokoStore(s => !!s.room);
  const iceRoom = useIceStore(s => !!s.room);
  const bxRoom = useBxStore(s => !!s.room);
  const galRoom = useGalStore(s => !!s.room);
  const telRoom = useTelStore(s => !!s.room);
  const aucRoom = useAucStore(s => !!s.room);
  const trustRoom = useTrustStore(s => !!s.room);
  const identityRoom = useIdentityStore(s => !!s.room);
  const decodeRoom = useDecodeStore(s => !!s.room);
  const ringRoom = useRingStore(s => !!s.room);
  const mineRoom = useMineStore(s => !!s.room);
  const oneRoom = useOneStore(s => !!s.room);
  const gspRoom = useGspStore(s => !!s.room);
  const courtRoom = useCourtStore(s => !!s.room);
  const agRoom = useAgStore(s => !!s.room);
  const mfnRoom = useMfnStore(s => !!s.room);
  const bnkRoom = useBnkStore(s => !!s.room);
  const guessRoom = useGuessStore(s => !!s.room);
  const lkRoom = useLkStore(s => !!s.room);
  return !!open && minimized && (open === 'mine' ? mineRoom : open === 'ring' ? ringRoom : open === 'ag' ? agRoom : open === 'decode' ? decodeRoom : open === 'sensei' ? senseiRoom : open === 'yavela' ? yavelaRoom : open === 'toko' ? tokoRoom : open === 'ice' ? iceRoom : open === 'bx' ? bxRoom : open === 'gal' ? galRoom : open === 'tel' ? telRoom : open === 'auc' ? aucRoom : open === 'trust' ? trustRoom : open === 'identity' ? identityRoom : open === 'one' ? oneRoom : open === 'gsp' ? gspRoom : open === 'court' ? courtRoom : open === 'mfn' ? mfnRoom : open === 'bnk' ? bnkRoom : open === 'lk' ? lkRoom : guessRoom);
}
