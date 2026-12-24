import { Room, Player, Phase, GameOverResult } from '../types/index.js';
export { isWinner } from './winner.js';
import { canRetarget, lockedTonight } from './nightState.js';
export { canRetarget, lockedTonight };
import { classicTie, classicTiePending, doubleElimView } from './classicTie.js';
export { classicTie, classicTiePending, doubleElimView };
export declare function startGame(room: Room): void;
/** The Don-mode Sheriff's step has one length, whatever happens inside it. */
export declare const SHERIFF_STEP_SECONDS = 20;
export declare function setPhase(room: Room, phase: Phase): void;
export declare function advancePhase(room: Room): Phase;
/** A draw is called after this many full night-and-day cycles in a row with nobody lost. */
export declare const QUIET_CYCLES_DRAW = 3;
/**
 * A moderator removes a player from the running game: they are out, nothing of
 * theirs stays pending and the winner is judged again. `advance`: the phase was
 * waiting for them, the caller must end it.
 */
export declare function ejectPlayer(room: Room, playerId: string): 'game_over' | 'advance' | 'stay';
/** How much a vote counts: the mayor's is double, and so is the one of whoever got Santa's gift (not both: the bigger one). */
export declare function voteWeight(room: Room, voter: Player | undefined): number;
export declare function resolveNight(room: Room): void;
/**
 * «გასქიფვა». For the roles that may change their mind (see canRetarget) it locks
 * the chosen target (or passes, with none chosen). For the other roles it passes the night. Either way
 * nothing can be changed afterwards.
 */
export declare function skipNight(room: Room, actor: Player): void;
export declare function submitNightAction(room: Room, actor: Player, targetId: string): void;
/**
 * Sheriff results that can be given now. A check is final on the tap, but an
 * escort can still cancel it, so while a living escort has not chosen, the
 * answer waits. `nightOver`: nobody can block any more.
 */
export declare function takeInvestigations(room: Room, nightOver?: boolean): {
    actorId: string;
    result: NonNullable<ReturnType<typeof getInvestigationResult>>;
}[];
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
/**
 * Is the game over, and for whom? While a solo killer lives no faction can win:
 * not the town, and no parity (mafia, yakuza, cult) either. A solo killer wins
 * when they are at least as many as everyone else and nobody left can stop them.
 * `voteIsNext`: the table votes before the next night, so a heavier vote (mayor,
 * Santa's gift) can still stop them.
 */
export declare function checkWin(room: Room, voteIsNext?: boolean): boolean;
export declare function buildGameOverResult(room: Room): GameOverResult;
/**
 * Has every living, connected player with a move tonight finished? A player the
 * escort has already chosen is not waited for: their move is cancelled anyway.
 */
export declare function allNightActionsSubmitted(room: Room): boolean;
/** May the night close before its clock? Not while paused, and not a night in which nobody did anything. */
export declare function nightCanEndEarly(room: Room): boolean;
//# sourceMappingURL=gameService.d.ts.map