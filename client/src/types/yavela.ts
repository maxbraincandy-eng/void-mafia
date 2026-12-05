/** ყაველას თავგადასავალი — what the server sends. Mirrors services/yavelaService.ts and yavelaStats.ts. */

export type YStatus = 'lobby' | 'round' | 'results';

export interface YCounts { bronze: number; silver: number; gold: number; cup: number }

export interface YPlayerPub {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  connected: boolean; rounds: number; finished: boolean;
}

export interface YResult {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; rounds: number;
  counts: YCounts; hits: number; points: number; rank: number; won: boolean; cupsGained: number; saved: boolean; counted: boolean;
}

export interface YState {
  id: string; code: string; status: YStatus; hostId: string; maxPlayers: number; round: number;
  players: YPlayerPub[];
  /** Null until the host starts the round. */
  seed: number | null;
  startAt: number | null;
  durationMs: number;
  /** The server's clock when this was sent. */
  serverNow: number;
  results: YResult[] | null;
}

export interface YListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number }
export interface YLiveRow { userId: string; points: number; hits: number; finished: boolean }

export interface YTotals { rounds: number; wins: number; cups: number; bronze: number; silver: number; gold: number; points: number; best: number }
export interface YMine { all: YTotals; season: YTotals; seasonKey: string }
export interface YBoardRow extends YTotals {
  rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; totalRounds: number;
}
export interface YBoard { rows: YBoardRow[]; me: YBoardRow | null; seasonKey: string }

export interface YSoloRun { runId: string; seed: number; durationMs: number; serverNow: number }
export interface YSoloDone { claim: { counts: YCounts; hits: number; ms: number }; points: number; saved: boolean; counted: boolean; stats: YMine | null }
