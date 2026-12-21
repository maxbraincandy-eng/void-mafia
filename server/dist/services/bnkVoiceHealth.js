/**
 * ბუნკერი — the health of the speaker's voice line in a one-person turn (speech, defense, last word). Pure rules, no sockets, no clock of its own:
 * bnkService.ts keeps one `TurnVoice` per turn and asks these functions; bnk.ts delivers the events they decide on.
 *
 * THE IDEA ("a baton"): the NEXT speaker is told early (`nextSpeaker` in every viewer's state), his phone prepares its line (bnk:voice_ready); when his turn
 * starts the listeners watch for his packets for a couple of seconds; if nothing comes they say so (bnk:voice_stall), the server tells HIS phone to rebuild
 * the line (bnk:voice_rebuild) and, if that does not help, tells the table (a banner) — so nobody waits in silence for a line that is dead.
 */
/** Listeners measure the speaker for this long before they may complain (the client's own window; the server accepts a report a little earlier than that). */
export const STALL_MIN_AGE_MS = 2000;
/** A listener may report at most once in this time, and a stall report counts for this long. */
export const REPORT_GAP_MS = 3000;
export const REPORT_TTL_MS = 8000;
/** The speaker's phone is told to rebuild at most this often, this many times in one turn; after that the table is told. */
export const REBUILD_GAP_MS = 4000;
export const MAX_REBUILDS = 2;
/** Relay rooms: the server sees the speaker's packets itself. "Silent" = none this far into the turn, from a phone that used the relay in the last minute. */
export const RELAY_SILENT_MS = 2000;
export const RELAY_RECENT_MS = 60000;
export const newTurnVoice = (key, now) => ({ key, at: now, stalls: new Map(), rebuilds: 0, lastRebuildAt: 0, trouble: false, ready: new Map(), heard: false });
/**
 * The next person to speak after the current one: the first one in the queue behind `qi` who is really here (a bot has no microphone, an absent
 * player is skipped by the turn itself). Null when nobody is left (the phase ends) — the turns are always in this one queue.
 */
export function nextVoiceSpeaker(queue, qi, eligible) {
    for (let i = qi + 1; i < queue.length; i++)
        if (eligible(queue[i]))
            return queue[i];
    return null;
}
/** How many complaints it takes: one when two or fewer people are listening (a lone listener may be the only witness), otherwise two. */
export const stallQuorum = (listeners) => (listeners <= 2 ? 1 : 2);
/**
 * A listener says he hears nothing from the speaker. Returns what to do: 'ignore' (too early, too often, or the speaker was heard after all), 'wait'
 * (counted, not enough yet), 'rebuild' (tell the speaker's phone to make his line again) or 'banner' (it was already tried: tell the table).
 * Mutates `tv` (the report is recorded). The caller sets `tv.lastRebuildAt` / `rebuilds` / `trouble` when it acts on the verdict, through `applyVerdict`.
 */
export function stallVerdict(tv, reporter, listeners, now) {
    if (now - tv.at < STALL_MIN_AGE_MS - 500)
        return 'ignore';
    const prev = tv.stalls.get(reporter);
    if (prev !== undefined && now - prev < REPORT_GAP_MS)
        return 'ignore';
    if (tv.heard)
        return 'ignore';
    tv.stalls.set(reporter, now);
    const fresh = [...tv.stalls.values()].filter(t => now - t <= REPORT_TTL_MS).length;
    if (fresh < stallQuorum(listeners))
        return 'wait';
    if (tv.lastRebuildAt && now - tv.lastRebuildAt < REBUILD_GAP_MS)
        return 'wait';
    return tv.rebuilds >= MAX_REBUILDS ? 'banner' : 'rebuild';
}
export function applyVerdict(tv, v, now) {
    if (v === 'rebuild') {
        tv.rebuilds++;
        tv.lastRebuildAt = now;
        tv.stalls.clear();
    }
    if (v === 'banner') {
        tv.trouble = true;
        tv.lastRebuildAt = now;
        tv.stalls.clear();
    }
}
/**
 * Relay rooms only (phone to phone through the server): the server itself sees the speaker's packets. True when, `RELAY_SILENT_MS` into the turn, none
 * came although this phone sent some through the relay in the last minute (so it is a relay phone, not one whose sound goes direct and invisible to us).
 */
export function relaySilent(tv, lastRelayAt, now) {
    if (tv.heard || now - tv.at < RELAY_SILENT_MS)
        return false;
    if (lastRelayAt === undefined)
        return false;
    if (lastRelayAt >= tv.at)
        return false;
    return tv.at - lastRelayAt <= RELAY_RECENT_MS;
}
/** What the tick does about a silent relay speaker: the same ladder as the listeners' reports. */
export function relayVerdict(tv, now) {
    if (tv.lastRebuildAt && now - tv.lastRebuildAt < REBUILD_GAP_MS)
        return 'ignore';
    if (tv.trouble)
        return 'ignore';
    return tv.rebuilds >= MAX_REBUILDS ? 'banner' : 'rebuild';
}
//# sourceMappingURL=bnkVoiceHealth.js.map