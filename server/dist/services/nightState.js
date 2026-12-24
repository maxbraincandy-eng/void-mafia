import { getRole } from './roleService.js';
import { isFullMoon } from './halloween.js';
import { santaState } from './newYear.js';
const RETARGET = new Set(['mafia', 'don', 'doctor', 'maniac', 'arsonist', 'vampire', 'werewolf', 'yakuza']);
export const canRetarget = (role) => !!role && RETARGET.has(role);
const locks = new WeakMap();
/** Skip presses of this night. Tied to the night's own action store, so none carries over. */
export function lockedTonight(room) {
    const key = room.phase === 'mafia_kill' && room.donModeState
        ? room.donModeState.mafiaKillVotes : room.nightActions;
    let set = locks.get(key);
    if (!set) {
        set = new Set();
        locks.set(key, set);
    }
    return set;
}
export function isNightDone(room, p) {
    return lockedTonight(room).has(p.id) || (!canRetarget(p.role) && room.nightActions.has(p.id));
}
/** Is there anything this player could do tonight? (The night must not wait for one who cannot.) */
export function hasNightMove(room, p) {
    if (!p.role || !getRole(p.role).wakeAtNight)
        return false;
    if (p.role === 'werewolf')
        return isFullMoon(room.day);
    const others = [...room.players.values()].filter(t => t.isAlive && !t.isSpectator && t.id !== p.id);
    if (p.role === 'cult_leader')
        return others.some(t => t.team !== 'cult');
    if (p.role === 'santa') {
        const st = santaState(room);
        return !st.selfUsed && st.last !== p.id ? true : others.some(t => st.last !== t.id);
    }
    return true;
}
/** Players an escort has chosen tonight (another escort cannot be blocked). */
export function blockedTonight(room) {
    const out = new Set();
    for (const a of room.nightActions.values()) {
        if (a.role === 'escort' && room.players.get(a.targetId)?.role !== 'escort')
            out.add(a.targetId);
    }
    return out;
}
// Sheriff results already given tonight, per night.
const told = new WeakMap();
export function toldTonight(room) {
    let m = told.get(room.nightActions);
    if (!m) {
        m = new Map();
        told.set(room.nightActions, m);
    }
    return m;
}
export function myNightView(room, p) {
    const inKill = room.phase === 'mafia_kill';
    if (room.phase !== 'night' && !inKill)
        return null;
    if (!p.isAlive || p.isSpectator || !p.role)
        return null;
    if (inKill ? p.team !== 'mafia' : !hasNightMove(room, p))
        return null;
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
//# sourceMappingURL=nightState.js.map