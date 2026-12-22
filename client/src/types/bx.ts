/** ბალისტიქსი: what the server sends. Mirrors services/bxService.ts. */

import type { CharId, BxEvent, Snap, ArenaId } from '@/components/ballistix/bxCore';

export type BxStatus = 'lobby' | 'round' | 'results';
export type BxMode = 'solo' | 'duo';

export interface BxPlayerPub {
  userId: string; nickname: string; seat: number; char: CharId; team: number; bot: boolean; connected: boolean; left: boolean; wins: number;
  avatar: string; avatarUrl: string | null; frame: string | null;
}

/** Somebody sitting and watching the room: seen by everybody in it, the players above all. */
export interface BxSpectatorPub { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }

export interface BxResult {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  seat: number; char: CharId; team: number; bot: boolean; wins: number; won: boolean; rank: number; left: boolean;
}

export interface BxState {
  id: string; code: string; status: BxStatus; hostId: string; mode: BxMode; maxPlayers: number; round: number;
  target: number; arena: ArenaId;
  players: BxPlayerPub[];
  spectators: BxSpectatorPub[];
  /** Points by side. */
  wins: number[];
  lastWinner: number | null;
  winnerTeam: number | null;
  results: BxResult[] | null;
  /** In the lobby: why the host cannot start yet. */
  startBlock: string | null;
  mySeat: number;
  serverNow: number;
  engine: number;
  amSpectator: boolean;
  canModerate: boolean;
  myUserId: string;
}

export interface BxBoardRow {
  rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null;
  matches: number; wins: number; goals: number; own: number; bestCombo: number; bestStreak: number; streak: number;
}
export interface BxRecent { at: number; mode: string; target: number; arena: string; score: string; winners: Array<{ userId: string; name: string; char: CharId }>; losers: Array<{ name: string; char: CharId }> }
export interface BxBoard { rows: BxBoardRow[]; me: BxBoardRow | null; seasonKey: string; recent: BxRecent[] }

export interface BxListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: BxStatus; mode: BxMode; target?: number; arena?: ArenaId }
/** A room that can be watched: in its lobby, in a round, or over its result. */
export interface BxWatchItem extends BxListItem { spectatorCount: number }

/** One picture of the arena, as it comes: `s` the world, `a` what each seat's phone is known to have said, `ev` what happened. */
export interface BxPicture { id: string; rd: number; s: Snap; a: number[]; ev?: BxEvent[] }
