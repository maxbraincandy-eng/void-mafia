/** ერთი ღამე: what the server sends. Mirrors services/oneService.ts. Another player's card is never in here before the end. */

export type OneRole = 'mafia' | 'informant' | 'brother' | 'detective' | 'pickpocket' | 'intriguer' | 'drunk' | 'insomniac' | 'hunter' | 'jester' | 'citizen';
export type OneStep = 'mafia' | 'informant' | 'brother' | 'detective' | 'pickpocket' | 'intriguer' | 'drunk' | 'insomniac';
export type OneStatus = 'lobby' | 'play' | 'results';
export type OnePhase = 'deal' | 'night' | 'day' | 'vote' | 'reveal' | 'death' | 'results';
export type RoleCounts = Partial<Record<OneRole, number>>;
export interface OneSettings { rolesMode: 'auto' | 'manual'; roles: RoleCounts; day: number; step: number; ai: boolean; narrate: boolean }

export type OneInfo =
  | { k: 'start'; role: OneRole }
  | { k: 'mafia'; mates: string[] }
  | { k: 'lone'; idx: number; role: OneRole }
  | { k: 'informant'; mafia: string[] }
  | { k: 'brother'; mates: string[] }
  | { k: 'det-player'; id: string; role: OneRole }
  | { k: 'det-mid'; seen: Array<{ idx: number; role: OneRole }> }
  | { k: 'pick'; id: string; role: OneRole }
  | { k: 'insomnia'; role: OneRole; changed: boolean };

export type OneChron = (
  | { k: 'mafia'; by: string[]; idx?: number; role?: OneRole }
  | { k: 'informant'; by: string; saw: string[] }
  | { k: 'brother'; by: string[] }
  | { k: 'detective'; by: string; player?: string; mid?: number[]; saw: OneRole[]; auto?: boolean }
  | { k: 'pickpocket'; by: string; target: string; took: OneRole; gave: OneRole; auto?: boolean }
  | { k: 'intriguer'; by: string; a?: string; b?: string; skipped?: boolean }
  | { k: 'drunk'; by: string; idx: number; took: OneRole; gave: OneRole; auto?: boolean }
  | { k: 'insomniac'; by: string; role: OneRole; changed: boolean }
) & { after: { seats: Record<string, OneRole>; mid: OneRole[] } };

export type OneAct = 'lone' | 'detective' | 'pickpocket' | 'intriguer' | 'drunk';

export interface OneFinal {
  start: Record<string, OneRole>; end: Record<string, OneRole>; midStart: OneRole[]; midEnd: OneRole[];
  chron: OneChron[]; votes: Array<{ from: string; to: string }>; counts: Record<string, number>;
  dead: string[]; shots: Array<{ hunter: string; target: string }>;
  verdict: { town: boolean; mafia: boolean; jester: boolean; winners: string[] };
  story: { state: 'off' | 'pending' | 'ready' | 'failed'; text: string | null };
}

export interface OneState {
  id: string; code: string; status: OneStatus; hostId: string; maxPlayers: number; settings: OneSettings;
  phase: OnePhase; left: number;
  /** Day: everybody is ready and the vote opens in this many ms. */
  voteIn: number | null;
  step: number; stepRole: OneStep | null; steps: number;
  /** This game's night steps, in order: only the roles in the set. */
  stepList: OneStep[];
  roles: RoleCounts; rolesIssue: string | null; preset: RoleCounts; aiAvailable: boolean;
  players: Array<{ userId: string; nickname: string; bot?: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null; voted: boolean; ready: boolean }>;
  me: { playing: boolean; notes: Array<{ s: number; i: OneInfo }>; act: { kind: OneAct; done: boolean } | null; vote: string | null; ready: boolean };
  reveal: null | { votes: Array<{ from: string; to: string }>; counts: Record<string, number>; dead: Array<{ id: string; role: OneRole; hunterOf: string | null }>; none: boolean; verdict: { sides: Array<'town' | 'mafia' | 'informant' | 'jester'>; winners: string[] } | null };
  final: OneFinal | null;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  serverNow: number; engine: number;
  amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface OneListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: OneStatus }
export interface OneWatchItem extends OneListItem { spectatorCount: number }
