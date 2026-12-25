/** თოკო და ქაშაყუნები — ბადის დერბი: what the server sends. Mirrors services/tokoService.ts and tokoStats.ts. */

import type { Tally } from '@/components/toko/derbyCore';

export type TkStatus = 'lobby' | 'round' | 'results';

export interface TkPlayerPub {
  userId: string; nickname: string; seat: number; connected: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  finished: boolean; left: boolean; saved: boolean;
}

/** Somebody sitting and watching the room: seen by everybody in it, the players above all. */
export interface TkSpectatorPub { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }

export interface TkResult {
  userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null;
  rank: number; score: number; throws: number; hits: number; bestCombo: number; fish: number; golden: number; junk: number;
  won: boolean; podium: 0 | 1 | 2 | 3; played: boolean; saved: boolean; left: boolean; newBest?: boolean; closed?: boolean;
}

export interface TkState {
  id: string; code: string; status: TkStatus; hostId: string; maxPlayers: number; duel: boolean; round: number;
  players: TkPlayerPub[];
  spectators: TkSpectatorPub[];
  /** Null until the host starts the round. */
  seed: number | null;
  startAt: number | null;
  /** The server's clock when this was sent. */
  serverNow: number;
  results: TkResult[] | null;
  engine: number;
  amSpectator: boolean;
  canModerate: boolean;
  myUserId: string;
}

export interface TkListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: TkStatus; duel: boolean }
/** A room that can be watched: in its lobby, in a round, or over its result. */
export interface TkWatchItem extends TkListItem { spectatorCount: number }
export interface TkLiveRow { u: string; s: number; c: number; f: 0 | 1 }
export interface TkFeedItem { u: string; k: 'golden' | 'catfish' | 'combo' | 'school' | 'firework'; n?: number; pts?: number }

export interface TkTotals { rounds: number; wins: number; silver: number; bronze: number; points: number; best: number; bestCombo: number; fish: number; golden: number }
export interface TkMine {
  all: TkTotals; season: TkTotals; seasonKey: string;
  best: { score: number; day: string } | null;
  today: { day: string; score: number; rank: number; players: number } | null;
}
export interface TkBoardRow extends TkTotals {
  rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; score: number; day: string;
}
export type TkScope = 'day' | 'top' | 'all' | 'season';
export interface TkBoard { rows: TkBoardRow[]; me: TkBoardRow | null; seasonKey: string; day: string }

export type TkSoloMode = 'daily' | 'free' | 'ghost';
/** Throws as they travel: [t, x, y]. */
export type TkWireCast = [number, number, number];
export interface TkGhost { userId: string; username: string; avatar: string; avatarUrl: string | null; score: number; casts: TkWireCast[] }
export interface TkSoloRun {
  runId: string; seed: number; mode: TkSoloMode; day: string;
  /** The server's clock at the lake's t = 0, and when this was sent. */
  startAt: number; serverNow: number;
  kind?: 'best' | 'day'; ghost?: TkGhost;
}
export interface TkSoloDone {
  tally: Tally; score: number; counted: boolean; saved: boolean; newBest: boolean; previousBest: number;
  daily: { best: number; improved: boolean; rank: number; players: number } | null;
  stats: TkMine | null;
  ghost: { userId: string; score: number; beat: boolean } | null;
}

/** "Somebody beat a record of yours": said on the screen if you are about. */
export interface TkBeaten { by: string; byId: string; score: number; theirs: number; kind: 'best' | 'day' }
