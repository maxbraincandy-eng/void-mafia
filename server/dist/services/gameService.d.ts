import { Room, Player, Phase, GameOverResult } from '../types/index.js';
export { isWinner } from './winner.js';
import { classicTie, classicTiePending, doubleElimView } from './classicTie.js';
export { classicTie, classicTiePending, doubleElimView };
export declare function startGame(room: Room): void;
export declare function setPhase(room: Room, phase: Phase): void;
export declare function advancePhase(room: Room): Phase;
export declare function resolveNight(room: Room): void;
export declare function skippedTonight(room: Room): Set<string>;
export declare function skipNight(room: Room, actor: Player): void;
export declare function submitNightAction(room: Room, actor: Player, targetId: string): void;
export declare function getInvestigationResult(room: Room, actor: Player): {
    targetId: string;
    targetName: string;
    result: 'suspicious' | 'not_suspicious';
} | null;
export declare function getTrackResult(room: Room, actor: Player): {
    trackedName: string;
    visitedName: string | null;
} | null;
/** Submit actions for Don Mode special phases */
export declare function submitDonCheck(room: Room, actor: Player, targetId: string | null): void;
export declare function submitSheriffCheck(room: Room, actor: Player, targetId: string | null): void;
export declare function submitMafiaKillVote(room: Room, actor: Player, targetId: string): void;
export declare function submitDoubleEliminationVote(room: Room, voter: Player, yes: boolean): void;
export declare function allMafiaKillVotesSubmitted(room: Room): boolean;
export declare function allDoubleElimVotesSubmitted(room: Room): boolean;
export declare function submitNomination(room: Room, actor: Player, nomineeId: string | null): void;
export declare function submitVote(room: Room, voter: Player, targetId: string | null): void;
export declare function resolveVotes(room: Room): string | null;
export declare function checkWin(room: Room): boolean;
export declare function buildGameOverResult(room: Room): GameOverResult;
export declare function allNightActionsSubmitted(room: Room): boolean;
//# sourceMappingURL=gameService.d.ts.map