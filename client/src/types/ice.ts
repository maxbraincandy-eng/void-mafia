/** ყინულის ბიძგი: what the server sends. Mirrors services/iceService.ts. */

import type { CharId, IceEvent, Snap } from '@/components/ice/iceCore';

export type IceStatus = 'lobby' | 'round' | 'results';
export type IceMode = 'solo' | 'duo';

export interface IcePlayerPub {
  userId: string; nickname: string; seat: number; char: CharId; team: number; bot: boolean; connected: boolean; left: boolean; wins: number;
  avatar: string; avatarUrl: string | null; frame: string | null;
}

/** Somebody sitting and watching the room: seen by everybody in it, the players above all. */
export interface IceSpectatorPub { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }

export interface IceResult {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  seat: number; char: CharId; team: number; bot: boolean; wins: number; won: boolean; rank: number; left: boolean;
}

export interface IceState {
  id: string; code: string; status: IceStatus; hostId: string; mode: IceMode; maxPlayers: number; round: number;
  winsToWin: number; roundSecs: number;
  players: IcePlayerPub[];
  spectators: IceSpectatorPub[];
  /** Trophies by side. */
  wins: number[];
  lastWinner: number | null;
  winnerTeam: number | null;
  results: IceResult[] | null;
  /** In the lobby: why the host cannot start yet. */
  startBlock: string | null;
  mySeat: number;
  serverNow: number;
  engine: number;
  amSpectator: boolean;
  canModerate: boolean;
  myUserId: string;
}

export interface IceListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: IceStatus; mode: IceMode }
/** A room that can be watched: in its lobby, in a round, or over its result. */
export interface IceWatchItem extends IceListItem { spectatorCount: number }

/** One picture of the ice, as it comes: `s` the world, `a` what each seat's phone is known to have said, `ev` what happened. */
export interface IcePicture { id: string; rd: number; s: Snap; a: number[]; ev?: IceEvent[] }
