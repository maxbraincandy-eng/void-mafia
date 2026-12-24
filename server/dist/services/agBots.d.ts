/**
 * 🤖 The owner's test company: a bot in every role, playing through the same actions a person's buttons call, each after a short
 * human-like pause. It runs beside `advance` (ag.ts calls both), so a bot can never hold the table up: every phase still has its clock.
 */
import * as G from './agService.js';
export declare function _setBotRng(fn: (() => number) | null): void;
export declare function botsAct(m: G.AgMatch, now: number): boolean;
//# sourceMappingURL=agBots.d.ts.map