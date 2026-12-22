export type CourtStatus = 'lobby' | 'play' | 'results';
export type CourtSide = 'prosecution' | 'defense';
export type CourtRole = 'prosecutor' | 'lawyer' | 'defendant' | 'judge' | 'juror';
export type CourtPhase = 'case' | 'prep' | 'accuse' | 'defend' | 'witness' | 'ask' | 'pick' | 'evidence' | 'lastword' | 'vote' | 'tiebreak' | 'verdict' | 'results';

export interface CourtPlayer {
  userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  score: number; ready: boolean; voted: boolean; role: CourtRole | null;
}
export interface CourtEntryLine { kind: 'speech' | 'witness' | 'question' | 'card' | 'protest'; side: CourtSide | null; who: string; text: string | null }

export interface CourtState {
  id: string; code: string; status: CourtStatus; hostId: string; maxPlayers: number; settings: { rounds: number };
  phase: CourtPhase; left: number; total: number; step: number; round: number; rounds: number;
  roles: { prosecutor: string; lawyer: string; defendant: string; judge: string | null } | null;
  case: null | { title: string; story: string; facts: string[] };
  side: CourtSide | null; speakers: string[];
  objection: { by: string } | null; objected: boolean; cut: boolean;
  witness: null | { name: string; id: string | null };
  timeline: CourtEntryLine[];
  say: null | { id: string; text: string };
  card: null | { side: CourtSide; text: string | null; against: string | null };
  players: CourtPlayer[];
  me: {
    playing: boolean; role: CourtRole | null; side: CourtSide | null;
    hand: Array<{ id: number; text: string; hint: string; used: boolean; reply: boolean }>;
    witness: { saw: string; lean: string } | null;
    prompts: string[]; vote: boolean | null; ready: boolean;
  };
  verdict: null | { guilty: boolean; tie: boolean; byJudge: boolean; punishment: string; punished: string; points: Record<string, number>; votes: Array<{ from: string; guilty: boolean }> };
  final: null | { standings: Array<{ id: string; name: string; score: number; place: number }>; winners: string[]; history: Array<{ n: number; case: string; defendant: string; guilty: boolean; punishment: string }> };
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number;
  amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface CourtListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: CourtStatus; rounds: number }
export interface CourtWatchItem extends CourtListItem { spectatorCount: number }
