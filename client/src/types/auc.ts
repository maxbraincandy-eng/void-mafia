/** მაფიის აუქციონი: what the server sends. Mirrors services/aucService.ts. Nobody's strength is ever in here. */

export type AucStatus = 'lobby' | 'play' | 'results';
export type AucPhase = 'intro' | 'auction' | 'handout' | 'wait' | 'go' | 'reveal' | 'results';

export interface AucSeat { id: string; name: string; bot: boolean; captain: boolean; team: string | null; done: boolean }
export interface AucTeam { captain: string; captainName: string; coins: number; places: number; members: Array<{ id: string; name: string; price: number }> }

export interface AucState {
  id: string; code: string; status: AucStatus; hostId: string; maxPlayers: number;
  phase: AucPhase; left: number;
  round: number; rounds: number;
  seats: AucSeat[];
  teams: AucTeam[];
  lot: { seat: string; name: string; price: number; leader: string | null; leaderName: string | null; endsAt: number } | null;
  me: { captain: boolean; canBid: boolean; maxBid: number; minBid: number; team: string | null; tapped: boolean; falseStart: boolean; myMs: number | null };
  goAt: number;
  final: null | { teams: Array<{ captain: string; captainName: string; members: string[]; points: number; spent: number }>; winners: string[]; points: Record<string, number> };
  players: Array<{ userId: string; nickname: string; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; captain: boolean }>;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface AucListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: AucStatus }
export interface AucWatchItem extends AucListItem { spectatorCount: number }

export interface AucBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; points: number; spent: number }
export interface AucRecent { at: number; winners: string[]; points: number; bestBuy: { name: string; price: number; points: number } | null; teams: Array<{ captain: string; members: string[]; points: number }> }
export interface AucBoard { rows: AucBoardRow[]; me: AucBoardRow | null; seasonKey: string; recent: AucRecent[] }
