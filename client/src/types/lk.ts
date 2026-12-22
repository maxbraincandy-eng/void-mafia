/** ლუდო: what the server sends. Mirrors services/lkService.ts (LkState). */

export type LkStatus = 'lobby' | 'play' | 'results';
export type LkPhase = 'roll' | 'move';
export type Color = 0 | 1 | 2 | 3;
export interface LkSettings { turnTime: 15 | 25 | 40; needSix: boolean; extraTurns: boolean; botLevel: 'easy' | 'normal' }
export interface Capture { color: Color; piece: number; from: number }

export interface LastEvent {
  seq: number; kind: 'roll' | 'move' | 'pass' | 'forfeit';
  color: Color; dice: number | null; piece: number | null; from: number | null; to: number | null;
  captured: Capture[]; home: boolean; extra: boolean; place: number | null;
}

export interface LkSeatView {
  userId: string; nickname: string; color: Color; bot: boolean; level: 'easy' | 'normal'; left: boolean; auto: boolean; connected: boolean;
  avatar: string; avatarUrl: string | null; frame: string | null;
  pieces: number[]; place: number | null; home: number; captures: number; lost: number;
}

export interface LkResultRow { userId: string; nickname: string; color: Color; place: number; captures: number; home: number; lost: number; sixes: number; bot: boolean; left: boolean }

export interface LkState {
  id: string; code: string; status: LkStatus; hostId: string; maxPlayers: number;
  settings: LkSettings;
  seats: LkSeatView[];
  game: null | {
    turn: Color; phase: LkPhase; dice: number | null; rollSeq: number; legal: number[]; dead: boolean; sixes: number;
    left: number; total: number; server: boolean; last: LastEvent | null;
  };
  results: LkResultRow[] | null;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string; myColor: Color | null;
}

export interface LkListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: LkStatus }
export interface LkWatchItem extends LkListItem { spectatorCount: number }

export interface LkBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; seconds: number; captures: number; home: number }
export interface LkRecent { at: number; winners: string[]; rows: Array<{ name: string; place: number; color: string; captures: number }> }
export interface LkBoard { rows: LkBoardRow[]; me: LkBoardRow | null; seasonKey: string; recent: LkRecent[] }
