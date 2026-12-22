import { ok, err } from '../types/index.js';
import { hasWatchPass } from './stealth.js';
import { CodeGuard, E_HOST_ONLY, E_NO_WATCH, E_TOO_MANY, E_WRONG_CODE, isMember, markCreatePrivate, mayWatchByCode, normalizeCode, privacyView, setPrivacy, } from '../services/tablePrivacy.js';
const games = new Map();
/** Every game that has private rooms (for the owner's list, ownerRooms.ts). */
export const privacyGames = () => games;
const installed = new WeakSet();
/** One guard for every game: guessing codes of one game does not buy more tries at another. */
export const codeGuard = new CodeGuard();
const who = (s) => s.data?.profileId ?? s.id;
/**
 * Private rooms for one game on this socket (call it once per game, per connection):
 *  - `<prefix>:privacy_get` {matchId}                      → members: { isPrivate, allowWatch, code }
 *  - `<prefix>:set_privacy` {matchId, isPrivate?, allowWatch?} → the host switches the table, either way, any time
 *  - `<prefix>:create` {isPrivate: true}                    → the table is born private (see bornPrivate in the game's createMatch)
 *  - `<prefix>:join` / `:spectate` {code}                   → wrong codes are counted (5 a minute per connection); a private table
 *                                                             is watched only with the host's leave.
 * The room lists leave private tables out in each game's own list function (isListed).
 */
export function registerPrivacy(io, socket, g) {
    games.set(g.prefix, g);
    if (!installed.has(socket)) {
        installed.add(socket);
        socket.use((packet, next) => {
            const event = String(packet[0] ?? '');
            const i = event.indexOf(':');
            const game = i > 0 ? games.get(event.slice(0, i)) : undefined;
            const name = i > 0 ? event.slice(i + 1) : '';
            if (!game || (name !== 'create' && name !== 'join' && name !== 'spectate'))
                return next();
            const data = packet[1] && typeof packet[1] === 'object' ? packet[1] : {};
            if (name === 'create') {
                markCreatePrivate(game.prefix, who(socket), data.isPrivate === true);
                return next();
            }
            const ack = packet[packet.length - 1];
            const refuse = (e) => { if (typeof ack === 'function')
                ack(err(e)); };
            const code = normalizeCode(data.code);
            if (!code)
                return next();
            const m = game.getMatchByCode(code);
            if (!m) {
                if (!codeGuard.allowed(socket.id))
                    return refuse(E_TOO_MANY);
                codeGuard.miss(socket.id);
                return refuse(E_WRONG_CODE);
            }
            if (name === 'spectate' && !mayWatchByCode(m, who(socket)) && !hasWatchPass(who(socket), `${game.prefix}:${m.id}`))
                return refuse(E_NO_WATCH);
            return next();
        });
    }
    const on = (name, handler) => socket.on(`${g.prefix}:${name}`, (data, cb) => {
        const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
        const reply = typeof ack === 'function' ? ack : () => { };
        try {
            handler(payload, reply);
        }
        catch (e) {
            reply(err(e?.message ?? 'error'));
        }
    });
    on('privacy_get', (data, cb) => {
        const m = g.getMatch(String(data?.matchId));
        if (!m || !isMember(m, who(socket)))
            return cb(err(E_WRONG_CODE));
        cb(ok({ ...privacyView(m), isHost: m.hostId === who(socket) }));
    });
    on('set_privacy', (data, cb) => {
        const m = g.getMatch(String(data?.matchId));
        if (!m)
            return cb(err(E_WRONG_CODE));
        if (!setPrivacy(m, who(socket), data))
            return cb(err(E_HOST_ONLY));
        g.onPrivacy?.(m);
        io.to(g.room(m.id)).emit(`${g.prefix}:privacy`, privacyView(m));
        g.settle(io, m.id);
        cb(ok(privacyView(m)));
    });
}
//# sourceMappingURL=tablePrivacySockets.js.map