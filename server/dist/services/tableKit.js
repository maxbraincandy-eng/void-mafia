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
import { visibleWatchers } from '../lib/stealth.js';
export const person = (who = {}) => ({ avatar: who.avatar ?? '', avatarUrl: who.avatarUrl ?? null, frame: who.frame ?? null, staff: !!who.staff });
/** The staff console removing somebody without sitting at the table. Only server code can pass it: a person's id is their account or socket. */
export const STAFF_PANEL = 'staff:panel';
/** A table has room for this many watchers; past it the screen is a crowd, not an audience. */
export const MAX_SPECTATORS = 30;
/** A player can be buzzed by the same person only this often. */
export const NUDGE_COOLDOWN_MS = 8000;
export const isWatcher = (m, userId) => m.spectators.some(s => s.userId === userId);
export const isPlayer = (m, userId) => m.players.some(p => p.userId === userId);
/** A room is only open while somebody is still in it: presence is the honest test, not status. */
export const hasSomeoneIn = (people) => people.some(p => p.connected);
/**
 * Sit down to watch. A watcher is not a player: no seat, no hand, nothing to do, and they are not counted when
 * the table is full or when it is time to start. Somebody who is already playing and asks to watch their own
 * table is simply back at it, and the same watcher twice is one pair of eyes. `isNew` says the audience grew,
 * so the players can be told. Null when they were removed from this table, or the table has a crowd already.
 *
 * Whether this table may be watched *now* (not over, a game that allows it) is the game's to decide first.
 */
export function addWatcher(m, userId, socketId, nickname, who) {
    const player = m.players.find(p => p.userId === userId);
    if (player) {
        player.socketId = socketId;
        player.connected = true;
        return { isNew: false };
    }
    const there = m.spectators.find(s => s.userId === userId);
    if (there) {
        there.socketId = socketId;
        there.connected = true;
        there.nickname = nickname;
        return { isNew: false };
    }
    if (m.spectators.length >= MAX_SPECTATORS)
        return null;
    m.spectators.push({ userId, socketId, nickname, connected: true, ...person(who) });
    return { isNew: true };
}
/** A watcher gets up. Nothing happens to the game. Whether anything was removed. */
export function dropWatcher(m, userId) {
    m.waiting?.delete(userId);
    const before = m.spectators.length;
    m.spectators = m.spectators.filter(s => s.userId !== userId);
    return m.spectators.length !== before;
}
export const isWaiting = (m, userId) => !!m.waiting?.has(userId) && isWatcher(m, userId);
export const waitingCount = (m) => m.spectators.filter(s => m.waiting?.has(s.userId)).length;
/** Is there a place for one more waiting person? The seats taken plus the people waiting must stay within the table's size. */
export const canWait = (m, max) => m.players.length + waitingCount(m) < max;
/**
 * How many seats a watcher could still take: in the lobby the seats not yet sat in, in a running game the seats of the
 * next one not yet spoken for (players + people already waiting). The client's "take a seat" button is shown when > 0.
 */
export const freeSeats = (m, max, inLobby) => Math.max(0, max - m.players.length - (inLobby ? 0 : waitingCount(m)));
/**
 * Coming into a table whose game is going on: watch it like a spectator, and wait for a seat in the next game. Null when removed from this
 * table, the crowd is full, or the seats of the next game are already all spoken for. Somebody already waiting is simply back.
 */
export function waitAtTable(m, max, userId, socketId, nickname, who) {
    const again = isWaiting(m, userId);
    if (!again && !canWait(m, max))
        return null;
    const r = addWatcher(m, userId, socketId, nickname, who);
    if (!r)
        return null;
    (m.waiting ?? (m.waiting = new Set())).add(userId);
    return r;
}
/**
 * The next game is being set up: the people waiting sit down (in the order they came), as far as the table has room. `make` builds the game's own
 * seat from the watcher. Returns who sat down.
 */
export function seatWaiting(m, max, make) {
    const out = [];
    if (!m.waiting?.size)
        return out;
    for (const s of m.spectators.slice()) {
        if (!m.waiting.has(s.userId))
            continue;
        if (!s.connected) {
            dropWatcher(m, s.userId);
            continue;
        }
        if (m.players.length >= max)
            break;
        const p = make(s);
        m.players.push(p);
        out.push(p);
        dropWatcher(m, s.userId);
    }
    return out;
}
/**
 * May `byUserId` remove `targetUserId`? The host may, and so may staff — a moderator or admin who is at the
 * table. A host can be removed too (by staff). If so, the person is written down as removed, and returned for
 * the game to take out of its own lists; null when it is not allowed, or there is nobody by that name here.
 */
