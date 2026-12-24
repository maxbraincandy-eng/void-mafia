import { type AliasCategory, type AliasDifficulty } from './aliasWords.js';
import { type VorCard } from './vorPack.js';
export type AliasStatus = 'waiting' | 'play' | 'finished';
/**
 * What the table knows about someone beyond their name: how they look, and whether they are staff.
 * Looked up from their profile when they sit down; a guest has none of it.
 */
export interface AliasWho {
    avatar?: string;
    avatarUrl?: string | null;
    frame?: string | null;
    /** A moderator or admin, who may remove people from any table they are in. */
    staff?: boolean;
}
export interface AliasPlayer extends Required<AliasWho> {
    userId: string;
    socketId: string;
    nickname: string;
    seat: number;
    connected: boolean;
    team: 0 | 1;
}
/** Someone watching: at the table's screen, on its voice, but not at the table. */
export interface AliasSpectator extends Required<AliasWho> {
    userId: string;
    socketId: string;
    nickname: string;
    connected: boolean;
}
/** The same engine plays two games: plain ალიასი, and ვოროვსკოი ალიასი (explain the MEANING of a thieves' slang word). */
export type AliasPack = 'alias' | 'vor';
/** ✓ guessed (+1) · ½ partly (+½) · ✗ skipped (the host's penalty, 0 or −1). */
export type VorMark = 'ok' | 'half' | 'skip';
export interface VorRoundCard extends VorCard {
    status: VorMark;
}
export declare const VOR_ROUND_SECONDS: readonly [45, 60, 90];
export declare const VOR_TARGETS: readonly [20, 30, 50];
export declare const VOR_TEAM_NAME_MAX = 16;
/** ალიასი — what the host may choose in the lobby. */
export declare const ALIAS_ROUND_SECONDS: readonly [30, 45, 60, 90];
export declare const ALIAS_TARGETS: readonly [20, 30, 50, 75];
export declare const ALIAS_TEAM_NAMES: [string, string];
export declare const ALIAS_TEAM_NAME_MAX = 16;
/** A filtered deck smaller than this is widened: a team would be playing it from memory. */
export declare const ALIAS_MIN_DECK = 60;
/** „აკრძალული!“: how often the other team may call it in one turn, and how soon after a new card. */
export declare const FORBIDDEN_PER_TURN = 3;
export declare const FORBIDDEN_GRACE_MS = 2500;
export interface AliasSettings {
    targetScore: number;
    roundSeconds: number;
    /** What a skipped word costs the team: 0 or 1. */
    skipPenalty: 0 | 1;
    teamNames: [string, string];
    /** „აკრძალული!“ is on. */
    forbidden: boolean;
    /** Empty = all of them. */
    difficulties: AliasDifficulty[];
    categories: AliasCategory[];
}
/**
 * The words these settings deal from. A choice too narrow to play keeps its categories and takes
 * every difficulty; narrower still (no category is, today) it is the whole bank. `matched` is what
 * the choice itself holds, so the host can be told when the deck is wider than what was asked for.
 */
