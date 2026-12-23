// ალიასი — client mirrors of server/src/services/aliasService.ts.
export type AliasStatus = 'waiting' | 'play' | 'finished';
/** The same table engine plays two games: ალიასი and ვოროვსკოი ალიასი. */
export type AliasPack = 'alias' | 'vor';
export type VorMark = 'ok' | 'half' | 'skip';
export interface VorRoundCard { word: string; meaning: string; status: VorMark }
/** ვოროვსკოი: the meaning is in here for the explainer only; the review is for the whole table. */
export interface VorView {
  teamNames: [string, string];
  skipPenalty: 0 | 1;
  packSize: number;
  imported: number;
  word: string | null;
  meaning: string | null;
  progress: { ok: number; half: number; skip: number };
  review: { team: 0 | 1; describerId: string; describerName: string; cards: VorRoundCard[]; delta: number } | null;
}

/** How someone looks at the table. `avatar` is the emoji they chose; `avatarUrl` the picture, if they set one. */
export interface AliasLook { avatar: string; avatarUrl: string | null; frame: string | null }

export interface AliasPublicPlayer extends AliasLook { userId: string; nickname: string; seat: number; connected: boolean; team: 0 | 1 }

export type AliasCategory = 'animals' | 'food' | 'home' | 'clothes' | 'nature' | 'people' | 'jobs' | 'sport' | 'transport' | 'places' | 'culture' | 'abstract' | 'actions';
export interface AliasSettings {
  targetScore: number;
  roundSeconds: number;
  skipPenalty: 0 | 1;
  teamNames: [string, string];
  forbidden: boolean;
  /** Empty = all. */
  difficulties: (1 | 2 | 3)[];
  categories: AliasCategory[];
}

export interface AliasPublicState {
  id: string;
  code: string;
  pack: AliasPack;
  vor: VorView | null;
  status: AliasStatus;
  hostId: string;
  maxPlayers: number;
  players: AliasPublicPlayer[];
  /** Who is watching — everyone is shown this, so the players can see their audience. */
  spectators: ({ userId: string; nickname: string } & AliasLook)[];
  settings: AliasSettings;
  /** Cards in the deck the settings deal from, and how many match the filter itself. */
  deckInfo: { size: number; matched: number };
  scores: [number, number];
  activeTeam: 0 | 1;
  turn: {
    team: 0 | 1; describerId: string; describerName: string; endsAt: number; correct: number; skipped: number;
    cardNo: number; forbidden: number; forbiddenLeft: number; lastForbidden: { n: number; byId: string; byName: string; word: string } | null;
  } | null;
  /** The word, for an opponent who may call „აკრძალული!“ on it. */
  rivalWord: string | null;
  nextDescriberId: string | null;
  lastTurnLog: { word: string; got: boolean; by?: string }[] | null;
  myWord: string | null;
  amDescriber: boolean;
  myTeam: 0 | 1 | null;
  /** The viewer is watching, not playing: no seat, no word, no say, and no voice. */
  amSpectator: boolean;
  /** A watcher who asked for a seat: they sit down when the next game is set up. */
  amWaiting?: boolean;
  /** Seats a watcher could still take (0 = none). */
  seatsFree?: number;
  /** The viewer may remove people from this table: the host, or a moderator/admin. */
  canModerate: boolean;
  winner: 0 | 1 | null;
  dissolved: boolean;
  myUserId: string;
  round: number;
}

export interface AliasListItem { id: string; code: string; pack: AliasPack; hostName: string; playerCount: number; maxPlayers: number; status: AliasStatus; targetScore?: number; roundSeconds?: number }
/** A table that can be watched: in its lobby or in play. */
export interface AliasWatchItem extends AliasListItem { spectatorCount: number }
export interface AliasGuess { nickname: string; team: 0 | 1; text: string; ts: number }
