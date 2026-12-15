import { person } from './tableKit.js';
export const TABLE_BOT_PREFIX = 'bot:';
export const isTableBot = (userId) => typeof userId === 'string' && userId.startsWith(TABLE_BOT_PREFIX);
export const TABLE_BOT_NAMES = ['ნინო', 'გიო', 'მარი', 'დათო', 'ლიკა', 'ზაზა', 'თამუნა', 'ლუკა', 'ანა', 'ბექა', 'სოფო', 'თორნიკე'];
export const TABLE_BOT_AVATARS = ['🤖', '👾', '🦾', '🧠', '🎲', '🦊', '🐼', '🐯', '🦉', '🐸', '🐙', '🦄'];
/** A bot's pause before it acts (ms). */
export const BOT_MIN_MS = 700;
export const BOT_MAX_MS = 1800;
export const botDelay = (rnd = Math.random) => BOT_MIN_MS + Math.floor(rnd() * (BOT_MAX_MS - BOT_MIN_MS));
export const botsIn = (m) => m.players.filter(p => p.bot);
/** The people at the table: not bots, and (for games that keep a leaver's seat) not gone. */
export const peopleIn = (m) => m.players.filter(p => !p.bot && !p.left);
export const botLine = (n) => `🤖 ${n} ბოტი ოთახშია`;
/** For a recorder: the people only. */
export const withoutBots = (xs) => xs.filter(x => !isTableBot(x.userId));
let counter = 0;
/**
 * Seat a bot in the lobby. Only the host, only before the game, only while there is room. `make` turns the plain seat into
 * the game's own kind of seat. Returns the seat, or the reason (Georgian) it could not be done.
 */
export function addBotSeat(m, lobbyStatus, game, byUserId, make, rnd = Math.random) {
    if (m.hostId !== byUserId)
        return 'ბოტს მხოლოდ ჰოსტი ამატებს.';
    if (m.status !== lobbyStatus)
        return 'თამაში უკვე დაიწყო.';
    if (m.players.length >= m.maxPlayers)
        return 'ოთახი სავსეა.';
    const used = new Set(m.players.map(p => p.nickname));
    const free = TABLE_BOT_NAMES.filter(n => !used.has(`🤖 ${n}`));
    const pool = free.length ? free : TABLE_BOT_NAMES;
    const name = pool[Math.floor(rnd() * pool.length)];
    const n = ++counter;
    const seat = make({
        userId: `${TABLE_BOT_PREFIX}${game}:${n}`, socketId: '', nickname: `🤖 ${free.length ? name : `${name} ${n}`}`,
        connected: true, ...person({ avatar: TABLE_BOT_AVATARS[Math.floor(rnd() * TABLE_BOT_AVATARS.length)] }), bot: true,
    });
    m.players.push(seat);
    return seat;
}
/** The host sends a bot away (in the lobby). Whether it was removed. */
export function removeBotSeat(m, lobbyStatus, byUserId, botId) {
    if (m.hostId !== byUserId || m.status !== lobbyStatus)
        return false;
    if (!m.players.some(p => p.userId === botId && p.bot))
        return false;
    m.players = m.players.filter(p => p.userId !== botId);
    return true;
}
/**
 * When is a bot's action due? The first time it is asked it sets a pause, and says no; once the pause is over, yes
 * (and the pause is forgotten, so the next action pauses again). `timers` lives on the match.
 */
export function botDue(timers, key, now, rnd = Math.random) {
    const at = timers.get(key);
    if (at === undefined) {
        timers.set(key, now + botDelay(rnd));
        return false;
    }
    if (now < at)
        return false;
    timers.delete(key);
    return true;
}
//# sourceMappingURL=tableBots.js.map