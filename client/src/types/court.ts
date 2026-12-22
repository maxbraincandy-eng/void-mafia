export type CourtStatus = 'lobby' | 'play' | 'results';
export type CourtSide = 'prosecution' | 'defense';
export type CourtRole = 'prosecutor' | 'lawyer' | 'defendant' | 'judge' | 'juror';
export type CourtPhase = 'case' | 'prep' | 'accuse' | 'defend' | 'witness' | 'pick' | 'evidence' | 'lastword' | 'vote' | 'tiebreak' | 'verdict' | 'results';

export interface CourtPlayer {
  userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  score: number; ready: boolean; voted: boolean; role: CourtRole | null;
}
export interface CourtState {
  id: string; code: string; status: CourtStatus; hostId: string; maxPlayers: number; settings: { rounds: number };
  phase: CourtPhase; left: number; total: number; step: number; round: number; rounds: number;
  roles: { prosecutor: string; lawyer: string; defendant: string; judge: string | null } | null;
  case: string | null; side: CourtSide | null; speakers: string[];
  objection: { by: string } | null; objected: boolean; cut: boolean;
  played: Array<{ side: CourtSide; text: string }>;
  witnesses: Array<{ side: CourtSide; id: string }>;
  players: CourtPlayer[];
  me: {
    playing: boolean; role: CourtRole | null; side: CourtSide | null;
    hand: Array<{ id: number; text: string; used: boolean }>;
    witnessCard: { text: string; target: string | null } | null;
    secret: string | null; witnessChoices: string[]; vote: boolean | null; ready: boolean;
  };
  verdict: null | { guilty: boolean; tie: boolean; byJudge: boolean; punishment: string; punished: string; points: Record<string, number>; votes: Array<{ from: string; guilty: boolean }> };
  final: null | { standings: Array<{ id: string; name: string; score: number; place: number }>; winners: string[]; history: Array<{ n: number; case: string; defendant: string; guilty: boolean; punishment: string }> };
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number;
  amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface CourtListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: CourtStatus; rounds: number }
export interface CourtWatchItem extends CourtListItem { spectatorCount: number }
