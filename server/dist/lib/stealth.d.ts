/**
 * The owner's stealth (Mod Control → Stealth): Invisible Mode and Ghost Mode.
 *
 * It began as "appear offline" — the online count, friends' presence, "currently playing" — and it has to hold
 * wherever else a person shows: a table that lists who is watching, counts them, or announces that somebody sat
 * down to watch. Every such place asks here, so the answer is the same everywhere and one switch covers them all.
 *
 * This file knows nothing else about the app (no database, no sockets of its own), so the games and their tests
 * can ask without pulling the rest in. friendService re-exports the switches for the code that always used them.
 */
export declare function setOffline(profileId: string, on: boolean): void;
export declare function isOffline(profileId: string | null | undefined): boolean;
/** Not to be shown online, nor offered in any invite picker. */
export declare const appearsOffline: (profileId: string | null | undefined) => boolean;
/**
 * The owner watching a private room (see ownerRooms.ts). Such a watcher is always unseen, whatever the switches say.
 * A record lasts as long as its table; it counts only while the person is a watcher there, so it ends when they leave
 * and holds again when they come back.
 */
export interface WatchRecord {
    /** Is this person at the table as a watcher right now? */
    present(): boolean;
    isPrivate(): boolean;
    /** Does the table still exist? */
    exists(): boolean;
    /** Came in while the room was private: stays unseen even if the host makes it public. */
    sticky?: boolean;
}
export declare function recordWatch(profileId: string, tableKey: string, record: WatchRecord): void;
/** Was this person let into this private room to watch? */
export declare function hasWatchPass(profileId: string, tableKey: string): boolean;
export declare function isPrivateWatching(profileId: string | null | undefined): boolean;
/** Not to be listed, counted or announced among the people at a table. */
export declare const isUnseen: (profileId: string | null | undefined) => boolean;
/** May not do anything the players would see or hear: chat, reactions, wake-ups, the microphone. */
export declare const isSilenced: (profileId: string | null | undefined) => boolean;
/** Not to appear online to this member of staff (oneself is always shown to oneself). */
export declare const hiddenOnlineFrom: (profileId: string | null | undefined, viewerId: string) => boolean;
/** Not to appear at a table in what this member of staff is shown. */
export declare const hiddenAtTableFrom: (profileId: string | null | undefined, viewerId: string) => boolean;
export declare function setWatchHidden(profileId: string, on: boolean): void;
export declare function isWatchHidden(profileId: string | null | undefined): boolean;
export declare function setInvisible(profileId: string, on: boolean): void;
export declare function isInvisible(profileId: string | null | undefined): boolean;
/** Ghost Mode extends Invisible: enabling it forces invisible on (turning it off leaves invisible as it was). */
export declare function setGhost(profileId: string, on: boolean): void;
export declare function isGhost(profileId: string | null | undefined): boolean;
/**
 * Of the people watching a table, those the others are allowed to see. The one who is watching in stealth is
 * left out of the list, out of the count and out of the "somebody sat down to watch" that follows from the list
 * — while they still get the table's screen and sound like any watcher.
 */
export declare function visibleWatchers<T extends {
    userId: string;
}>(list: readonly T[]): T[];
/** Hand over the socket server once, when it starts, so a socket id can be traced back to a profile. */
export declare function bindStealthIo(io: unknown): void;
export declare function isHiddenSocket(socketId: string): boolean;
/** Of the sockets watching a table, those the others are allowed to count. */
export declare function visibleSocketIds(ids: readonly string[]): string[];
/** Tests only. */
export declare function _resetStealthForTests(): void;
//# sourceMappingURL=stealth.d.ts.map