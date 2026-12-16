/**
 * სენსეის კუჭები — fifteen levels, built, not drawn.
 *
 * Eleven of them are assembled from short pieces (a run of floor, a gap, forks, a lake of soup, a
 * bridge that crumbles, a platform that carries) laid one after another by a seeded generator, so a
 * level is always the same level and never has to be stored. The other four are the boss arenas,
 * which are drawn by hand because the bosses are written to fit them.
 *
 * Every piece is made to be crossed by a man who can jump two tiles up and three across (that is
 * all he can do before he has eaten anything), and `analyzeLevel` proves it for each level by
 * walking the same grid with the same limits. A table below says how far he can really jump, and
 * the test file checks that table against the real engine, so the two cannot drift apart.
 */

import { Tile, LEVEL_H, THEMES, BONUS_THEMES, rnd, type Level, type Spawn, type SpawnType, type BossId, type EnemyKind, type ThemeId } from './senseiTypes.js';
import { ALL_WORLDS, HELP, EASTER, SHOP_SIGN, NPC_LINES } from './senseiText.js';

/** The story: five worlds. The server's rooms for two know only these, and so does the ending. */
export const WORLD_COUNT = 5;
export const STAGE_COUNT = 3;
export const LEVEL_COUNT = WORLD_COUNT * STAGE_COUNT;
/** Two more, bright ones, that open when the story is over: the fair and the lagoon. */
export const BONUS_WORLD_COUNT = 2;
export const TOTAL_WORLDS = WORLD_COUNT + BONUS_WORLD_COUNT;
/** Every level there is, story and bonus: 21. */
export const TOTAL_LEVELS = TOTAL_WORLDS * STAGE_COUNT;

/** Which theme a level is painted in. The lagoon's last stage is the same shore by night. */
export function themeOf(world: number, stage: number): ThemeId {
  if (world <= WORLD_COUNT) return THEMES[world - 1]!;
  if (world === TOTAL_WORLDS && stage === STAGE_COUNT) return 'moonlit';
  return BONUS_THEMES[world - WORLD_COUNT - 1]!;
}

export const levelId = (world: number, stage: number) => `${world}-${stage}`;
/** 0 for 1-1 … 14 for 5-3. */
export const levelIndex = (world: number, stage: number) => (world - 1) * STAGE_COUNT + (stage - 1);
export const levelAt = (index: number) => ({ world: Math.floor(index / STAGE_COUNT) + 1, stage: (index % STAGE_COUNT) + 1 });

/** Which boss waits at the end of a world (the first world has none: it ends in a feast). */
export const BOSS_OF_WORLD: Record<number, BossId | undefined> = { 2: 'soup', 3: 'guardian', 4: 'dough', 5: 'chef', 7: 'naz' };

const H = LEVEL_H;
const BASE = 13;

type Foe = EnemyKind;
type Seg = 'run' | 'foeRun' | 'gap' | 'step' | 'spikes' | 'soup' | 'platforms' | 'crumble' | 'mover' | 'blocks' | 'spring' | 'nook' | 'stairs' | 'shape' | 'bouncy' | 'chat';

// ── The builder ────────────────────────────────────────────────────────────────

class Builder {
  readonly cap: number;
  readonly tiles: Uint8Array;
  readonly spawns: Spawn[] = [];
  readonly hidden: Array<{ x: number; y: number; kind: 'kuchi' | 'gold' }> = [];
  x = 0;
  gy = BASE;
  private nextId = 1;
  private readonly seed: { seed: number };

  constructor(cap: number, key: string, readonly skin: number, readonly dens: number) {
    this.cap = cap;
    this.tiles = new Uint8Array(cap * H);
    let h = 2166136261;
    for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
    this.seed = { seed: h | 0 };
  }

  r() { return rnd(this.seed); }
  ri(a: number, b: number) { return a + Math.floor(this.r() * (b - a + 1)); }
  chance(p: number) { return this.r() < p; }
  pick<T>(items: Array<[T, number]>): T {
    const total = items.reduce((s, [, w]) => s + w, 0);
    let v = this.r() * total;
    for (const [item, w] of items) { v -= w; if (v <= 0) return item; }
    return items[items.length - 1]![0];
  }

  set(x: number, y: number, t: number) { if (x >= 0 && x < this.cap && y >= 0 && y < H) this.tiles[y * this.cap + x] = t; }
  private grp = -1;
  private lastFood: { x: number; y: number } | null = null;
  add(type: SpawnType, x: number, y: number, extra: Partial<Spawn> = {}): Spawn {
    const s: Spawn = { id: this.nextId++, type, x, y, ...extra };
    if (type === 'kuchi' || type === 'gold') {
      // A kuchi beside the last one is in its cluster (a row, an arc over a gap); one that is not begins the next.
      const last = this.lastFood;
      if (!last || Math.abs(x - last.x) > 1 || Math.abs(y - last.y) > 1) this.grp++;
      this.lastFood = { x, y };
      s.grp = this.grp;
    }
    this.spawns.push(s);
    return s;
  }
  ground(x0: number, x1: number, row = this.gy) { for (let x = x0; x < x1; x++) for (let y = row; y < H; y++) this.set(x, y, Tile.SOLID); }

