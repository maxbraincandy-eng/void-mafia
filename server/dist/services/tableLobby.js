/** How long a finished game stays on the screen before everybody is brought back to the lobby. */
export const RETURN_MS = 30000;
const failed = (r) => r === null || r === undefined || r === false || (typeof r === 'object' && r.ok === false);
const isIn = (ps, id) => Array.isArray(ps) ? ps.some(p => p?.userId === id) : !!ps?.[id];
function toLobby(o, m) {
    return failed(o.rematch(m.id, m.hostId)) ? null : o.get(m.id);
}
/** ⛔ The host ends the game that is going on. The table (null when it closed) is back in its lobby. */
export function terminateToLobby(o, id, byUserId) {
    const m = o.get(id);
    if (!m || m.hostId !== byUserId || m.status === o.lobby || m.status === o.over)
        return null;
    m.status = o.over;
    return { match: toLobby(o, m) };
}
/** After a game: somebody at the table brings everybody back to the lobby. */
export function returnToLobby(o, id, byUserId) {
    const m = o.get(id);
    if (!m || m.status !== o.over || !isIn(m.players, byUserId))
        return null;
    return { match: toLobby(o, m) };
}
/** Tables that have been over for `RETURN_MS` go back to the lobby. `since` is the sweeper's own memory. */
export function sweepFinished(o, since, now = Date.now(), after = o.returnMs ?? RETURN_MS) {
    const out = [];
    const live = new Set();
    for (const m of o.all()) {
        if (m.status !== o.over)
            continue;
        live.add(m.id);
        const t = since.get(m.id);
        if (t === undefined) {
            since.set(m.id, now);
            continue;
        }
        if (now - t >= after) {
            since.delete(m.id);
            out.push({ id: m.id, match: toLobby(o, m) });
        }
    }
    for (const id of since.keys())
        if (!live.has(id))
            since.delete(id);
    return out;
}
//# sourceMappingURL=tableLobby.js.map