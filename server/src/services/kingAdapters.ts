/**
 * How the games that only ever pay through the King ranking say that a game is over: the server's own result of
 * ყინულის ბიძგი, თოკო, ყაველა, „რა? სად? როდის?“ and მაფია ჰოსტით. Watched from each game's broadcastState with
 * gameProgressService.trackCompletion(…, { flat: false }).
 *
 * Left out, because no server result can be trusted or nothing marks an end: სენსეი ორში and Deathrun (the phones
 * run the level and report what happened), poker (cash tables: chips move hand by hand, a pair could pass them to
 * each other forever), and every one-player game.
 */
import type { Adapter } from './gameProgressService.js';
import type { IceMatch } from './iceService.js';
import type { TkMatch } from './tokoService.js';
import type { YMatch } from './yavelaService.js';
import type { WWWMatch } from './wwwService.js';
import type { XmMatch } from './sxvaMafiaService.js';

/** Both rounds of catching last about a minute, so the usual minute would refuse honest games. */
const SHORT_GAME_MS = 30_000;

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
  } satisfies Adapter<IceMatch>,
  toko: {
    game: 'toko',
    minMs: SHORT_GAME_MS,
    playing: m => m.status === 'round',
    idle: m => m.status === 'lobby',
    over: m => m.status === 'results',
    completed: m => !!m.results,
    // Only somebody who really fished (MIN_PLAYED_THROWS) is in the ranking.
    seats: m => (m.results ?? []).map(r => ({ userId: r.userId, won: r.won, score: -r.rank, present: r.played && !r.left })),
  } satisfies Adapter<TkMatch>,
  yavela: {
    game: 'yavela',
    minMs: SHORT_GAME_MS,
    playing: m => m.status === 'round',
    idle: m => m.status === 'lobby',
    over: m => m.status === 'results',
    completed: m => !!m.results,
    seats: m => (m.results ?? []).map(r => ({ userId: r.userId, won: r.won, score: -r.rank, present: r.counted && r.points > 0 })),
  } satisfies Adapter<YMatch>,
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
  } satisfies Adapter<WWWMatch>,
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
  } satisfies Adapter<XmMatch>,
};
