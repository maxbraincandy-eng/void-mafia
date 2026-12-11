import type { Room } from '../types/index.js';

// ── Classic mode: a tied tribunal asks the room whether to punish both ──
// (tie rule "double_vote"). Don mode has its own runoff and does not use this.
export interface ClassicTie { ids: string[]; votes: Record<string, boolean>; queue: string[]; /** the tied players are still giving their 30-second defence */ defense?: boolean }
export const classicTies = new WeakMap<Room, ClassicTie>();
export function classicTie(room: Room): ClassicTie | null { return classicTies.get(room) ?? null; }
export function classicTiePending(room: Room): boolean { return !!classicTies.get(room) && room.phase === 'voting'; }
export function doubleElimView(room: Room): { tieCandidates: string[]; yes: number; no: number } | null {
  const dm = room.donModeState;
  if (dm) {
    const v = Object.values(dm.doubleEliminationVotes);
    return { tieCandidates: dm.tieCandidates, yes: v.filter(x => x).length, no: v.filter(x => !x).length };
  }
  const ct = classicTies.get(room);
  if (!ct) return null;
  const v = Object.values(ct.votes);
  return { tieCandidates: ct.ids, yes: v.filter(x => x).length, no: v.filter(x => !x).length };
}

