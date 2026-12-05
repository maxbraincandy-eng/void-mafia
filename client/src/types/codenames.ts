// Codenames — client mirrors of server/src/services/codenamesService.ts.
import type { WatchItem } from '@/store/tableExtras';

export type CnStatus = 'waiting' | 'play' | 'finished';
export type CnColor = 0 | 1 | 2 | 3; // 0/1 team, 2 neutral, 3 assassin

export interface CnPublicPlayer {
  userId: string; nickname: string; seat: number; connected: boolean; team: 0 | 1; isSpymaster: boolean;
  avatar: string; avatarUrl: string | null; frame: string | null;
}
/** Somebody watching the table: no team, no seat, no key. */
export interface CnWatcher { userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }
/** `color` is null for a face-down card unless the viewer is a spymaster (or the game is over). */
export interface CnPublicCard { word: string; revealed: boolean; color: CnColor | null }
export interface CnLogEntry { kind: 'clue' | 'guess' | 'pass' | 'end'; team: 0 | 1; text: string }

export interface CnPublicState {
  id: string; code: string; status: CnStatus; hostId: string; maxPlayers: number;
  players: CnPublicPlayer[];
  /** Who is watching — shown to everyone. */
  spectators: CnWatcher[];
  board: CnPublicCard[];
  startingTeam: 0 | 1;
  turnTeam: 0 | 1;
  clue: { word: string; number: number } | null;
  guessesLeft: number;
  remaining: [number, number];
  winner: 0 | 1 | null;
  assassinFired: boolean;
  dissolved: boolean;
  log: CnLogEntry[];
  myTeam: 0 | 1 | null;
  amSpymaster: boolean;
  /** The viewer is watching, not playing. */
  amSpectator: boolean;
  /** The viewer may remove people from this table: they are the host, or staff. */
  canModerate: boolean;
  myUserId: string;
}
export interface CnListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: CnStatus }
/** A table that can be watched: in its lobby (`status: 'waiting'`) or being played. */
export interface CnWatchItem extends WatchItem { status: CnStatus }