  // ── pieces ──

  /** Floor, and whatever stands on it. */
  run(n: number, o: { foe?: Foe; flag?: boolean; sign?: string; kuchi?: number } = {}): void {
    const x0 = this.x, gy = this.gy;
    this.ground(x0, x0 + n);
    if (n >= 4 && this.chance(o.kuchi ?? this.dens)) {
      const cnt = Math.min(n - 2, this.ri(3, 6));
      const start = x0 + 1 + this.ri(0, n - 2 - cnt);
      const lift = this.chance(0.35) ? 2 : 1;
      for (let i = 0; i < cnt; i++) this.add('kuchi', start + i, gy - lift);
    }
    if (o.sign) this.add('sign', x0 + 1, gy - 1, { text: o.sign });
    if (o.flag) this.add('checkpoint', x0 + (n >> 1), gy - 1);
    if (o.foe) this.foe(o.foe, x0, n);
    this.x += n;
  }

  foe(kind: Foe, x0: number, n: number): void {
    const gy = this.gy, mid = x0 + (n >> 1);
    switch (kind) {
      case 'walker': this.add('walker', mid, gy - 1, { skin: this.skin }); break;
      case 'hopper': this.add('hopper', mid, gy - 1, { skin: this.skin }); break;
      case 'shooter': this.add('shooter', x0 + n - 2, gy - 1, { skin: this.skin }); break;
      case 'flyer': this.add('flyer', mid, gy - 4, { skin: this.skin }); break;
      case 'thief': this.add('thief', mid, gy - 6, { skin: this.skin }); break;
    }
  }

  /** The kuchi that hang in the air over a jump. */
  private arc(x0: number, n: number): void {
    for (let i = 0; i < n + 2; i++) {
      const mid = i > 0 && i <= n;
      this.add('kuchi', x0 - 1 + i, this.gy - (mid ? 3 : 2));
    }
  }

  gap(n: number): void { this.arc(this.x, n); this.x += n; }

  soup(n: number): void {
    const x0 = this.x, gy = this.gy;
    for (let x = x0; x < x0 + n; x++) for (let y = gy; y < H; y++) this.set(x, y, Tile.SOUP);
    this.arc(x0, n);
    this.x += n;
  }

  spikes(n: number): void {
    const x0 = this.x, gy = this.gy;
    this.ground(x0, x0 + n);
    for (let i = 0; i < n; i++) this.set(x0 + i, gy - 1, Tile.SPIKES);
    this.arc(x0, n);
    this.x += n;
  }

  /** A string of platforms over a pit, wide enough to land on from a full jump, each one level with the last or a tile higher. */
  platformPit(count: number, wide: boolean): void {
    const gy = this.gy;
    let px = this.x, prev = gy;
    for (let i = 0; i < count; i++) {
      const gapW = this.ri(1, wide ? 2 : 1);
      const row = Math.max(gy - 2, prev + this.ri(-1, 0));
      px += gapW;
      const pw = this.chance(0.5) ? 5 : 4;
      for (let k = 0; k < pw; k++) this.set(px + k, row, Tile.ONEWAY);
      this.add('kuchi', px + (pw >> 1), row - 1);
      if (this.chance(0.4)) this.add('kuchi', px + (pw >> 1), row - 3);
      px += pw;
      prev = row;
    }
    px += this.ri(1, 2);
    this.x = px;
  }

  crumble(n: number): void {
    const x0 = this.x, gy = this.gy;
    for (let i = 0; i < n; i++) { this.set(x0 + i, gy, Tile.CRUMBLE); if (i % 2 === 0) this.add('kuchi', x0 + i, gy - 1); }
    this.x += n;
  }

  /** A pit with a platform that goes back and forth across it, one tile from each edge at both ends. */
  mover(range: number): void {
    const x0 = this.x, gy = this.gy;
    this.add('mover', x0 + 1, gy, { w: 3, range });
    for (let i = 0; i < 3; i++) this.add('kuchi', x0 + 2 + i * 2, gy - 3);
    this.x += range + 5;
  }

