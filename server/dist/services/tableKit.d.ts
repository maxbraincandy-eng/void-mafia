/**
 * What a table has, in every party game, the same way: who is watching it, who may be removed from
 * it, who holds it, who may be woken up, and whose voices may be heard in its voice room.
 *
 * ალიასი had all of this first (aliasService.ts), written out in the game's own terms. ტყუილების ოსტატი,
 * დახაზე და გამოიცანი, Codenames, ჯაშუში and რა? სად? როდის? are the same kind of table — a list of
 * people with a host among them — so what is the same is here, once, and each game's service calls it with its
 * own table. What differs stays in the game: what happens to the round when somebody walks out, and what a
 * watcher is allowed to see of it.
 *
 * Nothing here knows about sockets or about a game's rules.
 */
/** How somebody looks at the table, and whether they are staff. A guest has none of it. */
export interface Who {
    avatar?: string;
    avatarUrl?: string | null;
    frame?: string | null;
    /** A moderator or admin, who may remove people from any table they are at. */
    staff?: boolean;
}
export declare const person: (who?: Who) => Required<Who>;
/** Somebody at the table: a player, or somebody watching it. */
export interface Seat extends Required<Who> {
    userId: string;
    socketId: string;
    nickname: string;
    connected: boolean;
    /** A bot the host added (userId `bot:<game>:<n>`): always present, never heard, never counted. See tableBots.ts. */
    bot?: boolean;
}
/** What the kit needs a game's table to have. A game's own table has a great deal more. */
export interface Table<P extends Seat = Seat> {
    id: string;
    hostId: string;
    players: P[];
    /** Watching: at the table's screen and on its voice, not at the table. */
    spectators: Seat[];
    /** When each "wake up" was last sent, by `from>to`, so nobody can be buzzed over and over. */
    nudgedAt: Map<string, number>;
    /** Watchers who came in while a game was going on and take a seat when the next game starts (subset of `spectators`; made on first use). */
    waiting?: Set<string>;
    /** პირადი ოთახი: left out of every public list; joined with the code, an invite or a link (services/tablePrivacy.ts). */
    isPrivate?: boolean;
    /** A private table that whoever has the code may also watch. */
    allowWatch?: boolean;
}
/** The staff console removing somebody without sitting at the table. Only server code can pass it: a person's id is their account or socket. */
export declare const STAFF_PANEL = "staff:panel";
/** A table has room for this many watchers; past it the screen is a crowd, not an audience. */
export declare const MAX_SPECTATORS = 30;
/** A player can be buzzed by the same person only this often. */
export declare const NUDGE_COOLDOWN_MS = 8000;
export declare const isWatcher: (m: Pick<Table, "spectators">, userId: string) => boolean;
export declare const isPlayer: (m: Pick<Table, "players">, userId: string) => boolean;
/** A room is only open while somebody is still in it: presence is the honest test, not status. */
export declare const hasSomeoneIn: (people: Array<{
    connected: boolean;
}>) => boolean;
/**
 * Sit down to watch. A watcher is not a player: no seat, no hand, nothing to do, and they are not counted when
 * the table is full or when it is time to start. Somebody who is already playing and asks to watch their own
 * table is simply back at it, and the same watcher twice is one pair of eyes. `isNew` says the audience grew,
 * so the players can be told. Null when they were removed from this table, or the table has a crowd already.
 *
 * Whether this table may be watched *now* (not over, a game that allows it) is the game's to decide first.
 */
