/**
 * Did this player win? One rule, so stats, XP, ratings and history all agree.
 * A faction wins as a team. A solo ending (a lone killer, the two Halloween
 * monsters together, the voted-out jester) names exactly who in `winnerIds`:
 * being «neutral» too is not enough.
 */
export function isWinner(room, p) {
    if (!room.winner || room.winner === 'draw')
        return false;
    if (room.winnerIds)
        return room.winnerIds.includes(p.id);
    return p.team === room.winner;
}
//# sourceMappingURL=winner.js.map