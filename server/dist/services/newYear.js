/**
 * New Year in classic Mafia: from 11 December to 14 January inclusive, Tbilisi time.
 *
 * One switch for the server side of it — whether Santa Claus can be dealt, and whether the frame is given. The client has its
 * own copy of the dates for the decoration (client/src/lib/newYear.ts); keep the two in step.
 *
 * Santa's own bookkeeping lives here, beside the room and not on it: who got a gift last night (a gift two nights in a row to the
 * same player is not allowed), whether Santa has given himself one, and who may vote twice today.
 */
const TBILISI_OFFSET_MS = 4 * 3600000;
export function isMafiaNewYear(now = Date.now()) {
    const d = new Date(now + TBILISI_OFFSET_MS);
    const month = d.getUTCMonth() + 1;
    const day = d.getUTCDate();
    return (month === 12 && day >= 11) || (month === 1 && day <= 14);
}
/** The frame everyone who finishes a classic Mafia game this New Year keeps. */
export const NEWYEAR_FRAME_ID = 'frame_newyear_2027';
const states = new WeakMap();
export function santaState(room) {
    let s = states.get(room);
    if (!s) {
        s = { last: null, selfUsed: false, gifted: [], double: new Set() };
        states.set(room, s);
    }
    return s;
}
/** A new game in the same room starts without any of it. */
export function resetSanta(room) { states.delete(room); }
/** Does this player's vote count twice today because of a gift? */
export function hasDoubleVote(room, playerId) {
    return states.get(room)?.double.has(playerId) ?? false;
}
//# sourceMappingURL=newYear.js.map