/** მაფიის აუქციონი: what the server sends. Mirrors services/aucService.ts. Nobody's strength, and no team's sum, is ever in here. */

export type AucStatus = 'lobby' | 'play' | 'results';
export type AucPhase = 'intro' | 'auction' | 'handout' | 'reveal' | 'vote' | 'results';

export type AucMode = 'open' | 'sealed';
export interface AucSettings {
  mode: AucMode; market: 'all' | 'scarce'; extra: 0 | 2 | 4 | 6; mystery: 'none' | 'few' | 'many';
  coins: 10 | 20 | 30; teamSize: 2 | 3 | 4 | 5; speed: 'fast' | 'normal' | 'slow'; reveal: 'places' | 'winner' | 'all';
  steal: boolean; veto: boolean; leftover: boolean; fate: boolean;
  potato: boolean; hot: 'off' | 'some' | 'many'; ally: boolean; gift: boolean; timeout: boolean; people: boolean;
}

export interface AucTeam { captain: string; captainName: string; coins: number; places: number; size: number; left: boolean; stole: boolean; vetoed: boolean; allied: boolean; gifted: boolean; paused: boolean; members: Array<{ id: string; name: string; price: number; stolen?: boolean; shared?: boolean; gift?: boolean }> }

export interface AucState {
  id: string; code: string; status: AucStatus; hostId: string; maxPlayers: number;
  settings: AucSettings;
  phase: AucPhase; left: number;
  teams: AucTeam[];
  lot: { id: string; name: string; mystery: boolean; price: number; leader: string | null; leaderName: string | null; number: number; fresh: boolean; passed: string[]; total: number; sealedBy: string[]; market: AucMarketStat | null; hot: boolean; potato: boolean; ally: { a: string; aName: string; b: string; bName: string } | null } | null;
  lastSale: { name: string; captain: string | null; captainName: string | null; price: number; vetoedByName: string | null; bids: Array<{ captainName: string; amount: number }> | null; record: boolean; allyName: string | null; giftByName: string | null } | null;
  poolSize: number; shown: number; lotsLeft: number;
  handedOut: Array<{ name: string; captainName: string }>;
  news: { id: number; kind: 'steal' | 'veto' | 'gift' | 'timeout' | 'ally' | 'allyno'; byName: string; victimName: string | null; name: string; cost: number | null } | null;
  allyOffer: { from: string; fromName: string; to: string; toName: string; left: number } | null;
  me: {
    captain: boolean; canBid: boolean; canPass: boolean; passed: boolean; maxBid: number; minBid: number; coins: number; places: number;
    sealed: number | null; canVeto: boolean; canSteal: boolean;
    stealTargets: Array<{ victim: string; victimName: string; lot: string; name: string; cost: number; ok: boolean }>;
    partner: { id: string; name: string } | null;
    canAlly: boolean; allyTargets: Array<{ id: string; name: string }>;
    canGift: boolean; giftTargets: Array<{ id: string; name: string }>;
    canTimeout: boolean;
  };
  vote: null | { round: 1 | 2; candidates: string[]; voted: number; total: number; mine: string | null; canVote: boolean };
  final: null | {
    rounds: Array<{ counts: Record<string, number> }> | null; draw: boolean;
    teams: Array<{ captain: string; captainName: string; place: number; spent: number; left: number; bonus: number | null; power: number | null; members: Array<{ name: string; price: number; stolen?: boolean; shared?: boolean; fate?: 'up' | 'down'; potato?: 'gold' | 'burnt' }> }>;
    winners: string[];
  };
  players: Array<{ userId: string; nickname: string; bot?: boolean; connected: boolean; left: boolean; avatar: string; avatarUrl: string | null; frame: string | null }>;
  spectators: Array<{ userId: string; nickname: string; avatar: string; avatarUrl: string | null; frame: string | null }>;
  startBlock: string | null;
  /** How many seats a watcher could take (see VgSeatBar). */
  seatsFree?: number;
  serverNow: number; engine: number; coins: number; teamSize: number; stealFee: number; giftFee: number; timeoutSecs: number;
  amWaiting?: boolean; amSpectator: boolean; canModerate: boolean; myUserId: string;
}

export interface AucListItem { id: string; code: string; hostName: string; playerCount: number; maxPlayers: number; status: AucStatus }
export interface AucWatchItem extends AucListItem { spectatorCount: number }

export interface AucBoardRow { rank: number; userId: string; username: string; avatar: string; avatarUrl: string | null; matches: number; wins: number; beaten: number; spent: number }
export interface AucRecent {
  at: number; winners: string[]; mode?: string;
  teams: Array<{ captain: string; place: number; spent: number; members: Array<{ name: string; price: number }> }>;
  dearest: { name: string; price: number; captain: string } | null;
}
export interface AucBoard { rows: AucBoardRow[]; me: AucBoardRow | null; seasonKey: string; recent: AucRecent[] }

/** The owner's view of the list (the only place a strength is ever shown). */
export interface AucPoolEntry { name: string; strength: number }
export interface AucImportResult { added: number; updated: number; removed: number; duplicates: string[]; skipped: string[]; total: number }

/** 📊 What the room has paid for a player over all matches. */
export interface AucMarketStat { count: number; avg: number; max: number }
export interface AucMarketRow extends AucMarketStat { name: string; last: number }

/** 💬 One line said in the room. */
export interface AucChatLine { n: number; u: string; name: string; text: string; watcher: boolean; at: number }
