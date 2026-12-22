import type { Server, Socket } from 'socket.io';
import { ok, err } from '../types/index.js';
import { hasWatchPass } from './stealth.js';
import {
  CodeGuard, E_HOST_ONLY, E_NO_WATCH, E_TOO_MANY, E_WRONG_CODE, isMember, markCreatePrivate, mayWatchByCode,
  normalizeCode, privacyView, setPrivacy, type PrivacyTable,
} from '../services/tablePrivacy.js';

type AnySocket = Socket<any, any, any, any>;
type AnyServer = Server<any, any, any, any>;

/** What a game says about itself so that private rooms are answered once, here. */
export interface PrivacyGame {
  /** The game's event prefix: `lies` makes `lies:set_privacy`. */
  prefix: string;
  getMatch(id: string): PrivacyTable | null;
  getMatchByCode(code: string): PrivacyTable | null;
  room(id: string): string;
  /** After the table's privacy changed: everybody's screen and the open lists. */
  settle(io: AnyServer, id: string): void;
  /** After the host switched the table: a game that keeps the flag elsewhere too (mfn's settings) brings it in step. */
  onPrivacy?(m: any): void;
}

const games = new Map<string, PrivacyGame>();
/** Every game that has private rooms (for the owner's list, ownerRooms.ts). */
export const privacyGames = (): ReadonlyMap<string, PrivacyGame> => games;
const installed = new WeakSet<AnySocket>();
/** One guard for every game: guessing codes of one game does not buy more tries at another. */
export const codeGuard = new CodeGuard();

const who = (s: AnySocket): string => s.data?.profileId ?? s.id;

/**
 * Private rooms for one game on this socket (call it once per game, per connection):
 *  - `<prefix>:privacy_get` {matchId}                      → members: { isPrivate, allowWatch, code }
 *  - `<prefix>:set_privacy` {matchId, isPrivate?, allowWatch?} → the host switches the table, either way, any time
 *  - `<prefix>:create` {isPrivate: true}                    → the table is born private (see bornPrivate in the game's createMatch)
 *  - `<prefix>:join` / `:spectate` {code}                   → wrong codes are counted (5 a minute per connection); a private table
 *                                                             is watched only with the host's leave.
 * The room lists leave private tables out in each game's own list function (isListed).
 */
export function registerPrivacy(io: AnyServer, socket: AnySocket, g: PrivacyGame): void {
  games.set(g.prefix, g);
  if (!installed.has(socket)) {
    installed.add(socket);
    socket.use((packet, next) => {
      const event = String(packet[0] ?? '');
      const i = event.indexOf(':');
      const game = i > 0 ? games.get(event.slice(0, i)) : undefined;
      const name = i > 0 ? event.slice(i + 1) : '';
      if (!game || (name !== 'create' && name !== 'join' && name !== 'spectate')) return next();
      const data = packet[1] && typeof packet[1] === 'object' ? packet[1] as Record<string, unknown> : {};
      if (name === 'create') { markCreatePrivate(game.prefix, who(socket), data.isPrivate === true); return next(); }
      const ack = packet[packet.length - 1];
      const refuse = (e: string) => { if (typeof ack === 'function') (ack as (r: unknown) => void)(err(e)); };
      const code = normalizeCode(data.code);
      if (!code) return next();
      const m = game.getMatchByCode(code);
      if (!m) {
        if (!codeGuard.allowed(socket.id)) return refuse(E_TOO_MANY);
        codeGuard.miss(socket.id);
        return refuse(E_WRONG_CODE);
      }
      if (name === 'spectate' && !mayWatchByCode(m, who(socket)) && !hasWatchPass(who(socket), `${game.prefix}:${m.id}`)) return refuse(E_NO_WATCH);
      return next();
    });
  }

  const on = (name: string, handler: (data: any, cb: (r: unknown) => void) => void) =>
    socket.on(`${g.prefix}:${name}` as any, (data: any, cb: unknown) => {
      const [payload, ack] = typeof data === 'function' ? [{}, data] : [data ?? {}, cb];
      const reply = typeof ack === 'function' ? (ack as (r: unknown) => void) : () => {};
      try { handler(payload, reply); } catch (e: any) { reply(err(e?.message ?? 'error')); }
    });

  on('privacy_get', (data: { matchId?: string }, cb) => {
    const m = g.getMatch(String(data?.matchId));
    if (!m || !isMember(m, who(socket))) return cb(err(E_WRONG_CODE));
    cb(ok({ ...privacyView(m), isHost: m.hostId === who(socket) }));
  });

  on('set_privacy', (data: { matchId?: string; isPrivate?: unknown; allowWatch?: unknown }, cb) => {
    const m = g.getMatch(String(data?.matchId));
    if (!m) return cb(err(E_WRONG_CODE));
    if (!setPrivacy(m, who(socket), data)) return cb(err(E_HOST_ONLY));
    g.onPrivacy?.(m);
    io.to(g.room(m.id)).emit(`${g.prefix}:privacy` as any, privacyView(m));
    g.settle(io, m.id);
    cb(ok(privacyView(m)));
  });
}