export declare function addWatcher(m: Table, userId: string, socketId: string, nickname: string, who?: Who): {
    isNew: boolean;
} | null;
/** A watcher gets up. Nothing happens to the game. Whether anything was removed. */
export declare function dropWatcher(m: Pick<Table, 'spectators'> & {
    waiting?: Set<string>;
}, userId: string): boolean;
export declare const isWaiting: (m: Pick<Table, "spectators"> & {
    waiting?: Set<string>;
}, userId: string) => boolean;
export declare const waitingCount: (m: Pick<Table, "spectators"> & {
    waiting?: Set<string>;
}) => number;
/** Is there a place for one more waiting person? The seats taken plus the people waiting must stay within the table's size. */
export declare const canWait: (m: Table, max: number) => boolean;
/**
 * How many seats a watcher could still take: in the lobby the seats not yet sat in, in a running game the seats of the
 * next one not yet spoken for (players + people already waiting). The client's "take a seat" button is shown when > 0.
 */
export declare const freeSeats: (m: Table, max: number, inLobby: boolean) => number;
/**
 * Coming into a table whose game is going on: watch it like a spectator, and wait for a seat in the next game. Null when removed from this
 * table, the crowd is full, or the seats of the next game are already all spoken for. Somebody already waiting is simply back.
 */
export declare function waitAtTable(m: Table, max: number, userId: string, socketId: string, nickname: string, who?: Who): {
    isNew: boolean;
} | null;
/**
 * The next game is being set up: the people waiting sit down (in the order they came), as far as the table has room. `make` builds the game's own
 * seat from the watcher. Returns who sat down.
 */
export declare function seatWaiting<P extends Seat>(m: Table<P>, max: number, make: (s: Seat) => P): P[];
/**
 * May `byUserId` remove `targetUserId`? The host may, and so may staff — a moderator or admin who is at the
 * table. A host can be removed too (by staff). If so, the person is written down as removed, and returned for
 * the game to take out of its own lists; null when it is not allowed, or there is nobody by that name here.
 */
export declare function kickTarget<P extends Seat>(m: Table<P>, byUserId: string, targetUserId: string): P | Seat | null;
/** The host hands the table to another player who is there. Whether it was handed over. */
export declare function handOver(m: Table, byUserId: string, targetUserId: string): boolean;
/** Who holds the table when the host has gone: somebody who is still there, else the first. Null for an empty table. */
export declare function nextHost<P extends Seat>(players: P[]): string | null;
/**
 * "Wake up": one player pokes another. Players only — a watcher is not heard, and does not poke either.
 * Returns who it is from, `'cooldown'` if they did it a moment ago, or null if it is not allowed.
 */
export declare function nudgeTarget<P extends Seat>(m: Table<P>, byUserId: string, targetUserId: string, now?: number): {
    from: string;
    to: P;
} | 'cooldown' | null;
/** How somebody looks, for a public list. */
export declare const lookOf: (p: Seat) => {
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
};
/** Who is watching — shown to everyone, so the players can see their audience. */
export declare const publicWatchers: (m: Pick<Table, "spectators">) => Array<{
    userId: string;
    nickname: string;
    avatar: string;
    avatarUrl: string | null;
    frame: string | null;
}>;
/**
 * How many are watching, as the others may be told: the owner who watches in stealth is not counted (nor listed
 * above), though they have the table's screen and sound like any watcher.
 */
export declare const watcherCount: (m: Pick<Table, "spectators">) => number;
/** What this viewer is, at this table: watching, and may they remove people. */
export declare function viewerFlags(m: Table, viewerUserId: string): {
    amSpectator: boolean;
    canModerate: boolean;
    amWaiting: boolean;
};
/**
 * Who may be HEARD in a table's voice room: the players. A watcher listens, and so does anybody else who turns
 * up in the room — a stranger who knows the id gets a token like anybody, but not a microphone. Decided here,
 * from who is actually at the table, and never from anything the asker says (the token route takes the
 * identity from the query string, so a watcher's own phone cannot be what keeps them quiet).
 *
 * Returns the rule for rooms named `<prefix>_<id>`; it answers null for any other room, so the token route can
 * leave every other game alone.
 */
export declare function voiceRights<M extends Pick<Table, 'players'>>(prefix: string, find: (id: string) => M | null): (room: string, identity: string) => {
    canPublish: boolean;
} | null;
//# sourceMappingURL=tableKit.d.ts.map