import type { Room } from '../types/index.js';
export interface ClassicTie {
    ids: string[];
    votes: Record<string, boolean>;
    queue: string[]; /** the tied players are still giving their 30-second defence */
    defense?: boolean;
}
export declare const classicTies: WeakMap<Room, ClassicTie>;
export declare function classicTie(room: Room): ClassicTie | null;
export declare function classicTiePending(room: Room): boolean;
export declare function doubleElimView(room: Room): {
    tieCandidates: string[];
    yes: number;
    no: number;
} | null;
//# sourceMappingURL=classicTie.d.ts.map