  /** Soft blocks at head height; knocked from below, some of them let a kuchi out, and one of them gold. */
  blocks(n: number, gold: boolean): void {
    const x0 = this.x, gy = this.gy;
    this.run(n + 4, { kuchi: 0.3 });
    for (let i = 0; i < n; i++) {
      const x = x0 + 2 + i;
      this.set(x, gy - 3, Tile.DOUGH);
      if (gold && i === (n >> 1)) this.hidden.push({ x, y: gy - 3, kind: 'gold' });
      else if (this.chance(0.55)) this.hidden.push({ x, y: gy - 3, kind: 'kuchi' });
    }
  }

  /** A spring that throws a man onto a ledge five tiles up, where there is gold and a hidden place. */
  springBonus(friend?: 'mazana' | 'toko'): void {
    const x0 = this.x, gy = this.gy;
    this.run(10, { kuchi: 0 });
    this.add('spring', x0 + 1, gy - 1);
    // a friend stands by it: Toko with his rod, who says he will throw you to the sky with it
    if (friend) this.add('npc', x0 + 2, gy - 1, { skin: friend === 'toko' ? 0 : 1, text: NPC_LINES[friend][0]! });
    for (let i = 4; i <= 7; i++) this.set(x0 + i, gy - 5, Tile.ONEWAY);
    this.add('gold', x0 + 5, gy - 6);
    this.add('kuchi', x0 + 4, gy - 6);
    this.add('kuchi', x0 + 6, gy - 6);
    this.add('kuchi', x0 + 7, gy - 6);
    this.add('secret', x0 + 4, gy - 8, { w: 4, h: 4 });
  }

  /** A low room in the floor of a hill, shut with a door of soft dough: a dash opens it. */
  nook(): void {
    const x0 = this.x, gy = this.gy;
    this.ground(x0, x0 + 10);
    for (let i = 1; i <= 7; i++) this.set(x0 + i, gy - 2, Tile.SOLID);
    this.set(x0 + 1, gy - 1, Tile.DOUGH);
    this.set(x0 + 7, gy - 1, Tile.SOLID);
    this.add('gold', x0 + 4, gy - 1);
    for (const i of [2, 3, 5, 6]) this.add('kuchi', x0 + i, gy - 1);
    this.add('secret', x0 + 2, gy - 1, { w: 5, h: 1 });
    this.add('sign', x0 + 3, gy - 1, { text: EASTER.secretRoom });
    this.x += 10;
  }

  // ── the bright worlds ──

  /** What a friend by the way says: they take turns through the lines they have. */
  private npcN = 0;
  npc(who: 'mazana' | 'toko', x: number, y: number): void {
    const lines = NPC_LINES[who];
    this.add('npc', x, y, { skin: who === 'toko' ? 0 : 1, text: lines[this.npcN++ % lines.length] });
  }

  /** A floor with a picture hung over it in kuchebi: a heart with a gold one in it, a smile, or a wave. */
  shape(kind: 'heart' | 'smile' | 'wave'): void {
    const x0 = this.x, gy = this.gy;
    this.run(10, { kuchi: 0 });
    const rows: Record<typeof kind, number[][]> = {
      // row 3 (highest), row 2, row 1 (lowest) — columns from the left
      heart: [[1, 2, 4, 5], [0, 1, 2, 3, 4, 5, 6], [2, 3, 4]],
      smile: [[1, 5], [0, 6], [1, 2, 3, 4, 5]],
      wave: [[0, 4, 8], [1, 3, 5, 7], [2, 6]],
    };
    const pic = rows[kind];
    for (let r = 0; r < 3; r++) for (const col of pic[r]!) {
      const gold = kind === 'heart' && r === 1 && col === 3;
      this.add(gold ? 'gold' : 'kuchi', x0 + 1 + col, gy - (3 - r));
    }
  }

  /** Three springs in a row on one floor, and over each a little platform with something on it: bouncing is the point. */
  bouncy(): void {
    const x0 = this.x, gy = this.gy;
    this.run(15, { kuchi: 0 });
    for (const sx of [1, 6, 11]) this.add('spring', x0 + sx, gy - 1);
    for (const [a, z] of [[2, 4], [7, 9], [12, 14]] as const) {
      for (let x = a; x <= z; x++) this.set(x0 + x, gy - 5, Tile.ONEWAY);
      this.add('kuchi', x0 + a, gy - 6); this.add('kuchi', x0 + a + 1, gy - 6); this.add('kuchi', x0 + z, gy - 6);
    }
  }

  /** Up (or down) in steps two tiles high. */
  stairs(up: boolean, count: number): void {
    for (let i = 0; i < count; i++) {
      const next = this.gy + (up ? -2 : 2);
      if (next < 8 || next > BASE) break;
      this.gy = next;
      this.run(4, { kuchi: 0.8 });
    }
  }

  step(dy: number): void {
    const next = this.gy + dy;
    if (next >= 9 && next <= BASE) this.gy = next;
  }
}

// ── What each level is made of ─────────────────────────────────────────────────

