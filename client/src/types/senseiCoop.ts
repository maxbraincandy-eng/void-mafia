/** სენსეის კუჭები, ორნი — what the server sends. Mirrors services/senseiCoopService.ts. */

export type CoopRole = 'sensei' | 'yavela';
export type CoopStatus = 'lobby' | 'playing';

export interface CoopPlayerPub {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; connected: boolean; role: CoopRole;
}

/** Somebody sitting and watching the room: seen by everybody in it, the players above all. */
export interface CoopSpectatorPub { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }

export interface CoopRoomView {
  id: string; code: string; status: CoopStatus; hostId: string;
  /** 0 for 1-1 … 14 for 5-3. */
  level: number;
  /** Counts up with every start. */
  round: number;
  players: CoopPlayerPub[];
  spectators: CoopSpectatorPub[];
  serverNow: number;
}

export interface CoopListItem { id: string; code: string; hostName: string; level: number; playerCount: number; maxPlayers: number }
/** A room that can be watched: in its lobby or in a level, with somebody still on the line. */
export interface CoopWatchItem extends CoopListItem { status: CoopStatus; spectatorCount: number; names: string[] }
