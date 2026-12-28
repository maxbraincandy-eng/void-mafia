/** «IDENTITY — ვინ ვარ მე?»: what the server sends (services/identityService.ts, stateFor). A name the viewer may not know is null. */
export type Mode = 'duel' | 'party' | 'team';
export interface IdentitySettings { mode: Mode; minutes: 5 | 10 | 15 | 20; turnSecs: 30 | 45 | 60 | 90 }
export type AnswerKind = 'yes' | 'no' | 'partly' | 'unknown';
export interface IdPlayerView {
  userId: string; nickname: string; connected: boolean; left: boolean; ready: boolean; team: 0 | 1; avatar: string; avatarUrl: string | null; frame: string | null;
  playing: boolean; identity: string | null; solved: boolean; solvedMs: number | null; attempts: number; points: number; hinted: boolean;
}
export type IdEntry =
  | { n: number; kind: 'question'; by: string; q: string; answers: Array<{ userId: string; a: AnswerKind }> }
  | { n: number; kind: 'guess'; by: string; name: string | null; correct: boolean };
export interface IdentityState {
  id: string; code: string; status: 'lobby' | 'play' | 'results'; phase: 'lobby' | 'intro' | 'ask' | 'answer' | 'decide' | 'results';
  hostId: string; maxPlayers: number; settings: IdentitySettings; left: number; gameLeft: number; turn: number; askerId: string | null;
  question: { q: string; answers: Array<{ userId: string; a: AnswerKind }> } | null;
  history: IdEntry[];
  me: { playing: boolean; hint: string | null; canAnswer: boolean; answer: AnswerKind | null };
  final: null | { places: Array<{ id: string; place: number }>; winners: string[]; winnerTeam: 0 | 1 | null; teamPoints: [number, number] | null; fastest: { id: string; ms: number } | null };
  players: IdPlayerView[];
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number; amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface IdListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string; mode: Mode }
export interface IdWatchItem extends IdListItem { spectatorCount: number }
