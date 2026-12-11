export const classicTies = new WeakMap();
export function classicTie(room) { return classicTies.get(room) ?? null; }
export function classicTiePending(room) { return !!classicTies.get(room) && room.phase === 'voting'; }
export function doubleElimView(room) {
    const dm = room.donModeState;
    if (dm) {
        const v = Object.values(dm.doubleEliminationVotes);
        return { tieCandidates: dm.tieCandidates, yes: v.filter(x => x).length, no: v.filter(x => !x).length };
    }
    const ct = classicTies.get(room);
    if (!ct)
        return null;
    const v = Object.values(ct.votes);
    return { tieCandidates: ct.ids, yes: v.filter(x => x).length, no: v.filter(x => !x).length };
}
//# sourceMappingURL=classicTie.js.map