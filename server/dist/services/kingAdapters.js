/** Both rounds of catching last about a minute, so the usual minute would refuse honest games. */
const SHORT_GAME_MS = 30000;
export const KING_ADAPTERS = {
    ice: {
        game: 'ice',
        playing: m => m.status === 'round',
        idle: m => m.status === 'lobby',
        over: m => m.status === 'results',
        completed: m => !!m.results,
        // Two against two is a team game; otherwise the trophy table gives the places.
        seats: m => (m.results ?? []).map(r => ({
            userId: r.userId, won: r.won, score: -r.rank, bot: r.bot,
            present: !r.left && !!m.players.find(p => p.userId === r.userId)?.connected,
        })),
    },
    toko: {
        game: 'toko',
        minMs: SHORT_GAME_MS,
        playing: m => m.status === 'round',
        idle: m => m.status === 'lobby',
        over: m => m.status === 'results',
        completed: m => !!m.results,
        // Only somebody who really fished (MIN_PLAYED_THROWS) is in the ranking.
        seats: m => (m.results ?? []).map(r => ({ userId: r.userId, won: r.won, score: -r.rank, present: r.played && !r.left })),
    },
    yavela: {
        game: 'yavela',
        minMs: SHORT_GAME_MS,
        playing: m => m.status === 'round',
        idle: m => m.status === 'lobby',
        over: m => m.status === 'results',
        completed: m => !!m.results,
        seats: m => (m.results ?? []).map(r => ({ userId: r.userId, won: r.won, score: -r.rank, present: r.counted && r.points > 0 })),
    },
    www: {
        game: 'www',
        team: true,
        playing: m => m.status !== 'waiting' && m.status !== 'finished',
        completed: m => m.status === 'finished' && !m.dissolved,
        // The host asks and judges and is on neither team, so is not in the ranking.
        seats: m => {
            const top = Math.max(0, ...Object.values(m.scores));
            return m.teams.flatMap(t => t.playerIds.map(id => ({
                userId: id, won: top > 0 && (m.scores[t.id] ?? 0) === top, present: !!m.players[id]?.connected,
            })));
        },
    },
    sxvamafia: {
        game: 'sxvamafia',
        team: true,
        playing: m => m.phase !== 'lobby' && m.phase !== 'finished',
        idle: m => m.phase === 'lobby',
        over: m => m.phase === 'finished',
        completed: m => !m.dissolved && m.winner !== null,
        seats: m => m.seats.map(s => {
            const side = s.cult ? 'cult' : s.role === 'mafia' || s.role === 'don' ? 'mafia' : s.role === 'maniac' ? 'maniac' : 'town';
            return { userId: s.userId, won: side === m.winner, present: s.connected, bot: s.userId.startsWith('bot_') };
        }),
    },
};
//# sourceMappingURL=kingAdapters.js.map