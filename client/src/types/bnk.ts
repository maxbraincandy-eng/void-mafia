/** ბუნკერი: what the server sends. Mirrors services/bnkService.ts. Another player's card is never in here unless it was revealed (or they are out). */

export type BnkCat = 'prof' | 'bio' | 'health' | 'hobby' | 'phobia' | 'bag' | 'fact';
export type BnkSpecial = 'swap_card' | 'force_reveal' | 'random_reveal' | 'immunity' | 'swap_health' | 'double_vote' | 'cancel_vote' | 'veto' | 'peek' | 'fresh_start' | 'exchange';
export type BnkStatus = 'lobby' | 'play' | 'results';
export type BnkPhase = 'setup' | 'intro' | 'reveal' | 'speech' | 'discussion' | 'vote' | 'defense' | 'revote' | 'outcome' | 'last' | 'ending' | 'results';
export interface BnkSettings { rounds: number | null; speech: number | null; discussion: number | null; special: boolean; narrate: boolean; hideOwn: boolean }
export interface BnkScenario { title: string; description: string; outside: string; years: number; bunker: { size: string; supplies: string; facilities: string[]; problem: string } }
export interface BnkVotes { votes: Array<{ from: string; to: string }>; counts: Record<string, number> }
export type BnkVerdict = 'survived' | 'partly' | 'failed';

export interface BnkPlayer {
  userId: string; nickname: string; bot?: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  alive: boolean; outRound: number | null; shown: Array<{ cat: BnkCat; text: string }>; picked: boolean; voted: boolean; ready: boolean;
}

export interface BnkState {
  id: string; code: string; status: BnkStatus; hostId: string; maxPlayers: number; settings: BnkSettings;
  resolved: { speech1: number; speech: number; discussion: number; rounds: number; schedule: number[]; cap: number; roundsMin: number; roundsMax: number };
  phase: BnkPhase; left: number;
  round: number; rounds: number; extra: number; quota: number; cap: number; aliveCount: number;
  scenario: BnkScenario | null;
  aiAvailable: boolean;
  players: BnkPlayer[];
  speaker: { id: string; kind: 'speech' | 'defense' | 'last'; index: number; total: number } | null;
  /** Who speaks after the current speaker (a person who is here): his phone gets its voice line ready. */
  nextSpeaker: string | null;
  /** The speaker whose voice line is being mended: the table is told. */
  voiceTrouble: string | null;
  me: {
    playing: boolean; alive: boolean;
    cards: Array<{ cat: BnkCat; text: string; shown: boolean }>;
    special: { kind: BnkSpecial; used: boolean } | null;
    intel: Array<{ target: string; cat: BnkCat; text: string; round: number }>;
    vote: string | null; ready: boolean; mustPick: boolean;
    flags: { immune: boolean; double: boolean };
  };
  tie: null | { tied: string[]; slots: number };
  tally: null | { first: BnkVotes | null; second: BnkVotes | null };
  outcome: null | { kind: 'out' | 'none' | 'cancel' | 'random' | 'carry'; out: string[]; carried: number; tied: string[] };
  roundFlags: { cancelled: boolean };
  log: Array<{ n: number; text: string }>;
  final: null | {
    survivors: string[]; eliminated: Array<{ id: string; round: number }>; cards: Record<string, Array<{ cat: BnkCat; text: string }>>; scenario: BnkScenario;
    epilogue: { text: string; verdict: BnkVerdict; verdictWord: string; lines: Record<string, string>; source: 'ai' | 'rules' };
  };
  ending: null | { survivors: string[] };
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number;
  amWaiting?: boolean; amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface BnkListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: BnkStatus }
export interface BnkWatchItem extends BnkListItem { spectatorCount: number }
