/** ჭორიანი სოფელი: what the server sends. Mirrors services/gspService.ts. Nobody's role but my own is ever in here before the end. */

export type GspStatus = 'lobby' | 'play' | 'results';
export type GspPhase = 'deal' | 'night' | 'morning' | 'day' | 'vote' | 'reveal' | 'expel' | 'results';
export type GspWinner = 'villagers' | 'gossipers';
export type GspRole = 'gossiper' | 'villager';
export interface GspSettings { gossipers: 1 | 2; day: number; night: number; ai: boolean }
export interface GspRoleCounts { gossiper: number; villager: number }

export interface GspDay {
  day: number;
  votes: Record<string, string>; counts: Record<string, number>;
  runoff: null | { candidates: string[]; votes: Record<string, string>; counts: Record<string, number> };
  expelled: string | null; gossiper: boolean | null;
}
export interface GspRumorRecord { by: string; target: string; tpl: number; text: string; listeners: string[] }
export interface GspNightRecord { n: number; rumors: GspRumorRecord[]; silenced: string[] }
export interface GspBoardNight { n: number; rumors: Array<{ text: string; target: string }>; silenced: string[] }

export interface GspFinal {
  winner: GspWinner; winners: string[];
  roles: Record<string, GspRole>;
  nights: GspNightRecord[]; days: GspDay[]; out: Array<{ id: string; day: number; gossiper: boolean }>;
  recap: { state: 'off' | 'pending' | 'ready' | 'failed'; text: string | null };
}

export interface GspPlayer {
  userId: string; nickname: string; bot?: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  voted: boolean; ready: boolean; alive: boolean; silenced: boolean; noGossip: boolean; out: { day: number; gossiper: boolean } | null;
}

export interface GspState {
  id: string; code: string; status: GspStatus; hostId: string; maxPlayers: number; settings: GspSettings;
  phase: GspPhase; left: number;
  /** Day: everybody is ready and the vote opens in this many ms. */
  voteIn: number | null;
  n: number;
  roles: GspRoleCounts; settingsIssue: string | null; aiAvailable: boolean;
  players: GspPlayer[];
  me: {
    playing: boolean; alive: boolean; role: GspRole | null; silenced: boolean;
    /** A Gossiper's night: who he may choose, his choice, and the 4 rumors on offer (`{name}` is filled in by the screen). */
    night: null | { targets: string[]; target: string | null; options: Array<{ id: number; text: string }>; rumor: number | null };
    vote: string | null; ready: boolean;
  };
  board: GspBoardNight[];
  reveal: null | { round: 'main' | 'runoff'; votes: Array<{ from: string; to: string }>; counts: Record<string, number>; tied: string[]; candidates: string[] };
  candidates: string[];
  expel: null | { id: string | null; gossiper: boolean | null; over: boolean; winner: GspWinner | null };
  final: GspFinal | null;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number;
  amWaiting?: boolean; amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface GspListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: GspStatus }
export interface GspWatchItem extends GspListItem { spectatorCount: number }
