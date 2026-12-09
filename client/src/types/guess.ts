/** გამოიცანი მოთამაშე: what the server sends. Mirrors services/guessService.ts. The name is here only for the describer and watchers. */

export type GuessStatus = 'lobby' | 'play' | 'results';
export type GuessPhase = 'ready' | 'turn' | 'steal' | 'results';
export type TeamId = 'red' | 'blue';
export type GuessMode = 'words2' | 'words1' | 'emoji' | 'voice';
export interface GuessSettings { mode: GuessMode; target: 15 | 20 | 30; turn: 45 | 60 | 90; source: 'all' | 'famous' | 'room'; steal: boolean; skipPenalty: boolean }
export type NameResult = 'guessed' | 'stolen' | 'skipped' | 'foul' | 'timeout';

export interface GuessState {
  id: string; code: string; status: GuessStatus; hostId: string; maxPlayers: number;
  settings: GuessSettings;
  phase: GuessPhase; left: number; turnTotal: number;
  turnTeam: TeamId; turnNo: number; describer: string | null; describerName: string | null;
  score: Record<TeamId, number>;
  teams: Record<TeamId, Array<{ id: string; name: string; connected: boolean; left: boolean }>>;
  chosen: Record<string, TeamId | null>;
  name: string | null;
  clues: string[]; maxClues: number;
  feed: Array<{ byName: string; text: string; right: boolean; steal: boolean }>;
  event: { id: number; kind: 'right' | 'skip' | 'stolen' | 'steal-miss' | 'foul' | 'timeout' | 'turn'; text: string } | null;
  names: string[];
  me: { team: TeamId | null; describing: boolean; canGuess: boolean; canClue: boolean; canFoul: boolean; stole: boolean };
  done: Array<{ name: string; team: TeamId; result: NameResult; points: number }>;
  final: null | {
    winner: TeamId | null;
    awards: { describer: { name: string; n: number } | null; guesser: { name: string; n: number } | null; thief: { name: string; n: number } | null };
    log: Array<{ name: string; team: TeamId; result: NameResult; points: number; clues: string[]; describerName: string; byName: string | null; secs: number }>;
  };
  players: Array<{ userId: string; nickname: string; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null }>;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface GuessListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: GuessStatus }
export interface GuessWatchItem extends GuessListItem { spectatorCount: number }
export interface GuessBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; described: number; guessed: number; steals: number }
export interface GuessNameRow { name: string; shown: number; guessed: number; rate: number; avgSecs: number | null }
export interface GuessBoard { rows: GuessBoardRow[]; me: GuessBoardRow | null; seasonKey: string; known: GuessNameRow[]; unknown: GuessNameRow[] }
