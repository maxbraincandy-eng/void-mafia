// ალიასი — client mirrors of server/src/services/aliasService.ts.
export type AliasStatus = 'waiting' | 'play' | 'finished';

/** How someone looks at the table. `avatar` is the emoji they chose; `avatarUrl` the picture, if they set one. */
export interface AliasLook { avatar: string; avatarUrl: string | null; frame: string | null }

export interface AliasPublicPlayer extends AliasLook { userId: string; nickname: string; seat: number; connected: boolean; team: 0 | 1 }

export interface AliasPublicState {
  id: string;
  code: string;
  status: AliasStatus;
  hostId: string;
  maxPlayers: number;
  players: AliasPublicPlayer[];
  /** Who is watching — everyone is shown this, so the players can see their audience. */
  spectators: ({ userId: string; nickname: string } & AliasLook)[];
  settings: { targetScore: number; roundSeconds: number };
  scores: [number, number];
  activeTeam: 0 | 1;
  turn: { team: 0 | 1; describerId: string; describerName: string; endsAt: number; correct: number; skipped: number } | null;
  nextDescriberId: string | null;
  lastTurnLog: { word: string; got: boolean }[] | null;
  myWord: string | null;
  amDescriber: boolean;
  myTeam: 0 | 1 | null;
  /** The viewer is watching, not playing: no seat, no word, no say, and no voice. */
  amSpectator: boolean;
  /** The viewer may remove people from this table: the host, or a moderator/admin. */
  canModerate: boolean;
  winner: 0 | 1 | null;
  dissolved: boolean;
  myUserId: string;
  round: number;
}

export interface AliasListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: AliasStatus }
/** A table that can be watched: in its lobby or in play. */
export interface AliasWatchItem extends AliasListItem { spectatorCount: number }
export interface AliasGuess { nickname: string; team: 0 | 1; text: string; ts: number }
