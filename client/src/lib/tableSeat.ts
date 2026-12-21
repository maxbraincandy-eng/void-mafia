/**
 * "Take a seat" for a watcher — the pure rules the shared button is drawn from (components/ui/tableUi `TakeSeatBar`).
 *
 * The server owns the truth (tableKit.freeSeats → `seatsFree` in the state); this only decides what to SHOW. Taking the
 * seat is the table's own join: in the lobby it seats the watcher at once, in a running game it puts them on the
 * waiting list for the next game (`amWaiting`).
 */
export interface SeatView {
  amSpectator: boolean;
  amWaiting?: boolean;
  status: string;
  dissolved?: boolean;
  seatsFree?: number;
}

export type SeatOffer =
  | { kind: 'none' }
  /** A watcher who may sit now (lobby) or for the next game (running). */
  | { kind: 'take'; now: boolean }
  /** Already on the waiting list. */
  | { kind: 'waiting' }
  /** A watcher, but no seat is free. */
  | { kind: 'full' };

export function seatOffer(v: SeatView): SeatOffer {
  if (!v.amSpectator || v.status === 'finished' || v.dissolved) return { kind: 'none' };
  if (v.amWaiting) return { kind: 'waiting' };
  if ((v.seatsFree ?? 0) > 0) return { kind: 'take', now: v.status === 'waiting' };
  return { kind: 'full' };
}

/** A watcher may ask for a seat. */
export const canTakeSeat = (v: SeatView): boolean => seatOffer(v).kind === 'take';