export declare function aliasPool(f: Pick<AliasSettings, 'difficulties' | 'categories'>): {
    words: string[];
    matched: number;
};
/** Everything ვოროვსკოი adds to a table. Lives on the match only when `pack === 'vor'`. */
export interface VorState {
    teamNames: [string, string];
    /** What a skipped word costs the team: 0 or 1. */
    skipPenalty: 0 | 1;
    /** This room's own pool: the default, or the host's import (replacing or added to it). */
    cards: VorCard[];
    /** How many of `cards` came from an import (0 = the default pack as is). */
    imported: number;
    deck: number[];
    deckPos: number;
    /** The card on the table now — its meaning goes to the explainer only. */
    current: VorCard | null;
    /** Words settled in the running turn. */
    round: VorRoundCard[];
    /** After the clock: the turn laid open for the host to adjust and confirm. */
    review: {
        team: 0 | 1;
        describerId: string;
        cards: VorRoundCard[];
    } | null;
    kingPaid: boolean;
}
export interface AliasTurn {
    team: 0 | 1;
    describerId: string;
    endsAt: number;
    correct: number;
    skipped: number;
    /** Words resolved this turn, for the end-of-turn recap (word + gotIt; `by` = who called „აკრძალული!“ on it). */
    log: {
        word: string;
        got: boolean;
        by?: string;
    }[];
    /** Which card of the turn is in hand, and since when: a tap meant for the one before is refused. */
    cardNo: number;
    cardAt: number;
    forbidden: number;
    lastForbidden: {
        n: number;
        byId: string;
        byName: string;
        word: string;
    } | null;
}
export interface AliasMatch {
    id: string;
    code: string;
    /** პირადი ოთახი (services/tablePrivacy.ts). */
    isPrivate?: boolean;
    allowWatch?: boolean;
    status: AliasStatus;
    hostId: string;
    maxPlayers: number;
    players: AliasPlayer[];
    spectators: AliasSpectator[];
    /** Removed by the host or by staff: they do not get back in. */
    kicked: Set<string>;
    /** When each "wake up" was last sent, by `from>to`, so nobody can be buzzed over and over. */
    nudgedAt: Map<string, number>;
    pack: AliasPack;
    vor: VorState | null;
    settings: AliasSettings;
    scores: [number, number];
    deck: string[];
    deckPos: number;
    /** Rotating describer index per team. */
    describerIdx: [number, number];
    activeTeam: 0 | 1;
    turn: AliasTurn | null;
    currentWord: string | null;
    winner: 0 | 1 | null;
    dissolved: boolean;
    round: number;
    createdAt: number;
}
export interface AliasPublicState {
    id: string;
    code: string;
    pack: AliasPack;
    status: AliasStatus;
    hostId: string;
    maxPlayers: number;
    players: {
        userId: string;
        nickname: string;
        seat: number;
        connected: boolean;
        team: 0 | 1;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    /** Who is watching — shown to everyone, so the players can see their audience. */
    spectators: {
        userId: string;
        nickname: string;
        avatar: string;
        avatarUrl: string | null;
        frame: string | null;
    }[];
    settings: AliasSettings;
    /** ალიასი only: cards in the deck these settings deal from, and how many match the filter itself. */
    deckInfo: {
        size: number;
        matched: number;
    };
    scores: [number, number];
    activeTeam: 0 | 1;
    turn: {
        team: 0 | 1;
        describerId: string;
        describerName: string;
        endsAt: number;
        correct: number;
        skipped: number;
        cardNo: number;
        forbidden: number;
        forbiddenLeft: number;
        lastForbidden: {
            n: number;
            byId: string;
            byName: string;
            word: string;
        } | null;
    } | null;
    /** The word for an opponent who may call „აკრძალული!“ on it — only while that is switched on and the turn runs. */
    rivalWord: string | null;
    /** When it's between turns, the player who may press "start" for the active team. */
    nextDescriberId: string | null;
    lastTurnLog: {
        word: string;
        got: boolean;
        by?: string;
    }[] | null;
    /** ვოროვსკოი only. The meaning of the card is in here for the explainer alone; the review is for the whole table. */
    vor: {
        teamNames: [string, string];
        skipPenalty: 0 | 1;
        packSize: number;
        imported: number;
        word: string | null;
        meaning: string | null;
        progress: {
            ok: number;
            half: number;
            skip: number;
        };
        review: {
            team: 0 | 1;
            describerId: string;
            describerName: string;
            cards: VorRoundCard[];
            delta: number;
        } | null;
    } | null;
    /** The word — only ever populated for the active describer. */
    myWord: string | null;
    amDescriber: boolean;
    myTeam: 0 | 1 | null;
    /** The viewer is watching, not playing. */
    amSpectator: boolean;
    amWaiting?: boolean;
    /** Seats a watcher could still take (0 = none); only meaningful to a watcher. */
    seatsFree: number;
    /** The viewer may remove people from this table: they are the host, or staff. */
    canModerate: boolean;
    winner: 0 | 1 | null;
    dissolved: boolean;
    myUserId: string;
    round: number;
}
export interface AliasListItem {
    id: string;
    code: string;
    pack: AliasPack;
    hostName: string;
    playerCount: number;
    maxPlayers: number;
    status: AliasStatus;
    /** The room's rules, as the host set them. */
    targetScore: number;
    roundSeconds: number;
}
/** A table that can be watched: still in its lobby or being played. */
export interface AliasWatchItem extends AliasListItem {
    spectatorCount: number;
}
/** A table has room for this many watchers; past it the screen is a crowd, not an audience. */
export declare const MAX_SPECTATORS = 30;
export declare function createMatch(hostId: string, socketId: string, nickname: string, opts: {
    maxPlayers?: number;
    targetScore?: number;
    roundSeconds?: number;
    pack?: string;
}, who?: AliasWho): AliasMatch;
export declare function getMatch(id: string): AliasMatch | null;
export declare function getMatchByCode(code: string): AliasMatch | null;
export declare function getMatchForSocket(socketId: string): AliasMatch | null;
export declare function isSpectator(m: AliasMatch, userId: string): boolean;
export declare function listMatches(): AliasListItem[];
/** Tables a viewer can sit down to watch: in the lobby or in play, with somebody still there. */
export declare function listWatchable(): AliasWatchItem[];
export declare function joinMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: AliasWho): {
    match: AliasMatch;
    isNew: boolean;
} | null;
/**
 * Watch a table. Allowed in the lobby and in play, never at a table that has finished.
 *
 * A spectator is not a player: no team, no seat, no word, and they are not counted when the table
 * is full or when it is time to start. Someone who is already playing and asks to watch their own
 * table is simply back at it. `isNew` is true when the audience grew, so the players can be told.
 */
