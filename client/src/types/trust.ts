/** ნდობა თუ ღალატი: what the server sends. Mirrors services/trustService.ts. A choice is never in here before it is opened. */

export type TrustStatus = 'lobby' | 'play' | 'results';
export type TrustPhase = 'intro' | 'talk' | 'choose' | 'reveal' | 'results';
export type Choice = 'split' | 'steal';
export interface TrustSettings { rounds: 5 | 7 | 10; talk: 20 | 30 | 45; reputation: boolean }

export interface TrustRow { id: string; name: string; points: number; trust: number | null; betrayals: number; betrayed: number; splits: number; steals: number; left: boolean }

export interface TrustState {
  id: string; code: string; status: TrustStatus; hostId: string; maxPlayers: number;
  settings: TrustSettings;
  phase: TrustPhase; left: number;
  round: number; rounds: number; pot: number;
  pairs: Array<{ a: string; aName: string; b: string; bName: string; aDone: boolean; bDone: boolean }>;
  rest: string | null; restName: string | null;
  last: null | { round: number; pot: number; pairs: Array<{ a: string; aName: string; b: string; bName: string; ca: Choice; cb: Choice; pa: number; pb: number }> };
  table: TrustRow[];
  me: { playing: boolean; partner: string | null; partnerName: string | null; choice: Choice | null; partnerDone: boolean; resting: boolean };
  final: null | { places: Array<TrustRow & { place: number }>; winners: string[] };
  players: Array<{ userId: string; nickname: string; bot?: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null }>;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number;
  amWaiting?: boolean; amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface TrustListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: TrustStatus }
export interface TrustWatchItem extends TrustListItem { spectatorCount: number }

export interface TrustBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; points: number; splits: number; steals: number; trust: number | null }
export interface TrustRecent { at: number; winners: string[]; rows: Array<{ name: string; place: number; points: number; trust: number | null }> }
export interface TrustBoard { rows: TrustBoardRow[]; me: TrustBoardRow | null; seasonKey: string; recent: TrustRecent[]; saints: TrustBoardRow[]; snakes: TrustBoardRow[] }
