// ჯაშუში (Spyfall) — client mirrors of server/src/services/spyfallService.ts.
import type { WatchItem } from '@/store/tableExtras';

/** 'waiting' is the lobby; everything else is a game in play (or over). */
export type SpyfallStatus = 'waiting' | 'play' | 'voting' | 'reveal' | 'finished';
/** `spy_left`: the spy walked out of the table mid-round — the round ended there, and the rest scored. */
export type SpyfallOutcome = 'spy_caught' | 'spy_escaped' | 'wrong_accused' | 'spy_guessed' | 'spy_wrong' | 'spy_left';

/** How someone looks at the table. `avatar` is the emoji they chose; `avatarUrl` the picture, if they set one. */
export interface SpyfallLook { avatar: string; avatarUrl: string | null; frame: string | null }

export interface SpyfallPublicPlayer extends SpyfallLook {
  userId: string; socketId: string; nickname: string; seat: number; connected: boolean; score: number; hasVoted: boolean;
}

export type SpyfallWatcher = { userId: string; nickname: string } & SpyfallLook;

export interface SpyfallAccusationView {
  accuserId: string;
  accuserName: string;
  targetId: string;
  targetName: string;
  agreeIds: string[];
  disagreeIds: string[];
  jurorCount: number;
  deadline: number;
}

export interface SpyfallReveal {
  spyId: string;
  spyName: string;
  location: string;
  locationEmoji: string;
  outcome: SpyfallOutcome;
  accusedName: string | null;
  guessedLocation: string | null;
  votes: { nickname: string; targetName: string }[];
}

export interface SpyfallPublicState {
  id: string; code: string; status: SpyfallStatus; hostId: string; maxPlayers: number;
  players: SpyfallPublicPlayer[];
  /** Who is watching — everyone is shown this, so the players can see their audience. */
  spectators: SpyfallWatcher[];
  /** The viewer is watching, not playing: no card (no location, no role), no say, and no voice. */
  amSpectator: boolean;
  /** The viewer may remove people from this table: the host, or a moderator/admin. */
  canModerate: boolean;
  settings: { rounds: number; discussSeconds: number };
  round: number;
  endsAt: number;
  pausedMsLeft: number | null;
  locations: { name: string; emoji: string }[];
  amSpy: boolean;
  myLocation: string | null;
  myLocationEmoji: string | null;
  myRole: string | null;
  myVote: string | null;
  accusation: SpyfallAccusationView | null;
  myAccusationUsed: boolean;
  reveal: SpyfallReveal | null;
  winnerIds: string[];
  dissolved: boolean;
  myUserId: string;
}

export interface SpyfallListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: SpyfallStatus; rounds?: number; discussSeconds?: number }
/** A table that can be watched: in its lobby (`status === 'waiting'`) or in play. */
export interface SpyfallWatchItem extends WatchItem { status: SpyfallStatus; rounds?: number; discussSeconds?: number }
