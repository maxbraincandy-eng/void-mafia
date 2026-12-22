import type { Server, Socket } from 'socket.io';
import { CodeGuard, type PrivacyTable } from '../services/tablePrivacy.js';
type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;
/** What a game says about itself so that private rooms are answered once, here. */
export interface PrivacyGame {
    /** The game's event prefix: `lies` makes `lies:set_privacy`. */
    prefix: string;
    getMatch(id: string): PrivacyTable | null;
    getMatchByCode(code: string): PrivacyTable | null;
    room(id: string): string;
    /** After the table's privacy changed: everybody's screen and the open lists. */
    settle(io: AnyServer, id: string): void;
    /** After the host switched the table: a game that keeps the flag elsewhere too (mfn's settings) brings it in step. */
    onPrivacy?(m: any): void;
}
/** Every game that has private rooms (for the owner's list, ownerRooms.ts). */
export declare const privacyGames: () => ReadonlyMap<string, PrivacyGame>;
/** One guard for every game: guessing codes of one game does not buy more tries at another. */
export declare const codeGuard: CodeGuard;
/**
 * Private rooms for one game on this socket (call it once per game, per connection):
 *  - `<prefix>:privacy_get` {matchId}                      → members: { isPrivate, allowWatch, code }
 *  - `<prefix>:set_privacy` {matchId, isPrivate?, allowWatch?} → the host switches the table, either way, any time
 *  - `<prefix>:create` {isPrivate: true}                    → the table is born private (see bornPrivate in the game's createMatch)
 *  - `<prefix>:join` / `:spectate` {code}                   → wrong codes are counted (5 a minute per connection); a private table
 *                                                             is watched only with the host's leave.
 * The room lists leave private tables out in each game's own list function (isListed).
 */
export declare function registerPrivacy(io: AnyServer, socket: AnySocket, g: PrivacyGame): void;
export {};
//# sourceMappingURL=tablePrivacySockets.d.ts.map