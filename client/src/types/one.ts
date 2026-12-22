/** აზაზელი: what the server sends. Mirrors services/oneService.ts. Nobody's possession but my own is ever in here before the end. */

export type OneStatus = 'lobby' | 'play' | 'results';
export type OnePhase = 'deal' | 'night' | 'day' | 'vote' | 'reveal' | 'expel' | 'results';
export type OneWinner = 'citizens' | 'azazel';
export interface OneSettings { azazels: 1 | 2; exorcist: boolean; day: number; night: number; ai: boolean; narrate: boolean }
export interface OneRoleCounts { azazel: number; exorcist: number; citizen: number }

export interface OneDay {
  day: number;
  votes: Record<string, string>; counts: Record<string, number>;
  runoff: null | { candidates: string[]; votes: Record<string, string>; counts: Record<string, number> };
  expelled: string | null; possessed: boolean | null;
}
export interface OneNight { n: number; protectedId: string | null; auto: boolean }

export interface OneFinal {
  winner: OneWinner; winners: string[];
  roles: Record<string, 'exorcist' | 'citizen'>;
  demons: Array<{ trail: string[]; destroyedDay: number | null }>;
  nights: OneNight[]; days: OneDay[]; out: Array<{ id: string; day: number; possessed: boolean }>;
  story: { state: 'off' | 'pending' | 'ready' | 'failed'; text: string | null };
}

export interface OnePlayer { userId: string; nickname: string; bot?: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; voted: boolean; ready: boolean; alive: boolean; out: { day: number; possessed: boolean } | null }

export interface OneState {
  id: string; code: string; status: OneStatus; hostId: string; maxPlayers: number; settings: OneSettings;
  phase: OnePhase; left: number;
  /** Day: everybody is ready and the vote opens in this many ms. */
  voteIn: number | null;
  /** The number of the night / day now (0 = the deal). */
  n: number;
  /** The first part of the night (ms) in which the exorcist chooses. */
  exWindow: number;
  roles: OneRoleCounts; settingsIssue: string | null; aiAvailable: boolean;
  players: OnePlayer[];
  me: {
    playing: boolean; alive: boolean; role: 'exorcist' | 'citizen' | null;
    possessed: boolean | null; log: Array<{ n: number; possessed: boolean }>;
    act: { open: boolean; target: string | null } | null;
    vote: string | null; ready: boolean;
  };
  reveal: null | { round: 'main' | 'runoff'; votes: Array<{ from: string; to: string }>; counts: Record<string, number>; tied: string[]; candidates: string[] };
  candidates: string[];
  expel: null | { id: string | null; possessed: boolean | null; over: boolean; winner: OneWinner | null };
  final: OneFinal | null;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number;
  amWaiting?: boolean; amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface OneListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: OneStatus }
export interface OneWatchItem extends OneListItem { spectatorCount: number }
