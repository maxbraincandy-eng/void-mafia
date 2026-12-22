/** გალერეა: what the server sends. Mirrors services/galService.ts. */

export type GalStatus = 'lobby' | 'play' | 'results';
export type GalPhase = 'count' | 'draw' | 'vote' | 'reveal';
export type Twist = 'normal' | 'oneline' | 'blind' | 'mono' | 'fast';

export interface Stroke { c: number; w: number; p: number[] }

export interface GalPlayerPub {
  userId: string; nickname: string; score: number; connected: boolean; left: boolean; roundsWon: number;
  avatar: string; avatarUrl: string | null; frame: string | null; done: boolean;
}
export interface GalSpectatorPub { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }
export interface GalEntry { userId: string; nickname: string; votes: number; points: number; won: boolean }
export interface GalRound { round: number; prompt: string; twist: Twist; entries: GalEntry[] }

export interface GalState {
  id: string; code: string; status: GalStatus; hostId: string; maxPlayers: number;
  rounds: number; drawSecs: number; twists: boolean;
  round: number; prompt: string; twist: Twist; phase: GalPhase;
  left: number; total: number;
  players: GalPlayerPub[];
  spectators: GalSpectatorPub[];
  last: GalRound | null;
  winnerIds: string[];
  myVotes: string[];
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number;
  engine: number;
  amSpectator: boolean;
  canModerate: boolean;
  myUserId: string;
  gallery: Array<{ round: number; prompt: string; twist: Twist; userId: string; nickname: string; votes: number }>;
}

export interface GalDrawings {
  id: string; round: number; phase: GalPhase | 'results';
  items: Array<{ key: string; strokes: Stroke[]; mine?: boolean; userId?: string; nickname?: string; votes?: number; won?: boolean; points?: number }>;
}

export interface GalListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: GalStatus; rounds: number }
export interface GalWatchItem extends GalListItem { spectatorCount: number }

export interface GalBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; points: number; roundsWon: number; votes: number; best: number }
export interface GalFame { at: number; prompt: string; twist: string; userId: string; name: string; votes: number; strokes: Stroke[] }
export interface GalBoard { rows: GalBoardRow[]; me: GalBoardRow | null; seasonKey: string; fame: GalFame[] }
