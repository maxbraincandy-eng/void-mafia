/**
 * Private rooms, the same in every table game (პირადი ოთახი).
 *
 * A table is public or private. A private table is never in a public list (open rooms, the watch list, quick join)
 * and nobody can watch it without the host letting them (`allowWatch`); it is joined with its code, with a friend's
 * invite (which carries the code) or with a direct link (which carries it too). The host may switch a table either
 * way at any time. A game's service only has to leave private tables out of the lists it makes (`isListed`) and
 * to make a table private from the start when its host asked for it (`bornPrivate`); the events and the guessing
 * guard are the kit's (lib/tablePrivacySockets.ts).
 *
 * A PRIVATE TABLE PAYS NOTHING: no XP, no King points or other ranking, no statistics, medals, records or play log,
 * no coins. Every award path asks `countsForRewards(table)`; privateRewards.test.ts fails for one that does not.
 *
 * Nothing here knows about sockets. Rooms are in memory only, so nothing here is stored.
 */
// ── The switch ──────────────────────────────────────────────────────────────────
// Private (closed) rooms are OFF in every game for now (owner's decision): whatever a phone asks, a room is made open
// and listed, without an error. To bring them back turn this on, and `PRIVATE_ROOMS_ENABLED` in client/src/lib/tablePrivacy.ts.
let privateRooms = false;
export const privateRoomsAllowed = () => privateRooms;
/** For the tests of private rooms. */
export function setPrivateRoomsAllowed(on) { privateRooms = on; }
/** Is this table closed right now? */
export function isClosed(table) {
    const m = table;
    const s = m.settings;
    const c = m.config;
    return !!(m.isPrivate || s?.isPrivate || s?.privateTable || s?.password || c?.isPrivate || c?.password);
}
/** A new game starts at this table: from here on, what the table is (and becomes) decides whether it counts. */
export function gameStarts(table) { table.wasPrivate = isClosed(table); }
/**
 * THE check, for every award path: may the game at this table pay anything? Not if the table is closed, and not if it
 * was closed at any moment of this game — opening it just before the end changes nothing.
 */
export const countsForRewards = (table) => !table.wasPrivate && !isClosed(table);
/** Does this table belong in a public list — open rooms, the watch list, quick join, a hub feed? */
export const isListed = (m) => !m.isPrivate;
const hasUser = (list, userId) => Array.isArray(list) ? list.some(p => p?.userId === userId) : !!list && typeof list === 'object' && !!list[userId];
/** Somebody at the table, as a player or a watcher. */
export const isMember = (m, userId) => hasUser(m.players, userId) || hasUser(m.spectators, userId) || hasUser(m.members, userId);
/** May this person sit down to watch by the code? Anybody at a public table; at a private one, members and, if the host allows it, whoever has the code. */
export const mayWatchByCode = (m, userId) => !m.isPrivate || !!m.allowWatch || isMember(m, userId);
/** The host (and only the host) switches the table. Whether anything was accepted. */
export function setPrivacy(m, byUserId, patch) {
    if (m.hostId !== byUserId)
        return false;
    // Remembered on both sides of the change: switching to public during a game does not bring the game back.
    if (isClosed(m))
        m.wasPrivate = true;
    if (typeof patch?.isPrivate === 'boolean' && (privateRooms || !patch.isPrivate))
        m.isPrivate = patch.isPrivate;
    if (typeof patch?.allowWatch === 'boolean')
        m.allowWatch = patch.allowWatch;
    if (!m.isPrivate)
        m.allowWatch = false;
    else
        m.wasPrivate = true;
    return true;
}
/** What a member is told about the table's privacy (the code goes to members only). */
export const privacyView = (m) => ({ id: m.id, isPrivate: !!m.isPrivate, allowWatch: !!m.isPrivate && !!m.allowWatch, code: m.code ?? null });
// ── A table made private from the start ─────────────────────────────────────────────
const PENDING_MS = 10000;
const pending = new Map();
/** The create event arrived (kit middleware): remember that this person's next table of this game is private (or not). */
export function markCreatePrivate(prefix, userId, on, now = Date.now()) {
    const key = `${prefix}:${userId}`;
    if (on && privateRooms)
        pending.set(key, now + PENDING_MS);
    else
        pending.delete(key);
    if (pending.size > 500)
        for (const [k, t] of pending)
            if (t < now)
                pending.delete(k);
}
/** A game's createMatch spreads this into the new table: `{ isPrivate: true }` when its host asked for a private one. */
export function bornPrivate(prefix, hostId, now = Date.now()) {
    const key = `${prefix}:${hostId}`;
    const until = pending.get(key);
    if (until === undefined)
        return {};
    pending.delete(key);
    return until >= now && privateRooms ? { isPrivate: true } : {};
}
// ── Guessing codes ──────────────────────────────────────────────────────────────
export const CODE_TRIES = 5;
export const CODE_WINDOW_MS = 60000;
/**
 * A code is six characters; somebody who tries many has to be slowed down. A *miss* (a code no table has) is counted
 * against whoever asked; after CODE_TRIES misses within the window they are refused until it has passed.
 */
export class CodeGuard {
    constructor(max = CODE_TRIES, windowMs = CODE_WINDOW_MS) {
        this.max = max;
        this.windowMs = windowMs;
        this.misses = new Map();
    }
    recent(key, now) {
        const list = (this.misses.get(key) ?? []).filter(t => now - t < this.windowMs);
        if (list.length)
            this.misses.set(key, list);
        else
            this.misses.delete(key);
        return list;
    }
    /** May this asker try a code now? */
    allowed(key, now = Date.now()) { return this.recent(key, now).length < this.max; }
    /** They tried a code nobody has. */
    miss(key, now = Date.now()) {
        const list = this.recent(key, now);
        list.push(now);
        this.misses.set(key, list);
        if (this.misses.size > 2000)
            for (const k of this.misses.keys())
                this.recent(k, now);
    }
    forget(key) { this.misses.delete(key); }
}
/** A code as people type it. */
export const normalizeCode = (raw) => String(raw ?? '').trim().toUpperCase();
export const E_WRONG_CODE = 'არასწორი კოდი — ასეთი ოთახი ვერ მოიძებნა';
export const E_TOO_MANY = 'ძალიან ბევრი მცდელობა — სცადე ერთ წუთში';
export const E_NO_WATCH = 'ეს ოთახი პირადია — ყურება ჰოსტის ნებართვით შეიძლება';
export const E_HOST_ONLY = 'ამას მხოლოდ ჰოსტი ცვლის';
//# sourceMappingURL=tablePrivacy.js.map