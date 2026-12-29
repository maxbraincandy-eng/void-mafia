/**
 * პირადი ოთახი — private rooms, the client half (the rules are the server's: services/tablePrivacy.ts).
 *
 * Making a room private is one switch on the screen where a room is made (`PrivateToggle`). It is carried by the
 * next `<game>:create` that goes out (`withPrivacy`, called by emitWithAck) so no game's store has to know about it.
 * Switching a room that exists is the host's `<game>:set_privacy` (`PrivacyChip` in the table dock).
 */
import { create } from 'zustand';

/** The games whose server answers private rooms (every table game on the shared kit, and the few with a table of their own). */
export const PRIVATE_PREFIXES: ReadonlySet<string> = new Set([
  'ag', 'alias', 'auc', 'blackout', 'bnk', 'bx', 'cn', 'court', 'deathrun', 'decode', 'draw', 'gal', 'gsp', 'guess', 'ice', 'identity', 'lies', 'lk', 'mfn', 'mine', 'one', 'ring',
  'sensei', 'spy', 'tel', 'toko', 'trust', 'uno', 'wp', 'ws', 'www', 'xm', 'yavela',
]);

/**
 * Private rooms are OFF in every game for now (owner's decision): no control that makes a room private, and none of
 * the notes about them. To bring them back turn this on, and the server's flag (services/tablePrivacy.ts).
 */
export const PRIVATE_ROOMS_ENABLED: boolean = false;

interface Draft { on: boolean; set: (on: boolean) => void }
/** "The next room I make is private." */
export const usePrivateDraft = create<Draft>(set => ({ on: false, set: on => set({ on }) }));

/** What a create event carries: `isPrivate: true` when the person switched it on. Used once, then it is off again. */
export function withPrivacy<T>(event: string, data: T): T {
  const m = /^([a-z]+):create$/.exec(event);
  if (!m || !PRIVATE_ROOMS_ENABLED || !PRIVATE_PREFIXES.has(m[1]!)) return data;
  const { on, set } = usePrivateDraft.getState();
  if (!on) return data;
  set(false);
  return { ...(data && typeof data === 'object' ? data : {}), isPrivate: true } as T;
}

// Private (closed) rooms pay nothing (server: countsForRewards). The same words wherever the client says so.
/** At the top of the game categories in the hub. */
export const PRIVATE_HUB_NOTE = 'დახურულ ოთახებში XP და ქულები არ იწერება.';
/** Under the control that makes a room private, and on a private room's result. */
export const PRIVATE_RESULT = 'დახურულ ოთახებში XP და ქულები არ აისახება.';

/** The code box's words, the same in every game. */
export const JOIN_BY_CODE = 'შესვლა კოდით';
