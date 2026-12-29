/** «ბეჭედი»: what the server sends (services/ringService.ts, stateFor). A question the viewer may not know is null. */
export type Mode = 'open' | 'secret';
export type RingCat = 'fun' | 'mafia' | 'character' | 'habits' | 'future' | 'spicy' | 'nice';
export interface RingSettings { mode: Mode; passes: 15 | 25 | 40; turnSecs: 20 | 30 | 45 | 60; cats: RingCat[] }
export type Vote = 'yes' | 'no';
export interface RingPlayerView {
  userId: string; nickname: string; connected: boolean; left: boolean; ready: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  playing: boolean; points: number;
}
export interface RingPassView {
  n: number; from: string; to: string; auto: boolean; q: string | null; options: string[]; correct: number | null; myGuess: number | null;
  guessed: string[]; right: string[]; yes: string[]; no: string[]; myVote: Vote | null;
}
export interface RingAwards {
  passes: number; received: Array<{ id: string; n: number }>; mostRing: { ids: string[]; n: number } | null;
  titles: Array<{ id: string; title: string; questions: string[] }>; bestGuesser: { ids: string[]; n: number } | null;
}
export interface RingState {
  id: string; code: string; status: 'lobby' | 'play' | 'results'; phase: 'lobby' | 'intro' | 'hold' | 'guess' | 'defend' | 'results';
  hostId: string; maxPlayers: number; settings: RingSettings; left: number; turn: number; done: number; seats: string[];
  holderId: string | null; giverId: string | null; question: string | null; pass: RingPassView | null;
  me: { playing: boolean; canSwap: boolean; targets: string[] };
  history: Array<{ n: number; from: string; to: string; q: string; auto: boolean }>;
  final: RingAwards | null;
  players: RingPlayerView[];
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number; amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface RingListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string; mode: Mode }
export interface RingWatchItem extends RingListItem { spectatorCount: number }
