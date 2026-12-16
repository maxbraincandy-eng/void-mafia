/**
 * აზაზელი — the rules, with no table and no sockets: the possession, the night, the vote and who wins.
 * (The internal prefix is still `one`: files, socket events `one:*` and the room kit are unchanged; only the game is new.)
 *
 * INTERPRETATIONS of the owner's text where it could be read two ways (each is also in the report):
 *  1. Azazel is a demon, not a card: it lives in ONE player at a time (its host). Several demons never share a host.
 *     The roles are Azazel (x1 or x2), Exorcist (optional) and Citizen. A player who hosts a demon is still a citizen
 *     (or the exorcist) by role; "possessed" is only a state, and it is secret and private to him.
 *  2. Nobody dies at night. The only way out is the day vote (an expelled player becomes a ghost: a spectator who still
 *     sees the table).
 *  3. The night, in this order: (a) if the exorcist is alive he protects ONE OTHER alive player (a timeout or no choice
 *     = a random other alive player; he never protects himself; the choice must arrive inside his window, the first
 *     part of the night); (b) each demon, in a random order, leaves its host and moves to a random alive player who is
 *     not a CURRENT host of any demon (so the demon always changes body and two demons never share one), not the
 *     protected player, and not already taken by another demon this night. If nobody is left it stays. It may move
 *     into the exorcist. The old host is NOT told where it went: he only learns, next morning, that evil is no longer in
 *     him ("შენში ბოროტება არ არის").
 *  4. The night lasts exactly `night` seconds whether or not the exorcist exists or is alive, and whatever anyone does,
 *     so timing tells nothing. The screen of the night is the same for everybody, an exorcist step is shown whenever the
 *     exorcist is IN the game (alive or not), and the orb that hops between silhouettes on it is decoration only.
 *  5. Private message, after the deal and every morning, to every alive player and about HIMSELF only: possessed or
 *     not. Nobody learns anything about anybody else, and the exorcist knows only that he is the exorcist.
 *  6. The vote: everybody alive votes secretly and at once for one OTHER alive player. The most votes expels, but only
 *     with at least 2 votes and a plurality. A tie among the top (each with at least 2 votes) -> ONE runoff vote among
 *     the tied only (everybody alive votes, for a tied candidate other than himself); a tie again, or nobody with 2
 *     votes -> nobody is expelled. Someone who did not vote has no vote. Expulsion reveals ONLY whether the expelled
 *     was possessed. A possessed player expelled destroys that demon.
 *  7. Win: citizens (everybody but the live hosts) when no demon is left. The demons when, after any expulsion (and at
 *     the start of every night), alive hosts >= alive non-hosts (1 demon: 1 host vs 1 citizen; 2 demons: 2 vs 2, 2 vs 1).
 *     Citizens are checked first. Winners: a citizen victory is everybody's (the expelled hosts were victims, freed
 *     with the rest); a demon victory belongs to the hosts alive at the end only.
 *  8. Players who left or are offline stay in the game as bodies: they are alive, can be possessed, protected or
 *     expelled, never hold the game up (they have no vote and nobody waits for them), and the exorcist who left
 *     protects a random player.
 *  9. Talk: the living chat in the lobby, the day, the vote, the reveal, the expulsion and the results; the deal and the night are
 *     silent for them (atmosphere, and nobody can signal while the demon moves). The expelled and the watchers are "ghosts": while a game is
 *     on they have a chat of their own that only ghosts see (they may write at night too: no living player can read it), and in the voice
 *     room the expelled and the watchers only listen (services/oneService.ts: say, audience, history, oneVoiceRights).
 * 10. The exorcist switch is ON by default and works at every table size (4 players: 1 Azazel + 1 exorcist + 2 citizens). It is a role dealt
 *     to ONE random seat (a bot too); only he is told, so at a table of 4 an observer sees him in one game out of four.
 */
export declare const ENGINE = 2;
export declare const MIN_PLAYERS = 4;
export declare const MAX_PLAYERS = 12;
export declare const TWO_AZAZEL_MIN = 7;
export type Role = 'azazel' | 'exorcist' | 'citizen';
export interface OneSettings {
    azazels: 1 | 2;
    exorcist: boolean;
    day: number;
    night: number;
    ai: boolean;
    narrate: boolean;
}
export declare const DAY_OPTIONS: number[];
export declare const NIGHT_OPTIONS: number[];
export declare const DEFAULT_SETTINGS: OneSettings;
/** The exorcist chooses during the first part of the night; the rest is the demon's move. */
export declare const EXORCIST_WINDOW = 0.62;
/** Tests and the browser harness may use very short phases (the real game never goes below the options above). */
export declare const fastMode: () => boolean;
export declare function cleanSettings(input: unknown, cur: OneSettings): OneSettings;
export type SettingsIssue = {
    code: 'two';
    need: number;
} | null;
/** Two Azazels need a big enough table. */
export declare const settingsIssue: (s: OneSettings, players: number) => SettingsIssue;
export interface RoleCounts {
    azazel: number;
    exorcist: number;
    citizen: number;
}
export declare const roleCounts: (s: OneSettings, players: number) => RoleCounts;
export interface Demon {
    host: string;
    alive: boolean; /** The host at the start, then after every night. */
    trail: string[];
}
/** `n` distinct random seats. */
export declare function pickHosts(seats: string[], n: number, rnd: () => number): string[];
/** The exorcist's choice, checked: an alive player other than himself. */
export declare function cleanProtect(exorcist: string, alive: string[], raw: unknown): string | null;
/** What he gets when he did not choose in time: a random other alive player. */
export declare function autoProtect(exorcist: string, alive: string[], rnd: () => number): string | null;
export interface Move {
    demon: number;
    from: string;
    to: string;
    stayed: boolean;
}
/**
 * Every live demon leaves its host and enters a random alive player who is not a current host, not the protected one and
 * not taken by another demon this night; with nobody left it stays. The demons go in a random order. Pure: `demons` is
 * not changed, the new hosts are in `moves`.
 */
export declare function moveDemons(alive: string[], demons: Demon[], protectedId: string | null, rnd: () => number): Move[];
export interface Round {
    counts: Record<string, number>;
    max: number; /** Everybody on top, when the top has at least 2 votes. */
    top: string[];
    expelled: string | null;
    tied: string[];
}
/** `votes`: voter -> the one he voted for (in a runoff only the candidates may be in it). */
export declare function resolveRound(votes: Record<string, string>): Round;
export type Winner = 'citizens' | 'azazel';
/** Null while the game goes on. Citizens first: with no demon left nothing else counts. */
export declare function judge(aliveCount: number, liveHosts: number): Winner | null;
//# sourceMappingURL=oneCore.d.ts.map