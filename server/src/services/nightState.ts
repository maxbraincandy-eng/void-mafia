/**
 * Who has finished tonight, and what each player may see of their own move.
 *
 * Mafia, the don, the doctor and the solo or faction killers (maniac, arsonist,
 * vampire, werewolf, yakuza) may pick again and again until they press skip,
 * which locks the choice (or passes, with nobody picked). Everyone else acts
 * once, with one tap. Kept apart from gameService so the public room
 * view (roomService) can read it without importing the engine.
 */
import type { Room, Player, RoleKey, MyNight } from '../types/index.js';
import { getRole } from './roleService.js';
import { isFullMoon } from './halloween.js';
import { santaState } from './newYear.js';

const RETARGET = new Set<RoleKey>(['mafia', 'don', 'doctor', 'maniac', 'arsonist', 'vampire', 'werewolf', 'yakuza']);
export const canRetarget = (role: RoleKey | null): boolean => !!role && RETARGET.has(role);

const locks = new WeakMap<object, Set<string>>();

/** Skip presses of this night. Tied to the night's own action store, so none carries over. */
export function lockedTonight(room: Room): Set<string> {
  const key: object = room.phase === 'mafia_kill' && room.donModeState
    ? room.donModeState.mafiaKillVotes : room.nightActions;
  let set = locks.get(key);
  if (!set) { set = new Set(); locks.set(key, set); }
  return set;
}

export function isNightDone(room: Room, p: Player): boolean {
  return lockedTonight(room).has(p.id) || (!canRetarget(p.role) && room.nightActions.has(p.id));
}

/** Is there anything this player could do tonight? (The night must not wait for one who cannot.) */
export function hasNightMove(room: Room, p: Player): boolean {
  if (!p.role || !getRole(p.role).wakeAtNight) return false;
  if (p.role === 'werewolf') return isFullMoon(room.day);
  const others = [...room.players.values()].filter(t => t.isAlive && !t.isSpectator && t.id !== p.id);
  if (p.role === 'cult_leader') return others.some(t => t.team !== 'cult');
  if (p.role === 'santa') {
    const st = santaState(room);
    return !st.selfUsed && st.last !== p.id ? true : others.some(t => st.last !== t.id);
  }
  return true;
}

/** Players an escort has chosen tonight (another escort cannot be blocked). */
export function blockedTonight(room: Room): Set<string> {
  const out = new Set<string>();
  for (const a of room.nightActions.values()) {
    if (a.role === 'escort' && room.players.get(a.targetId)?.role !== 'escort') out.add(a.targetId);
  }
  return out;
}

// Sheriff results already given tonight, per night.
const told = new WeakMap<object, Map<string, MyNight['investigation']>>();
export function toldTonight(room: Room): Map<string, MyNight['investigation']> {
  let m = told.get(room.nightActions);
  if (!m) { m = new Map(); told.set(room.nightActions, m); }
  return m;
}

export function myNightView(room: Room, p: Player): MyNight | null {
  const inKill = room.phase === 'mafia_kill';
  if (room.phase !== 'night' && !inKill) return null;
  if (!p.isAlive || p.isSpectator || !p.role) return null;
  if (inKill ? p.team !== 'mafia' : !hasNightMove(room, p)) return null;
  const targetId = (inKill ? room.donModeState?.mafiaKillVotes[p.id] : room.nightActions.get(p.id)?.targetId) ?? null;
  const target = targetId ? room.players.get(targetId) : undefined;
  return {
    targetId,
    targetName: target ? (target.id === p.id ? target.name : (target.anonAlias ?? target.name)) : null,
    changeable: inKill || canRetarget(p.role),
    done: inKill ? lockedTonight(room).has(p.id) : isNightDone(room, p),
    investigation: (!inKill && toldTonight(room).get(p.id)) || null,
  };
}