interface Cfg {
  length: number;
  gapMax: number;
  foes: Foe[];
  dens: number;
  /** What the level is about: each of these is laid somewhere along it, in a shuffled order. */
  must: Seg[];
  /** What fills the rest. */
  bag: Array<[Seg, number]>;
  flagEvery: number;
  /** What the signs say at the start. */
  signs: string[];
  /** Feast: lots of thieves around a table. */
  feast?: boolean;
  /** A friend who stands at the start and by the way (the bright worlds): Mazana in the kitchen, Toko on the pier. */
  friend?: 'mazana' | 'toko';
}

const times = (n: number, seg: Seg): Seg[] => Array.from({ length: n }, () => seg);

const CONFIG: Array<Array<Cfg | null>> = [
  [
    { length: 75, gapMax: 2, foes: ['walker'], dens: 0.75, flagEvery: 46, signs: [HELP[1]!, HELP[2]!, HELP[0]!, HELP[3]!, HELP[5]!],
      must: ['blocks', 'spring', 'gap', 'gap', 'step'], bag: [['run', 2], ['gap', 2], ['step', 1], ['blocks', 1]] },
    { length: 115, gapMax: 2, foes: ['walker', 'hopper', 'thief'], dens: 0.75, flagEvery: 42, signs: [HELP[6]!, HELP[4]!],
      must: ['nook', 'blocks', 'platforms', 'platforms', 'gap', 'gap', 'step'], bag: [['run', 2], ['gap', 2], ['step', 1], ['platforms', 1], ['blocks', 1]] },
    { length: 78, gapMax: 2, foes: ['thief', 'walker'], dens: 1, flagEvery: 40, signs: [], feast: true,
      must: [...times(3, 'blocks'), 'spring', 'gap'], bag: [['run', 3], ['blocks', 2], ['step', 1]] },
  ],
  [
    { length: 137, gapMax: 3, foes: ['walker', 'hopper', 'flyer'], dens: 0.7, flagEvery: 40, signs: [],
      must: ['spring', 'nook', 'step', 'step', 'platforms', 'crumble', 'crumble', 'gap', 'gap'], bag: [['run', 2], ['gap', 2], ['step', 2], ['blocks', 1]] },
    { length: 139, gapMax: 3, foes: ['flyer', 'hopper', 'shooter'], dens: 0.7, flagEvery: 40, signs: [],
      must: ['nook', 'mover', 'mover', 'soup', 'soup', 'soup', 'platforms', 'crumble'], bag: [['run', 2], ['gap', 1], ['soup', 1], ['platforms', 1]] },
    null,
  ],
  [
    { length: 143, gapMax: 3, foes: ['walker', 'shooter', 'hopper'], dens: 0.65, flagEvery: 40, signs: [],
      must: ['spring', 'nook', 'spikes', 'spikes', 'spikes', 'platforms', 'crumble', 'crumble', 'gap'], bag: [['run', 2], ['spikes', 2], ['gap', 1], ['step', 1], ['blocks', 1]] },
    { length: 150, gapMax: 3, foes: ['hopper', 'flyer', 'thief', 'shooter'], dens: 0.65, flagEvery: 40, signs: [],
      must: ['nook', 'mover', 'crumble', 'crumble', 'spikes', 'spikes', 'spikes', 'platforms', 'spring'], bag: [['run', 2], ['spikes', 1], ['crumble', 1], ['platforms', 1]] },
    null,
  ],
  [
    { length: 150, gapMax: 3, foes: ['walker', 'hopper', 'flyer'], dens: 0.6, flagEvery: 38, signs: [],
      must: ['nook', 'spring', 'crumble', 'crumble', 'crumble', 'spikes', 'spikes', 'soup', 'step', 'step', 'gap'], bag: [['run', 2], ['crumble', 2], ['spikes', 1], ['gap', 1]] },
    { length: 167, gapMax: 3, foes: ['flyer', 'thief', 'shooter', 'hopper'], dens: 0.6, flagEvery: 38, signs: [],
      must: ['nook', 'mover', 'platforms', 'platforms', 'spikes', 'spikes', 'soup', 'soup', 'spring', 'crumble'], bag: [['run', 2], ['platforms', 2], ['crumble', 1], ['spikes', 1]] },
    null,
  ],
  [
    { length: 185, gapMax: 3, foes: ['walker', 'hopper', 'flyer', 'thief', 'shooter'], dens: 0.55, flagEvery: 36, signs: [],
      must: ['nook', 'spring', 'mover', 'spikes', 'spikes', 'soup', 'soup', 'platforms', 'crumble', 'crumble', 'gap', 'gap'], bag: [['run', 2], ['spikes', 1], ['soup', 1], ['crumble', 1], ['platforms', 1]] },
    { length: 192, gapMax: 3, foes: ['walker', 'hopper', 'flyer', 'thief', 'shooter'], dens: 0.55, flagEvery: 36, signs: [],
      must: ['nook', 'spring', 'stairs', 'spikes', 'spikes', 'soup', 'platforms', 'platforms', 'crumble', 'crumble'], bag: [['run', 2], ['spikes', 1], ['crumble', 1], ['platforms', 1], ['gap', 1]] },
    null,
  ],
];