export function kickTarget(m, byUserId, targetUserId) {
    if (targetUserId === byUserId)
        return null;
    const by = m.players.find(p => p.userId === byUserId) ?? m.spectators.find(s => s.userId === byUserId);
    if (byUserId !== m.hostId && !by?.staff && byUserId !== STAFF_PANEL)
        return null;
    const target = m.players.find(p => p.userId === targetUserId) ?? m.spectators.find(s => s.userId === targetUserId);
    if (!target)
        return null;
    return target;
}
/** The host hands the table to another player who is there. Whether it was handed over. */
export function handOver(m, byUserId, targetUserId) {
    if (m.hostId !== byUserId || targetUserId === byUserId)
        return false;
    if (!m.players.some(p => p.userId === targetUserId && p.connected))
        return false;
    m.hostId = targetUserId;
    return true;
}
/** Who holds the table when the host has gone: somebody who is still there, else the first. Null for an empty table. */
export function nextHost(players) {
    return (players.find(p => p.connected) ?? players[0])?.userId ?? null;
}
/**
 * "Wake up": one player pokes another. Players only — a watcher is not heard, and does not poke either.
 * Returns who it is from, `'cooldown'` if they did it a moment ago, or null if it is not allowed.
 */
export function nudgeTarget(m, byUserId, targetUserId, now = Date.now()) {
    const by = m.players.find(p => p.userId === byUserId);
    const to = m.players.find(p => p.userId === targetUserId);
    if (!by || !to || by === to || to.bot)
        return null;
    const key = `${byUserId}>${targetUserId}`;
    if (now - (m.nudgedAt.get(key) ?? 0) < NUDGE_COOLDOWN_MS)
        return 'cooldown';
    m.nudgedAt.set(key, now);
    if (m.nudgedAt.size > 400)
        for (const [k, t] of m.nudgedAt)
            if (now - t > 60 * 60000)
                m.nudgedAt.delete(k);
    return { from: by.nickname, to };
}
// ── What is sent to the screens ─────────────────────────────────────────────────
/** How somebody looks, for a public list. */
export const lookOf = (p) => ({ avatar: p.avatar, avatarUrl: p.avatarUrl, frame: p.frame });
/** Who is watching — shown to everyone, so the players can see their audience. */
export const publicWatchers = (m) => visibleWatchers(m.spectators.filter(s => s.connected)).map(s => ({ userId: s.userId, nickname: s.nickname, ...lookOf(s) }));
/**
 * How many are watching, as the others may be told: the owner who watches in stealth is not counted (nor listed
 * above), though they have the table's screen and sound like any watcher.
 */
export const watcherCount = (m) => visibleWatchers(m.spectators.filter(s => s.connected)).length;
/** What this viewer is, at this table: watching, and may they remove people. */
export function viewerFlags(m, viewerUserId) {
    const viewer = m.players.find(p => p.userId === viewerUserId) ?? m.spectators.find(s => s.userId === viewerUserId);
    return { amSpectator: !m.players.some(p => p.userId === viewerUserId) && isWatcher(m, viewerUserId), canModerate: viewerUserId === m.hostId || !!viewer?.staff, amWaiting: isWaiting(m, viewerUserId) };
}
// ── Voice ───────────────────────────────────────────────────────────────────────
/**
 * Who may be HEARD in a table's voice room: the players. A watcher listens, and so does anybody else who turns
 * up in the room — a stranger who knows the id gets a token like anybody, but not a microphone. Decided here,
 * from who is actually at the table, and never from anything the asker says (the token route takes the
 * identity from the query string, so a watcher's own phone cannot be what keeps them quiet).
 *
 * Returns the rule for rooms named `<prefix>_<id>`; it answers null for any other room, so the token route can
 * leave every other game alone.
 */
export function voiceRights(prefix, find) {
    return (room, identity) => {
        const head = `${prefix}_`;
        if (!room.startsWith(head))
            return null;
        const m = find(room.slice(head.length));
        return { canPublish: !!m && m.players.some(p => p.userId === identity) };
    };
}
//# sourceMappingURL=tableKit.js.map