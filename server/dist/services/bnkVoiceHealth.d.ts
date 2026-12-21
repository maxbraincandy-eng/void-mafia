/**
 * ბუნკერი — the health of the speaker's voice line in a one-person turn (speech, defense, last word). Pure rules, no sockets, no clock of its own:
 * bnkService.ts keeps one `TurnVoice` per turn and asks these functions; bnk.ts delivers the events they decide on.
 *
 * THE IDEA ("a baton"): the NEXT speaker is told early (`nextSpeaker` in every viewer's state), his phone prepares its line (bnk:voice_ready); when his turn
 * starts the listeners watch for his packets for a couple of seconds; if nothing comes they say so (bnk:voice_stall), the server tells HIS phone to rebuild
 * the line (bnk:voice_rebuild) and, if that does not help, tells the table (a banner) — so nobody waits in silence for a line that is dead.
 */
/** Listeners measure the speaker for this long before they may complain (the client's own window; the server accepts a report a little earlier than that). */
export declare const STALL_MIN_AGE_MS = 2000;
/** A listener may report at most once in this time, and a stall report counts for this long. */
export declare const REPORT_GAP_MS = 3000;
export declare const REPORT_TTL_MS = 8000;
/** The speaker's phone is told to rebuild at most this often, this many times in one turn; after that the table is told. */
export declare const REBUILD_GAP_MS = 4000;
export declare const MAX_REBUILDS = 2;
/** Relay rooms: the server sees the speaker's packets itself. "Silent" = none this far into the turn, from a phone that used the relay in the last minute. */
export declare const RELAY_SILENT_MS = 2000;
export declare const RELAY_RECENT_MS = 60000;
export interface Ready {
    at: number;
    ok: boolean;
    why: string;
    forNow: boolean;
}
export interface TurnVoice {
    key: string;
    /** When the turn was first seen (≈ its start). */
    at: number;
    /** listener → the time of his last stall report */
    stalls: Map<string, number>;
    rebuilds: number;
    lastRebuildAt: number;
    /** The table has been told (a banner) that this speaker's line is being mended. */
    trouble: boolean;
    /** userId → what his phone last said about its line (diagnostics). */
    ready: Map<string, Ready>;
    /** The speaker's own packets were seen by the server in this turn (relay rooms), or the speaker said he is ready during it. */
    heard: boolean;
}
export declare const newTurnVoice: (key: string, now: number) => TurnVoice;
/**
 * The next person to speak after the current one: the first one in the queue behind `qi` who is really here (a bot has no microphone, an absent
 * player is skipped by the turn itself). Null when nobody is left (the phase ends) — the turns are always in this one queue.
 */
export declare function nextVoiceSpeaker(queue: readonly string[], qi: number, eligible: (id: string) => boolean): string | null;
/** How many complaints it takes: one when two or fewer people are listening (a lone listener may be the only witness), otherwise two. */
export declare const stallQuorum: (listeners: number) => number;
export type StallVerdict = 'ignore' | 'wait' | 'rebuild' | 'banner';
/**
 * A listener says he hears nothing from the speaker. Returns what to do: 'ignore' (too early, too often, or the speaker was heard after all), 'wait'
 * (counted, not enough yet), 'rebuild' (tell the speaker's phone to make his line again) or 'banner' (it was already tried: tell the table).
 * Mutates `tv` (the report is recorded). The caller sets `tv.lastRebuildAt` / `rebuilds` / `trouble` when it acts on the verdict, through `applyVerdict`.
 */
export declare function stallVerdict(tv: TurnVoice, reporter: string, listeners: number, now: number): StallVerdict;
export declare function applyVerdict(tv: TurnVoice, v: StallVerdict, now: number): void;
/**
 * Relay rooms only (phone to phone through the server): the server itself sees the speaker's packets. True when, `RELAY_SILENT_MS` into the turn, none
 * came although this phone sent some through the relay in the last minute (so it is a relay phone, not one whose sound goes direct and invisible to us).
 */
export declare function relaySilent(tv: TurnVoice, lastRelayAt: number | undefined, now: number): boolean;
/** What the tick does about a silent relay speaker: the same ladder as the listeners' reports. */
export declare function relayVerdict(tv: TurnVoice, now: number): StallVerdict;
//# sourceMappingURL=bnkVoiceHealth.d.ts.map