/** The bright worlds. Easier on the feet than the last of the story, and busier to look at. */
const BONUS_CONFIG: Array<Array<Cfg | null>> = [
  [
    { length: 105, gapMax: 2, foes: ['shooter', 'shooter', 'walker', 'shooter', 'hopper'], dens: 0.8, flagEvery: 28, signs: [], friend: 'mazana',
      must: ['chat', 'spring', 'bouncy', 'shape', 'soup', 'soup', 'crumble', 'platforms', 'gap'], bag: [['run', 2], ['shape', 1], ['gap', 1], ['soup', 1], ['blocks', 1]] },
    { length: 100, gapMax: 2, foes: ['walker', 'hopper', 'flyer'], dens: 0.85, flagEvery: 28, signs: [], friend: 'mazana',
      must: ['shape', 'shape', 'bouncy', 'spring', 'blocks', 'platforms', 'crumble', 'mover', 'gap'], bag: [['run', 2], ['shape', 1], ['gap', 1], ['step', 1], ['blocks', 1]] },
    { length: 105, gapMax: 3, foes: ['hopper', 'flyer', 'thief', 'walker'], dens: 0.8, flagEvery: 28, signs: [], friend: 'mazana',
      must: ['bouncy', 'shape', 'nook', 'mover', 'platforms', 'crumble', 'spikes', 'soup', 'gap'], bag: [['run', 2], ['shape', 1], ['gap', 1], ['platforms', 1], ['crumble', 1]] },
  ],
  [
    { length: 110, gapMax: 3, foes: ['shooter', 'shooter', 'walker', 'flyer'], dens: 0.8, flagEvery: 28, signs: [], friend: 'toko',
      must: ['chat', 'spring', 'bouncy', 'shape', 'platforms', 'mover', 'soup', 'gap'], bag: [['run', 2], ['gap', 1], ['soup', 1], ['shape', 1], ['step', 1]] },
    { length: 115, gapMax: 3, foes: ['hopper', 'flyer', 'walker', 'shooter'], dens: 0.75, flagEvery: 28, signs: [], friend: 'toko',
      must: ['shape', 'mover', 'platforms', 'platforms', 'crumble', 'bouncy', 'spring', 'soup', 'nook'], bag: [['run', 2], ['platforms', 1], ['soup', 1], ['crumble', 1], ['shape', 1]] },
    null,
  ],
];

/** About how many tiles a piece takes, to know when a plan is long enough. */
const SPAN: Record<Seg, number> = { run: 6.5, foeRun: 8, gap: 9, step: 6, spikes: 9, soup: 9, platforms: 20, crumble: 12, mover: 16, blocks: 10, spring: 15, nook: 16, stairs: 30, shape: 12, bouncy: 18, chat: 10 };

// ── Assembling a level from pieces ─────────────────────────────────────────────

