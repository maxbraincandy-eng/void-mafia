import type { WatchItem } from '@/store/tableExtras';

export type LiesStatus = 'waiting' | 'writing' | 'guessing' | 'reveal' | 'finished';

export interface LiesRevealEntry {
  optionId: string;
  text: string;
  isTruth: boolean;
  authorNames: string[];
  pickedBy: { userId: string; nickname: string }[];
}

export interface LiesReveal {
  prompt: string;
  truth: string;
  category: string;
  entries: LiesRevealEntry[];
  deltas: { userId: string; nickname: string; delta: number }[];
}

export interface LiesDeparted {
  userId: string; nickname: string; score: number; avatar: string; avatarUrl: string | null; frame: string | null;
}

export interface LiesPublicState {
  id: string;
  code: string;
  status: LiesStatus;
  hostId: string;
  maxPlayers: number;
  players: { userId: string; nickname: string; seat: number; bot?: boolean; connected: boolean; score: number; done: boolean; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** Walked out of a game under way: a dimmed line on the scoreboard, never a winner. */
  departed: LiesDeparted[];
  /** Who is watching — shown to everyone. */
  spectators: { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }[];
  /** The viewer is watching, not playing. */
  amWaiting?: boolean; amSpectator: boolean;
  /** Seats a watcher could still take (0 = none); only meaningful to a watcher. */
  seatsFree?: number;
  /** The viewer may remove people from this table: the host, or staff. */
  canModerate: boolean;
  settings: { rounds: number; writeSeconds: number; guessSeconds: number };
  round: number;
  prompt: string | null;
  category: string | null;
  endsAt: number;
  myBluff: string | null;
  bluffRejected: boolean;
  options: { id: string; text: string; mine: boolean }[] | null;
  myGuess: string | null;
  reveal: LiesReveal | null;
  winnerIds: string[];
  dissolved: boolean;
  myUserId: string;
}

export interface LiesListItem {
  id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: LiesStatus; bots?: number; rounds?: number;
}

/** A table that can be watched: in its lobby (`status: 'waiting'`) or being played. */
export interface LiesWatchItem extends WatchItem { status: LiesStatus }

export type LiesBluffResult = 'ok' | 'rejected_truth' | 'invalid';
