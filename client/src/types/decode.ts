/** «გაშიფრე»: what the server sends (services/decodeService.ts, stateFor). What the viewer may not know is not there. */
export interface DecodeSettings {
  presenter: boolean; presenterId: string | null; count: 5 | 10 | 15; category: string;
  reveal: 'manual' | 10 | 15 | 20; lastSecs: 15 | 30 | 45 | 60; mode: 'solo' | 'team'; typed: boolean;
}
export interface DecodeSecret { answer: string; variants: string[]; explanation: string; notes: string[]; pictures: string[] }
export interface DecodeTry { n: number; userId: string; text: string; shown: number; verdict: 'pending' | 'yes' | 'no' }
export interface DecodeRound {
  category: string; question: string; shown: number; points: number; timer: { left: number; total: number } | null; pictures: string[];
  secret: DecodeSecret | null; winner: { userId: string; points: number; voice: boolean; team: 0 | 1 } | null;
  tries: DecodeTry[]; triesCount: number; cooldown: number; canAnswer: boolean; canAppeal: boolean;
  appeal: { userId: string; text: string; left: number; yes: number; no: number; canVote: boolean; mine: boolean | null } | null;
  lastAppeal: { userId: string; upheld: boolean } | null;
}
export interface DecodePlayerView {
  userId: string; nickname: string; connected: boolean; left: boolean; ready: boolean; team: 0 | 1; avatar: string; avatarUrl: string | null; frame: string | null;
  presenter: boolean; points: number; solved: number;
}
export interface DecodeState {
  id: string; code: string; status: 'lobby' | 'play' | 'results'; phase: 'lobby' | 'intro' | 'guess' | 'awarded' | 'reveal' | 'results';
  hostId: string; maxPlayers: number; settings: DecodeSettings; index: number; total: number; round: DecodeRound | null;
  presenterId: string | null; nextPresenterId: string | null; standIn: boolean; autoOn: boolean;
  players: DecodePlayerView[]; teamPoints: [number, number] | null; amSeated: boolean;
  final: null | { places: Array<{ id: string; place: number; points: number; solved: number }>; winners: string[]; winnerTeam: 0 | 1 | null; teamPoints: [number, number] | null };
  recap: Array<{ question: string; answer: string; winnerId: string | null; points: number }>;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number; amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface DeListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: string; presenter: boolean }
export interface DeWatchItem extends DeListItem { spectatorCount: number }
export interface DeEditorPuzzle {
  id: string; category: string; question: string; answer: string; variants: string[]; explanation: string; notes: string[]; pictures: string[]; enabled: boolean; builtin: boolean;
}
/** Must match server/src/data/decodeCategories.ts. */
export const CATEGORIES: Array<{ id: string; label: string }> = [
  { id: 'cinema', label: 'კინო' }, { id: 'myth', label: 'მითოლოგია' }, { id: 'history', label: 'ისტორია' }, { id: 'science', label: 'მეცნიერება' },
  { id: 'georgia', label: 'საქართველო' }, { id: 'geography', label: 'გეოგრაფია' }, { id: 'music', label: 'მუსიკა' }, { id: 'sport', label: 'სპორტი' }, { id: 'literature', label: 'ლიტერატურა' }, { id: 'comics', label: 'კომიქსები' }, { id: 'other', label: 'სხვა' },
];
export const categoryLabel = (id: string): string => CATEGORIES.find(c => c.id === id)?.label ?? id;
export const picUrl = (token: string): string => `${(import.meta as { env?: Record<string, string> }).env?.VITE_SERVER_URL ?? ''}/api/decode/img/${token}`;