function generated(world: number, stage: number): Level {
  const cfg = (world <= WORLD_COUNT ? CONFIG[world - 1] : BONUS_CONFIG[world - WORLD_COUNT - 1])![stage - 1]!;
  const b = new Builder(cfg.length + 140, `sensei-${world}-${stage}`, world - 1, cfg.dens);

  // The plan: what must be there, somebody to stomp at least every forty tiles, and the bag for the rest, all shuffled.
  const plan: Seg[] = [...cfg.must, ...times(Math.max(3, Math.round(cfg.length / 40)), 'foeRun')];
  let span = plan.reduce((t, sg) => t + SPAN[sg], 0);
  while (span < cfg.length) { const sg = b.pick(cfg.bag); plan.push(sg); span += SPAN[sg]; }
  for (let i = plan.length - 1; i > 0; i--) { const j = b.ri(0, i); [plan[i], plan[j]] = [plan[j]!, plan[i]!]; }

  const foe = (n: number): Foe | undefined => (n >= 6 && b.chance(0.35) ? cfg.foes[b.ri(0, cfg.foes.length - 1)] : undefined);
  let foeTurn = 0;
  let lastFlag = 0;

  // He begins on a calm stretch, with the first signs on it.
  b.run(6);
  for (const text of cfg.signs) b.run(b.ri(6, 8), { sign: text });
  // a friend is there at the start, to say something silly
  if (cfg.friend) { const x0 = b.x; b.run(8, { kuchi: 0 }); b.npc(cfg.friend, x0 + 3, b.gy - 1); }

  // the bright worlds are about halfway to the hardest of the story, no more
  const hard = world > WORLD_COUNT ? 0.45 : levelIndex(world, stage) / (LEVEL_COUNT - 1);
  const air = cfg.foes.filter(f => f === 'flyer' || f === 'thief');
  const HAZARDS: Seg[] = ['gap', 'spikes', 'soup', 'platforms', 'crumble', 'mover'];
  for (const seg of plan) {
    switch (seg) {
      case 'run': { const n = b.ri(4, 9); b.run(n, { foe: foe(n) }); break; }
      case 'foeRun': b.run(b.ri(7, 9), { foe: cfg.foes[foeTurn++ % cfg.foes.length] }); break;
      case 'gap': b.run(3); b.gap(b.ri(2, cfg.gapMax)); b.run(3); break;
      case 'step': {
        const up = b.gy > 10 && b.chance(0.5);
        b.step(up ? -b.ri(1, 2) : b.ri(1, 2));
        const n = b.ri(4, 8);
        b.run(n, { foe: foe(n) });
        break;
      }
      case 'spikes': b.run(3); b.spikes(b.ri(1, 2)); b.run(3); break;
      case 'soup': b.run(3); b.soup(b.ri(2, 3)); b.run(3); break;
      case 'platforms': b.run(2); b.platformPit(b.ri(2, 4), hard > 0.3); b.run(3); break;
      case 'crumble': b.run(2); b.crumble(b.ri(4, 7)); b.run(3); break;
      case 'mover': b.run(2); b.mover(b.ri(4, 6)); b.run(3); break;
      case 'blocks': b.blocks(b.ri(2, 4), b.chance(0.6) || cfg.feast === true); break;
      case 'spring': b.run(2); b.springBonus(cfg.friend); b.run(2); break;
      case 'shape': b.run(2); b.shape(b.pick<'heart' | 'smile' | 'wave'>([['heart', 1], ['smile', 1], ['wave', 1]])); b.run(2); break;
      case 'bouncy': b.run(2); b.bouncy(); b.run(2); break;
      case 'chat': { const x0 = b.x; b.run(8, { kuchi: 0.4 }); if (cfg.friend) b.npc(cfg.friend, x0 + 3, b.gy - 1); break; }
      case 'nook': b.run(3); b.nook(); b.run(3); break;
      case 'stairs': {
        // Up a flight, along the top (with someone on it), and down again.
        if (b.gy >= BASE - 1) { b.stairs(true, b.ri(2, 3)); const n = b.ri(6, 8); b.run(n, { foe: foe(n) }); }
        b.stairs(false, 6);
        b.run(3);
        break;
      }
    }
    // something in the air above whatever came after a hazard, more often the further in he is
    if (air.length && HAZARDS.includes(seg) && b.chance(0.25 + 0.4 * hard)) b.foe(air[b.ri(0, air.length - 1)]!, b.x - 4, 4);
    // a flag every so often, on a floor of its own
    if (b.x - lastFlag >= cfg.flagEvery) { b.run(5, { flag: true }); lastFlag = b.x; }
  }

  // Back down to the ground, a stretch to breathe, and the door.
  if (b.gy !== BASE) b.stairs(false, 6);
  b.gy = Math.min(b.gy, BASE);
  b.run(4);
  const exitX = b.x + 3;
  b.run(9);
  const exit = { x: exitX, y: b.gy - 1 };
  if (cfg.feast) b.add('sign', exitX - 4, b.gy - 1, { text: EASTER.yavelaSecret });
  // The very first stage begins at the door of his shop. Added last, so that nothing else in the level moves a number.
  if (world === 1 && stage === 1) b.add('shop', 0, BASE - 1, { w: 7, h: 4, text: SHOP_SIGN });

  const text = ALL_WORLDS[world - 1]!.stages[stage - 1]!;
  return finish(b, world, stage, text.name, { x: 2, y: BASE - 1 }, exit, null, null);
}

function finish(b: Builder, world: number, stage: number, name: string, start: { x: number; y: number }, exit: { x: number; y: number } | null, boss: BossId | null, arena: { x0: number; x1: number } | null, trail = 3): Level {
  const w = b.x + trail;
  b.ground(b.x, w);
  const tiles = new Uint8Array(w * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) tiles[y * w + x] = b.tiles[y * b.cap + x]!;
  const hidden: Level['hidden'] = {};
  let total = 0;
  for (const h of b.hidden) { hidden[h.y * w + h.x] = h.kind; total += h.kind === 'gold' ? 10 : 1; }
  for (const s of b.spawns) { if (s.type === 'kuchi') total += 1; else if (s.type === 'gold') total += 10; }
  if (boss) total += boss === 'chef' ? 55 : 30;
  return {
    id: levelId(world, stage), world, stage, name, theme: themeOf(world, stage), w, h: H, tiles, start, exit, spawns: b.spawns, boss, arena, hidden,
    kuchiTotal: total, secretTotal: b.spawns.filter(s => s.type === 'secret').length,
  };
}

