// დახაზე & გამოიცანი — client mirrors of server/src/services/drawService.ts.
import type { WatchItem } from '@/store/tableExtras';

export type DrawStatus = 'waiting' | 'choosing' | 'drawing' | 'turnend' | 'finished';
export interface DrawSeg { x0: number; y0: number; x1: number; y1: number; c: string; w: number }

/** How someone looks at the table. `avatar` is the emoji they chose; `avatarUrl` the picture, if they set one. */
export interface DrawLook { avatar: string; avatarUrl: string | null; frame: string | null }

export interface DrawPublicPlayer extends DrawLook { userId: string; nickname: string; seat: number; connected: boolean; score: number; guessedThisTurn: boolean }

/** Somebody who walked out after the start: their points stay on the board, dimmed. */
export interface DrawLeaver extends DrawLook { userId: string; nickname: string; score: number }

export interface DrawPublicState {
  id: string; code: string; status: DrawStatus; hostId: string; maxPlayers: number;
  players: DrawPublicPlayer[];
  /** Who is watching — everyone is shown this, so the players can see their audience. */
  spectators: ({ userId: string; nickname: string } & DrawLook)[];
  left: DrawLeaver[];
  settings: { rounds: number; drawSeconds: number };
  round: number; totalRounds: number;
  drawerId: string | null; drawerName: string | null;
  amDrawer: boolean;
  myWord: string | null;
  myChoices: string[] | null;
  wordMask: string | null;
  revealedWord: string | null;
  endsAt: number;
  iGuessed: boolean;
  winnerId: string | null;
  dissolved: boolean;
  /** The viewer is watching, not playing: no pen, no guess, never the word, and no voice. */
  amSpectator: boolean;
  /** The viewer may remove people from this table: the host, or a moderator/admin. */
  canModerate: boolean;
  myUserId: string;
}

export interface DrawListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: DrawStatus; rounds?: number; drawSeconds?: number }
/** A table that can be watched: in its lobby (`status === 'waiting'`) or in play. */
export interface DrawWatchItem extends WatchItem { status: DrawStatus; rounds?: number; drawSeconds?: number }
export interface DrawChat { system: boolean; nickname: string; text: string; ts: number }
