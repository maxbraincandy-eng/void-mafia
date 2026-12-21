/** მაფიის ღამე: what the server sends. Mirrors services/mfnService.ts. Nobody's role but my own (and my team's) is in here before the end. */

export type MfnStatus = 'lobby' | 'play' | 'results';
export type MfnPhase = 'deal' | 'night' | 'morning' | 'discuss' | 'turn' | 'vote' | 'verdict' | 'last' | 'split' | 'defend' | 'results';
export type MfnRole = 'citizen' | 'mafia' | 'don' | 'police' | 'doctor' | 'spy' | 'serial' | 'bulletproof' | 'cult' | 'cultist' | 'lady';
export type MfnWinner = 'citizens' | 'mafia' | 'serial' | 'cult' | 'draw';
export type MfnAct = 'kill' | 'check' | 'heal' | 'convert' | 'silence';
export type MfnTie = 'people' | 'none' | 'random';
export type MfnBotLevel = 'easy' | 'normal' | 'strong';

export interface MfnSettings {
  name: string; maxPlayers: number; isPrivate: boolean; roles: MfnRole[]; maxMafia: number;
  revealRoles: boolean; noNomDay1: boolean; consensus: boolean; rotate: boolean; discussion: number;
  spectators: boolean; lastWordKilled: boolean; lastWordJailed: boolean; tie: MfnTie; turnSecs: number; nightSecs: number;
  donDefendSecs: number; donLastSecs: number; donThreshold: number;
  botLevel: MfnBotLevel;
}

export interface MfnListItem {
  id: string; code: string; name: string; hostName: string; hostAvatar: string; hostAvatarUrl: string | null; hostFrame: string | null;
  playerCount: number; bots: number; maxPlayers: number; status: MfnStatus; day: number; spectatorCount: number; canWatch: boolean; canPlay: boolean;
  players: Array<{ no: number; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null; bot: boolean; alive: boolean }>;
}
export type MfnWatchItem = MfnListItem;

export interface MfnPlayer {
  userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  no: number; alive: boolean; silenced: boolean; role: MfnRole | null; lastRole: MfnRole | null;
  out: { cause: 'night' | 'vote' | 'left' | 'cult'; day: number; night: number; sec: 'd' | 'n' } | null;
  voted: boolean; skipped: boolean;
}

export interface MfnLog { n: number; sec: 'd' | 'n'; no: number; k: string; a?: number; b?: number; r?: MfnRole; x?: string; l?: number[]; private?: boolean }
export interface MfnPast { no: number; at: number; winner: MfnWinner; days: number; players: Array<{ no: number; nickname: string; role: MfnRole; alive: boolean; bot: boolean }> }

export interface MfnState {
  id: string; code: string; status: MfnStatus; hostId: string; maxPlayers: number; settings: MfnSettings;
  phase: MfnPhase; left: number; day: number; night: number;
  roles: Array<{ role: MfnRole; count: number }>;
  startBlock: string | null;
  players: MfnPlayer[];
  me: {
    playing: boolean; alive: boolean; no: number; role: MfnRole | null;
    mates: Array<{ userId: string; role: MfnRole }>;
    night: null | { check: null | { target: string; result: string }; kinds: MfnAct[]; picks: Partial<Record<MfnAct, string | null>>; targets: Partial<Record<MfnAct, string[]>>; team: Array<{ userId: string; kill: string | null }>; lastHeal: string | null; vest: boolean };
    vote: string | null; skipped: boolean; silenced: boolean; claimed: MfnRole | null; nominated: string | null;
  };
  split: null | { closer: string; tied: string[]; cut: number };
  /** Who speaks after the current speaker (a person who is here), so his phone can prepare its voice line; and the speaker whose line is being mended. */
  nextSpeaker: string | null;
  voiceTrouble: string | null;
  turn: null | { kind: 'turn' | 'last' | 'defend'; speaker: string; speakerNo: number; idx: number; total: number; silenced: boolean };
  firstNo: number | null;
  nominations: Array<{ from: string; to: string }>;
  claims: Array<{ by: string; role: MfnRole }>;
  vote: null | { round: 'main' | 'runoff' | 'decide' | 'redo' | 'pair'; need: number; candidates: string[]; votes: Record<string, string> };
  verdict: null | { ids: string[]; how: string };
  discuss: null | { skips: number; needed: number };
  log: MfnLog[];
  past: MfnPast[];
  final: null | { winner: MfnWinner; winners: string[]; roles: Record<string, MfnRole> };
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; amWaiting: boolean; myUserId: string;
}