// ── The four arenas ────────────────────────────────────────────────────────────

function arena(world: number, boss: BossId): Level {
  const stage = 3;
  const name = ALL_WORLDS[world - 1]!.stages[2]!.name;
  const w = boss === 'soup' ? 44 : boss === 'chef' ? 44 : boss === 'naz' ? 38 : 36;
  const b = new Builder(w + 4, `sensei-${world}-3`, world - 1, 0);
  const row = (y: number, x0: number, x1: number, t: number) => { for (let x = x0; x <= x1; x++) b.set(x, y, t); };

  if (boss === 'soup') {
    // two shores, a lake between them, four islands in it, and three gaps for the head to come up in
    b.ground(0, 6, BASE);
    b.ground(38, w, BASE);
    for (let x = 6; x < 38; x++) for (let y = BASE; y < H; y++) b.set(x, y, Tile.SOUP);
    for (const [a, z] of [[7, 12], [16, 21], [25, 30], [34, 37]] as const) { row(11, a, z, Tile.ONEWAY); for (let x = a + 1; x < z; x += 2) b.add('kuchi', x, 10); }
    for (const x of [3, 4, 40]) b.add('kuchi', x, 12);
  } else {
    // a long hall with a wall at each end and a few platforms to stand on
    b.ground(0, w, BASE);
    for (let y = 0; y < BASE; y++) for (const x of [0, 1, w - 2, w - 1]) b.set(x, y, Tile.SOLID);
    const plats: Array<[number, number, number]> = boss === 'guardian' ? [[8, 11, 11], [22, 25, 11]]
      : boss === 'dough' ? [[5, 8, 11], [13, 17, 11], [21, 25, 11]]
        : boss === 'naz' ? [[4, 8, 11], [14, 19, 11], [24, 27, 11], [10, 12, 9], [21, 23, 9]]
          : [[6, 10, 11], [17, 26, 11], [33, 37, 11], [12, 15, 9], [28, 31, 9]];
    for (const [a, z, y] of plats) { row(y, a, z, Tile.ONEWAY); for (let x = a; x <= z; x += 2) b.add('kuchi', x, y - 1); }
    for (const x of [4, 5, w - 8, w - 7]) b.add('kuchi', x, BASE - 1);
  }
  b.x = w;
  const exit = { x: w - (boss === 'soup' ? 3 : 5), y: BASE - 1 };
  return finish(b, world, stage, name, { x: 3, y: BASE - 1 }, exit, boss, { x0: 0, x1: w }, 0);
}

// ── The levels ─────────────────────────────────────────────────────────────────

const cache = new Map<string, Level>();

export function buildLevel(world: number, stage: number): Level {
  const id = levelId(world, stage);
  let l = cache.get(id);
  if (!l) {
    const boss = stage === 3 ? BOSS_OF_WORLD[world] : undefined;
    l = boss ? arena(world, boss) : generated(world, stage);
    cache.set(id, l);
  }
  return l;
}

/** The fifteen of the story. */
export function allLevels(): Level[] {
  const out: Level[] = [];
  for (let w = 1; w <= WORLD_COUNT; w++) for (let s = 1; s <= STAGE_COUNT; s++) out.push(buildLevel(w, s));
  return out;
}

/** The six bright ones after it. */
export function bonusLevels(): Level[] {
  const out: Level[] = [];
  for (let w = WORLD_COUNT + 1; w <= TOTAL_WORLDS; w++) for (let s = 1; s <= STAGE_COUNT; s++) out.push(buildLevel(w, s));
  return out;
}

/** All twenty-one, in the order they are played. */
export const everyLevel = (): Level[] => [...allLevels(), ...bonusLevels()];

// ── Proving they can be crossed ────────────────────────────────────────────────

/**
 * How many cells across he can jump when the place he lands is `rise` cells higher (negative:
 * lower). What the engine really does is checked in the test file against exactly this.
 */
export function maxJump(rise: number): number {
  if (rise >= 2) return 3;
  if (rise >= 0) return 4;
  return 5;
}

export interface Analysis { ok: boolean; problems: string[]; reached: number }

