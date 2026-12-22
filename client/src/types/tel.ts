/** გატეხილი ტელეფონი: what the server sends. Mirrors services/telService.ts. */

export type TelStatus = 'lobby' | 'play' | 'results';
export type TelPhase = 'count' | 'act' | 'reveal';
export type Kind = 'text' | 'draw';
export interface Stroke { c: number; w: number; p: number[] }

export interface TelPlayerPub { userId: string; nickname: string; score: number; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; done: boolean }
export interface TelSpectatorPub { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }

export interface TelState {
  id: string; code: string; status: TelStatus; hostId: string; maxPlayers: number;
  steps: number; drawSecs: number; totalSteps: number; step: number; phase: TelPhase; kind: Kind;
  left: number; total: number;
  players: TelPlayerPub[];
  spectators: TelSpectatorPub[];
  task: { kind: Kind; text: string; strokes: Stroke[] } | null;
  ri: number; ei: number; chainCount: number;
  laughs: number[]; myLaughs: number[];
  winnerIds: string[];
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface TelEntry { userId: string; nickname: string; kind: Kind; text: string; strokes: Stroke[]; laughs: number }
export interface TelChain { owner: string; ownerName: string; entries: TelEntry[] }
export interface TelChains { id: string; final: boolean; chains: TelChain[] }

export interface TelListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: TelStatus; steps: number }
export interface TelWatchItem extends TelListItem { spectatorCount: number }

export interface TelBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; laughs: number; best: number }
export interface TelFame { at: number; ownerName: string; laughs: number; entries: Array<{ nickname: string; kind: Kind; text: string; strokes: Stroke[] }> }
export interface TelBoard { rows: TelBoardRow[]; me: TelBoardRow | null; seasonKey: string; fame: TelFame[] }
