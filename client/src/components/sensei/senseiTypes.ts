/**
 * სენსეის კუჭები — the shapes of things.
 *
 * Everything is measured in pixels of a 32-pixel tile, y growing downwards, and positions are the
 * top-left corner of a box. A level is a grid of tiles and a list of things standing on it.
 */

export const TS = 32;
export const LEVEL_H = 16;

/** What a tile is made of. The numbers are what a level stores. */
export const Tile = {
  EMPTY: 0,
  SOLID: 1,
  ONEWAY: 2,     // a platform that can be jumped up through and stood on
  SPIKES: 3,     // forks: they hurt
  SOUP: 4,       // boiling soup: it kills
  DOUGH: 5,      // a soft block: a head from below, a dash or a spin breaks it
  CRUMBLE: 6,    // holds for half a second, then falls
} as const;
export type TileId = typeof Tile[keyof typeof Tile];

export type ThemeId = 'village' | 'mountains' | 'temple' | 'underground' | 'castle' | 'carnival' | 'lagoon' | 'moonlit';
/** The five worlds of the story. */
export const THEMES: ThemeId[] = ['village', 'mountains', 'temple', 'underground', 'castle'];
/** The two bright worlds after it: the fair, and the lagoon (its last stage is by moonlight, see `buildLevel`). */
export const BONUS_THEMES: ThemeId[] = ['carnival', 'lagoon'];

export type BossId = 'soup' | 'guardian' | 'dough' | 'chef' | 'naz';

/**
 * Who a phone is playing. Sensei eats the kuchebi; Yavela, in a level played by two, takes the medals.
 * Everything else — how he runs, jumps, is hurt — is the same for both, so the rules are written once.
 */
export type Role = 'sensei' | 'yavela';

export type SpawnType =
  | 'kuchi' | 'gold' | 'walker' | 'hopper' | 'flyer' | 'thief' | 'shooter'
  | 'checkpoint' | 'secret' | 'spring' | 'mover' | 'sign' | 'body'
  /** A friend standing by the way (skin 0: Toko, skin 1: Mazana): scenery that says something when he comes near, like a sign. */
  | 'npc'
  /** Scenery only: a shop front the stage begins at. It is drawn, and nothing in the game can touch it. */
  | 'shop';

/** Something placed in a level. x, y and the sizes are in tiles. */
export interface Spawn {
  id: number;
  type: SpawnType;
  x: number;
  y: number;
  w?: number;
  h?: number;
  /** What a block or a creature is dressed as. */
  skin?: number;
  /** A mover's range in tiles, or the contents of a block. */
  range?: number;
  text?: string;
  /**
   * Which cluster of kuchebi this one belongs to (a row, an arc over a gap): clusters count up through the
   * level. Played alone it means nothing; played by two, the even ones are Sensei's to eat and the odd ones
   * are Yavela's medals, so each of them has something to fetch from every stretch of the way.
   */
  grp?: number;
}

export interface Level {
  id: string;
  world: number;
  stage: number;
  name: string;
  theme: ThemeId;
  w: number;
  h: number;
  tiles: Uint8Array;
  start: { x: number; y: number };
  exit: { x: number; y: number } | null;
  spawns: Spawn[];
  boss: BossId | null;
  /** For a boss: the walls the camera may not leave. */
  arena: { x0: number; x1: number } | null;
  /** What each dough block hides: tile index → 'kuchi' | 'gold'. */
  hidden: Record<number, 'kuchi' | 'gold'>;
  /** Total kuchi (and gold) available, to say "7 of 40" when it is over. */
  kuchiTotal: number;
  secretTotal: number;
}

/**
 * A small seeded generator (mulberry32) over anything that carries a `seed`: the same level played
 * the same way plays out the same way twice, which is what lets a test say what will happen.
 */
export function rnd(s: { seed: number }): number {
  s.seed = (s.seed + 0x6D2B79F5) | 0;
  let t = s.seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export type Cause = 'enemy' | 'hatless' | 'spikes' | 'soup' | 'pit' | 'boss' | 'thief' | 'falling';

export type EnemyKind = 'walker' | 'hopper' | 'flyer' | 'thief' | 'shooter';

export interface Input { left: boolean; right: boolean; jump: boolean; dash: boolean; spin: boolean; down: boolean }
export const noInput = (): Input => ({ left: false, right: false, jump: false, dash: false, spin: false, down: false });

export interface Abilities { double: boolean; glide: boolean; dash: boolean; spin: boolean }

/** Things that happened this step, handed out once — to the sound, the particles and the speech. */
export type GameEvent =
  | { type: 'jump'; x: number; y: number }
  | { type: 'double'; x: number; y: number }
  | { type: 'land'; x: number; y: number; hard: boolean }
  | { type: 'eat'; x: number; y: number; gold: boolean; id: number }
  | { type: 'stomp'; x: number; y: number; kind: EnemyKind | BossId }
  | { type: 'enemyDie'; x: number; y: number; kind: EnemyKind }
  | { type: 'capOff'; x: number; y: number }
  | { type: 'capBack'; x: number; y: number }
  | { type: 'dash'; x: number; y: number }
  | { type: 'spin'; x: number; y: number }
  | { type: 'glide'; x: number; y: number }
  | { type: 'checkpoint'; x: number; y: number }
  | { type: 'secret'; x: number; y: number }
  | { type: 'break'; x: number; y: number }
  | { type: 'spring'; x: number; y: number }
  | { type: 'steal'; x: number; y: number; amount: number }
  | { type: 'recover'; x: number; y: number; amount: number }
  | { type: 'unlock'; ability: keyof Abilities }
  | { type: 'bossIntro'; boss: BossId }
  | { type: 'bossHit'; boss: BossId; x: number; y: number; hp: number }
  | { type: 'bossPhase'; boss: BossId; phase: number }
  | { type: 'bossDie'; boss: BossId; x: number; y: number }
  /** A boss shouts something that has to be seen across the screen (see `SHOUTS` in senseiText.ts). */
  | { type: 'bossShout'; boss: BossId; x: number; y: number }
  | { type: 'shot'; x: number; y: number }
  | { type: 'quake'; x: number; y: number }
  | { type: 'die'; cause: Cause }
  /** He is at the door and it is shut: `boss` is the one he has to beat first (null: there is none, and it is simply not open yet). */
  | { type: 'doorShut'; x: number; y: number; boss: BossId | null }
  | { type: 'levelDone' };