/** Walk the grid the way a man with no abilities could, and say what cannot be reached. */
export function analyzeLevel(level: Level): Analysis {
  const { w, h, tiles } = level;
  const problems: string[] = [];
  const at = (x: number, y: number): number => (x < 0 || x >= w ? Tile.SOLID : y < 0 ? Tile.EMPTY : y >= h ? Tile.EMPTY : tiles[y * w + x]!);
  // Dough can be broken, so it is as good as air here; crumbling floor is floor until it is stood on.
  const hard = (t: number) => t === Tile.SOLID || t === Tile.CRUMBLE;
  const bad = (t: number) => t === Tile.SPIKES || t === Tile.SOUP;
  const surface = new Set<number>();
  for (const s of level.spawns) {
    if (s.type !== 'mover') continue;
    const wide = s.w ?? 3, range = s.range ?? 4;
    for (let x = s.x; x < s.x + range + wide; x++) surface.add((s.y - 1) * w + x);
  }
  const springs = new Set<number>(level.spawns.filter(s => s.type === 'spring').map(s => s.y * w + s.x));
  const standable = (x: number, y: number): boolean => {
    if (x < 0 || x >= w || y < 0 || y >= h) return false;
    const t = at(x, y);
    if (hard(t) || bad(t)) return false;
    const u = at(x, y + 1);
    return hard(u) || u === Tile.ONEWAY || surface.has(y * w + x);
  };
  const key = (x: number, y: number) => y * w + x;

  const start = level.start;
  if (!standable(start.x, start.y)) { problems.push(`start (${start.x},${start.y}) is not on the floor`); return { ok: false, problems, reached: 0 }; }

  const seen = new Set<number>([key(start.x, start.y)]);
  const queue: Array<[number, number]> = [[start.x, start.y]];
  const visit = (x: number, y: number) => { const k = key(x, y); if (!seen.has(k) && standable(x, y)) { seen.add(k); queue.push([x, y]); } };

  while (queue.length) {
    const [x, y] = queue.pop()!;
    // walking, and stepping off an edge into the drop below
    for (const dx of [-1, 1]) {
      const nx = x + dx;
      if (nx < 0 || nx >= w) continue;
      const t = at(nx, y);
      if (hard(t) || bad(t)) continue;
      if (standable(nx, y)) { visit(nx, y); continue; }
      let ny = y + 1;
      let dead = false;
      while (ny < h && !standable(nx, ny)) { if (bad(at(nx, ny)) || hard(at(nx, ny))) { dead = true; break; } ny++; }
      if (!dead && ny < h) visit(nx, ny);
    }
    // jumping: up to two cells, across as far as the table allows, with the air clear between
    const headroom = !hard(at(x, y - 1)) && !hard(at(x, y - 2));
    const spring = springs.has(key(x, y));
    if (headroom || spring) {
      const maxRise = spring ? 6 : 2;
      for (let ty = y - maxRise; ty <= y + 7; ty++) {
        const rise = y - ty;
        const reach = spring ? 3 : maxJump(rise);
        for (let tx = x - reach; tx <= x + reach; tx++) {
          if (tx === x || !standable(tx, ty) || seen.has(key(tx, ty))) continue;
          let clear = true;
          const lo = Math.min(x, tx), hi = Math.max(x, tx);
          const top = Math.min(y, ty);
          for (let cx = lo + 1; cx < hi && clear; cx++) for (let cy = top - (spring ? 5 : 2); cy <= top - 1; cy++) if (hard(at(cx, cy))) { clear = false; break; }
          if (clear) visit(tx, ty);
        }
      }
    }
  }

  const reached = seen.size;
  const near = (x: number, y: number, dx: number, up: number) => { for (let cx = x - dx; cx <= x + dx; cx++) for (let cy = y; cy <= y + up; cy++) if (seen.has(key(cx, cy))) return true; return false; };
  const ex = level.exit;
  if (!ex) problems.push('no door');
  else if (!seen.has(key(ex.x, ex.y)) && !near(ex.x, ex.y, 1, 0)) problems.push(`the door at (${ex.x},${ex.y}) cannot be reached`);
  for (const s of level.spawns) {
    if (s.type === 'checkpoint' && !seen.has(key(s.x, s.y))) problems.push(`flag at (${s.x},${s.y}) cannot be reached`);
    if (s.type === 'kuchi' || s.type === 'gold') {
      if (hard(at(s.x, s.y))) problems.push(`${s.type} ${s.id} is inside a wall at (${s.x},${s.y})`);
      // collectable: some cell he can stand in is within a hop of it
      else if (!near(s.x, s.y, 2, 3)) problems.push(`${s.type} ${s.id} at (${s.x},${s.y}) is out of reach`);
    }
    if (['walker', 'hopper', 'shooter'].includes(s.type) && !standable(s.x, s.y)) problems.push(`${s.type} ${s.id} at (${s.x},${s.y}) is not standing on anything`);
    if (s.x < 0 || s.x >= w || s.y < 0 || s.y >= h) problems.push(`${s.type} ${s.id} is outside the level`);
  }
  if (level.boss) {
    if (!level.arena) problems.push('a boss without an arena');
  }
  return { ok: problems.length === 0, problems, reached };
}

