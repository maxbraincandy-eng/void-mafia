/** სენსეის კუჭები, ორნი — what the server sends. Mirrors services/senseiCoopService.ts. */

export type CoopRole = 'sensei' | 'yavela';
export type CoopStatus = 'lobby' | 'playing';

export interface CoopPlayerPub {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; connected: boolean; role: CoopRole;
}

export interface CoopRoomView {
  id: string; code: string; status: CoopStatus; hostId: string;
  /** 0 for 1-1 … 14 for 5-3. */
  level: number;
  /** Counts up with every start. */
  round: number;
  players: CoopPlayerPub[];
  serverNow: number;
}

export interface CoopListItem { id: string; code: string; hostName: string; level: number; playerCount: number; maxPlayers: number }
