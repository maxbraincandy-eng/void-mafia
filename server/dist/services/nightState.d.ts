/**
 * Who has finished tonight, and what each player may see of their own move.
 *
 * Mafia, the don, the doctor and the solo or faction killers (maniac, arsonist,
 * vampire, werewolf, yakuza) may pick again and again until they press skip,
 * which locks the choice (or passes, with nobody picked). Everyone else acts
 * once, with one tap. Kept apart from gameService so the public room
 * view (roomService) can read it without importing the engine.
 */
import type { Room, Player, RoleKey, MyNight } from '../types/index.js';
export declare const canRetarget: (role: RoleKey | null) => boolean;
/** Skip presses of this night. Tied to the night's own action store, so none carries over. */
export declare function lockedTonight(room: Room): Set<string>;
export declare function isNightDone(room: Room, p: Player): boolean;
/** Is there anything this player could do tonight? (The night must not wait for one who cannot.) */
export declare function hasNightMove(room: Room, p: Player): boolean;
/** Players an escort has chosen tonight (another escort cannot be blocked). */
export declare function blockedTonight(room: Room): Set<string>;
export declare function toldTonight(room: Room): Map<string, MyNight['investigation']>;
export declare function myNightView(room: Room, p: Player): MyNight | null;
//# sourceMappingURL=nightState.d.ts.map