export declare function spectateMatch(matchId: string, userId: string, socketId: string, nickname: string, who?: AliasWho): {
    match: AliasMatch;
    isNew: boolean;
} | null;
/** A spectator walks out. Nothing happens to the game; a table nobody is at any more goes with them. */
export declare function leaveSpectator(matchId: string, userId: string): AliasMatch | null;
export declare function switchTeam(matchId: string, userId: string): AliasMatch | null;
export declare function leaveMatch(matchId: string, userId: string): AliasMatch | null;
/** The table someone is at, as a player or a watcher. */
export declare function tableOf(userId: string): AliasMatch | null;
/**
 * Remove someone from the table. The host may, and so may staff — a moderator or admin who is at
 * the table. A host can be removed too (by staff), and the table passes to someone else. The
 * person removed cannot sit back down at this table.
 */
export declare function kickFromTable(matchId: string, byUserId: string, targetUserId: string): {
    match: AliasMatch | null;
    target: AliasPlayer | AliasSpectator;
} | null;
/** The host hands the table to another player who is there. */
export declare function transferHost(matchId: string, byUserId: string, targetUserId: string): AliasMatch | null;
/** A player can be buzzed by the same person only this often. */
export declare const NUDGE_COOLDOWN_MS = 8000;
/**
 * "Wake up": one player pokes another. Players only — a watcher is not heard, and does not poke
 * either. Returns who it is from, `'cooldown'` if they did it a moment ago, or null if it is not
 * allowed.
 */
