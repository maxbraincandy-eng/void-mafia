/** «ნაღმი»: what the server sends (services/mineService.ts, stateFor). A closed box is { kind: null }. */
export type Special = 'shield' | 'skip' | 'reverse' | 'double' | 'radar' | 'pass';
export type Kind = 'empty' | 'bomb' | Special;
export type MineCat = 'voice' | 'act' | 'truth' | 'nice' | 'silly';
export type Format = 'one' | 'series' | 'last';
export type Source = 'preset' | 'custom' | 'vote';
export interface MineSettings {
  boxes: 9 | 16 | 25 | 36; bombs: number; format: Format; rounds: 3 | 5 | 7; turnSecs: 10 | 15 | 30;
  source: Source; cats: MineCat[]; custom: string[]; specials: Special[];
}
export interface MinePlayerView {
  userId: string; nickname: string; connected: boolean; left: boolean; ready: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  playing: boolean; points: number; shield: boolean; out: boolean;
}
export interface MineBoomView {
  n: number; victim: string; box: number; text: string | null; options: string[]; myBallot: number | null; ballots: number[];
  yes: string[]; no: string[]; myVote: 'yes' | 'no' | null; correct: string[];
}
export interface MineFinal {
  ranking: Array<{ id: string; place: number; points: number; safe: number; hits: number; survived: number; done: number; refused: number }>;
  awards: Array<{ icon: string; label: string; ids: string[]; names: string; n: number }>;
}
export interface MineState {
  id: string; code: string; status: 'lobby' | 'play' | 'results'; phase: 'lobby' | 'intro' | 'turn' | 'pick' | 'boom' | 'advise' | 'judge' | 'round' | 'results';
  hostId: string; maxPlayers: number; settings: MineSettings; left: number; turn: number; round: number; dir: 1 | -1; seats: string[];
  currentId: string | null; owe: number; nextOwe: number; skipNext: boolean; bombsLeft: number; bombsTotal: number;
  board: Array<{ kind: Kind | null; by: string | null }>;
  last: { n: number; by: string; box: number; kind: Kind; auto: boolean; shielded: boolean } | null;
  boom: MineBoomView | null;
  outcome: { n: number; victim: string; result: 'done' | 'failed' | 'refused' | 'gone' } | null;
  me: { playing: boolean; out: boolean; shield: boolean; canRefuse: boolean; canVote: boolean; canGuess: boolean; guess: string | null; radar: { row: number; bombs: number[] } | null };
  final: MineFinal | null;
  players: MinePlayerView[];
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number; amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface MineListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string; boxes: number; bombs: number }
export interface MineWatchItem extends MineListItem { spectatorCount: number }
