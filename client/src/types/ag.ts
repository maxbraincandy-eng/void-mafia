export type AgStatus = 'lobby' | 'play' | 'results';
export type AgPhase = 'roles' | 'pitch' | 'bid' | 'sold' | 'assign' | 'ready' | 'work' | 'share' | 'report' | 'penalty' | 'revolt' | 'swap'
  | 'intro' | 'speak' | 'vote' | 'verdict' | 'season' | 'seal' | 'thanks' | 'results' | 'event' | 'aftermath';
export type AgEventKind = 'king' | 'hail' | 'fox' | 'fire';
export interface AgHappening {
  kind: AgEventKind; seed: number; elapsed: number; arriveAt: number; window: number;
  teams: Array<{ estate: number; count: number; goal: number }>; mine: number; bowed: boolean;
  result: null | Array<{ estate: number; ok: boolean; points: number }>;
}
export type AgWorkKind = 'milk' | 'hoe' | 'grape';
export type AgTrick = 'wasps' | 'goat' | 'fog';
export type AgChallengeType = 'shairoba' | 'toast' | 'excuse' | 'animal';
export interface AgSettings { seasons: number; theft: boolean; challenges: AgChallengeType[]; rebellion: boolean; estates: 2 | 3; events: boolean; testRole: 'any' | 'lord' | 'peasant' }
export interface AgPhrase { id: string; text: string }

export interface AgPlayer {
  userId: string; nickname: string; bot: boolean; connected: boolean; left: boolean; account: boolean; avatar: string; avatarUrl: string | null; frame: string | null;
  dozing: boolean; marked: boolean; trick: AgTrick | null; ready: boolean;
}
export interface AgEstate {
  id: number; lord: string; peasants: string[]; harvest: number; score: number; gold: number; seasonBarn: number; discontent: number | null; foreman: string | null; swapped: boolean; room: boolean;
}
export interface AgWork {
  units: number; taps: number; stunned: number; kicks: number; dozing: boolean; flash: string | null;
  trick: null | { kind: AgTrick; left: number; shoo: number };
  grid: boolean[]; elapsed: number; stones: number[]; hit: number[];
}
export interface AgState {
  id: string; code: string; status: AgStatus; hostId: string; maxPlayers: number; settings: AgSettings;
  phase: AgPhase; left: number; total: number; step: number; season: number; seasons: number; work: AgWorkKind | null;
  estates: AgEstate[]; quota: number | null; players: AgPlayer[];
  auction: null | { lot: string | null; at: number; total: number; bid: number; bidder: number | null; passed: boolean; last: { peasant: string; estate: number; price: number } | null };
  ranking: Array<{ id: string; units: number | null }>;
  stones: number[];
  whim: string | null;
  feed: Array<{ n: number; kind: string; text: string; clip?: string; to?: string }>;
  /** A bot at the table: a test game, nothing paid or counted. */
  test: boolean;
  /** A private room: no coin, nothing counted. */
  noCoin?: boolean;
  say: null | { n: number; who: string; text: string };
  event: AgHappening | null;
  penalty: null | { kind: 'search' | 'revolt'; lord: string; peasant: string | null; estate: number; options: Array<{ i: number; text: string }>; chosen: string | null };
  stage: null | {
    type: AgChallengeType; speakers: string[]; speaker: string | null; words: string[]; theme: string | null; hint: string | null; animal: string | null; options: string[];
    voted: number; voters: number; myVote: string | null; canVoteFor: string[];
    result: null | { winners: string[]; passed: boolean; tally: Record<string, number>; bonus: Array<{ estate: number; points: number }> };
  };
  summary: null | { barns: Array<{ estate: number; gained: number }>; tasks: Array<{ who: string; task: string; ok: boolean }>; dozed: string[]; caught: string[] };
  thanks: null | { who: string | null; lords: string[] };
  seals: Record<string, string> | null;
  catching: null | { options: Array<{ id: number; text: string }>; wait: number };
  me: {
    playing: boolean; role: 'lord' | 'peasant' | null; estate: number | null;
    trait: null | { id: string; name: string; effect: string };
    sack: number; purse: number; share: number | null; ready: boolean;
    task: null | { text: string; claimed: boolean; caught: boolean };
    work: AgWork | null; made: number;
    shout: null | { n: number; from: string; id: string; text: string; replied: boolean; ago: number; replies: AgPhrase[] };
    shouts: AgPhrase[]; shoutWait: number; trickWait: number; whimWait: number;
    searched: null | { peasant: string; caught: boolean; found: number }; trusted: boolean;
    bribes: Array<{ peasant: string; amount: number; status: 'offer' | 'yes' | 'no' }>;
    bribe: null | { amount: number; status: 'offer' | 'yes' | 'no' };
    revolt: null | { vote: boolean | null };
    sealChoices: Array<{ id: string; produced: number; sack: number; caught: number; dozes: number }>;
    sealed: string | null;
  };
  final: null | {
    winners: number[]; aborted: boolean; sealNote: string | null; cunning: string | null;
    people: Array<{ id: string; name: string; estate: number | null; lord: boolean; produced: number; earned: number; sack: number; trait: string | null; caught: number; dozes: number }>;
  };
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null; seatsFree: number; serverNow: number; engine: number;
  amSpectator: boolean; amWaiting?: boolean; canModerate: boolean; myUserId: string;
}
export interface AgListItem { id: string; code: string; hostName: string; playerCount: number; bots?: number; maxPlayers: number; status: AgStatus; seasons: number }
export interface AgWatchItem extends AgListItem { spectatorCount: number }
export interface AgRank { userId: string; name: string; avatar: string; avatarUrl: string | null; value: number; of: number }
export interface AgRankings { lords: AgRank[]; sly: AgRank[]; sleepy: AgRank[] }