export declare function nudge(matchId: string, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: AliasPlayer;
} | 'cooldown' | null;
/** Re-attach a player who came back on a new socket. See liesService.resumeForUser. */
export declare function resumeForUser(userId: string, socketId: string): AliasMatch | null;
export declare function disconnectSocket(socketId: string): string | null;
/** Explicit leave during active play — end the match for everyone. */
export declare function dissolveMatch(matchId: string, leaverId: string): AliasMatch | null;
/** ალიასი: the host sets the table up in the lobby. Anything that is not one of the offered values is left as it was. */
export declare function setAliasSettings(matchId: string, byUserId: string, patch: Partial<Record<keyof AliasSettings, unknown>>): AliasMatch | null;
/** The host sets the table up in the lobby: round length, target, the cost of a skip, the teams' names. */
export declare function setVorSettings(matchId: string, byUserId: string, patch: {
    roundSeconds?: unknown;
    targetScore?: unknown;
    skipPenalty?: unknown;
    teamNames?: unknown;
}): AliasMatch | null;
/** The host brings a word pack of his own: it replaces the default or is added to it. Checked here, never taken on trust. */
export declare function importVorWords(matchId: string, byUserId: string, raw: unknown, mode: unknown): {
    match: AliasMatch;
    added: number;
    duplicates: number;
} | {
    error: string;
};
/** Back to the built-in pack. */
export declare function resetVorWords(matchId: string, byUserId: string): AliasMatch | null;
/** The explainer settles the card in hand — guessed, partly, or skipped — and gets the next one. */
export declare function markVor(matchId: string, byUserId: string, mark: unknown): AliasMatch | null;
/** What a settled word is worth, and a whole turn. */
export declare const vorPoints: (status: VorMark, skipPenalty: number) => number;
export declare const vorDelta: (cards: {
    status: VorMark;
}[], skipPenalty: number) => number;
/** The host changes one word of the review with a tap: ✓ → ½ → ✗ → ✓. */
export declare function flipVorCard(matchId: string, byUserId: string, index: unknown): AliasMatch | null;
/**
 * The host confirms the turn: its points are added, and either the next team plays or — a team having reached
 * the target at the end of a full round, so both sides have had the same number of turns — the game is over.
 * A host who has dropped out of the room cannot hold the table: a player may confirm for him.
 */
export declare function confirmVorReview(matchId: string, byUserId: string): AliasMatch | null;
export declare function startMatch(matchId: string, byUserId: string): AliasMatch | null;
/** The next describer of the active team starts their timed turn. */
export declare function startTurn(matchId: string, byUserId: string): AliasMatch | null;
/**
 * Describer marks the current word. got=true → +1, got=false → skip (the table's penalty, min 0).
 * `cardNo` is the card the describer was looking at: if the other team has just had it replaced,
 * the tap must not settle a word nobody has read.
 */
export declare function markWord(matchId: string, byUserId: string, got: boolean, cardNo?: unknown): AliasMatch | null;
export type ForbiddenError = 'no' | 'stale' | 'soon' | 'cap';
/**
 * „აკრძალული!“ — a player of the other team says the describer used the word's root: the describing
 * team loses a point and the card is replaced. Everyone is told who called it. Kept hard to abuse:
 * opponents only, once per card (`cardNo`), not in the first moments of a card, and only
 * FORBIDDEN_PER_TURN times a turn.
 */
export declare function callForbidden(matchId: string, byUserId: string, cardNo: unknown, now?: number): AliasMatch | ForbiddenError;
/** Called by the turn timer when time is up. Advances to the other team. */
export declare function endTurn(matchId: string): AliasMatch | null;
export declare function rematch(matchId: string, byUserId: string): AliasMatch | null;
export declare function getSafeState(m: AliasMatch, viewerUserId: string): AliasPublicState;
/** The voice room of a match is named after it — the client and the token route both rely on this. */
export declare const aliasVoiceRoom: (matchId: string) => string;
/**
 * Who may be HEARD in a match's voice room.
 *
 * Only the players. A spectator listens, and so does anyone else who turns up in the room — a
 * stranger who knows the match id gets a token like anybody, but not a microphone. Returns null for
 * a room that is not an Alias one, so the token route can leave every other game alone.
 *
 * This is decided here, from who is actually at the table, and not from anything the asker says —
 * the token route takes the identity from the query string, so a spectator's own phone cannot be
 * what keeps them quiet.
 */
export declare function aliasVoiceRights(room: string, identity: string): {
    canPublish: boolean;
} | null;
/** Every table, for the sweeper that brings finished games back to the lobby. */
export declare const allMatches: () => AliasMatch[];
/** The owner closed the table (liveTables.ts): it is gone and nobody is tied to it. */
export declare function removeMatch(id: string): void;
//# sourceMappingURL=aliasService.d.ts.map