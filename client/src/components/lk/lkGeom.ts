/**
 * ლუდო — the board's geometry, the same as server/src/services/lkCore.ts (a test on the server compares them):
 * a 15x15 grid, a ring of 52 cells, a private lane for each colour. A piece's `pos` is relative to its colour:
 * -1 in the yard, 0..50 on the ring, 51..55 in the lane, 56 home.
 */
import type { Color } from '@/types/lk';

type Cell = readonly [number, number]; // [row, col]
function buildRing(): Cell[] {
  const r: Cell[] = [];
  for (let c = 1; c <= 5; c++) r.push([6, c]);
  for (let x = 5; x >= 0; x--) r.push([x, 6]);
  r.push([0, 7]);
  for (let x = 0; x <= 5; x++) r.push([x, 8]);
  for (let c = 9; c <= 14; c++) r.push([6, c]);
  r.push([7, 14]);
  for (let c = 14; c >= 9; c--) r.push([8, c]);
  for (let x = 9; x <= 14; x++) r.push([x, 8]);
  r.push([14, 7]);
  for (let x = 14; x >= 9; x--) r.push([x, 6]);
  for (let c = 5; c >= 0; c--) r.push([8, c]);
  r.push([7, 0]);
  r.push([6, 0]);
  return r;
}
export const RING: readonly Cell[] = buildRing();
export const HOME_LANE: readonly (readonly Cell[])[] = [
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];
export const START: readonly number[] = [39, 0, 13, 26];
export const STARS: readonly number[] = [8, 21, 34, 47];
export const WIN = 56;

/** The way a colour travels off its start cell: for the arrow drawn there. */
export const START_DIR: readonly (readonly [number, number])[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
/** The corner of each yard (x, y of its top-left cell) and the centre of its nest. */
export const YARD_ORIGIN: readonly (readonly [number, number])[] = [[0, 9], [0, 0], [9, 0], [9, 9]];
export const YARD_CENTER: readonly (readonly [number, number])[] = [[3, 12], [3, 3], [12, 3], [12, 12]];
const YARD_SLOT: readonly (readonly [number, number])[] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
const GOAL_SPOT: readonly (readonly [number, number])[] = [[7.5, 8.18], [6.82, 7.5], [7.5, 6.82], [8.18, 7.5]];

export const COLOR_KEYS = ['red', 'green', 'yellow', 'blue'] as const;
export const COLOR_NAMES = ['წითელი', 'მწვანე', 'ყვითელი', 'ლურჯი'] as const;
export interface Palette { main: string; dark: string; light: string; tint: string; ink: string }
export const PALETTE: readonly Palette[] = [
  { main: '#e8362f', dark: '#9c1a16', light: '#ff8e86', tint: '#ffd9d5', ink: '#fff' },
  { main: '#20ad54', dark: '#0f6e31', light: '#74e19a', tint: '#d0f1dc', ink: '#fff' },
  { main: '#f7c21b', dark: '#b88a04', light: '#ffe57d', tint: '#fff2bd', ink: '#3a2c00' },
  { main: '#2c76dc', dark: '#17488f', light: '#82bcff', tint: '#d2e5ff', ink: '#fff' },
];

/** Centre of a piece in grid units (a cell (row, col) has its centre at col+.5, row+.5). */
export function pieceXY(c: Color, pos: number, i: number): [number, number] {
  if (pos < 0) { const [cx, cy] = YARD_CENTER[c]!; const [dx, dy] = YARD_SLOT[i]!; return [cx + dx, cy + dy]; }
  if (pos <= 50) { const [r, col] = RING[(START[c]! + pos) % 52]!; return [col + 0.5, r + 0.5]; }
  if (pos < WIN) { const [r, col] = HOME_LANE[c]![pos - 51]!; return [col + 0.5, r + 0.5]; }
  const [gx, gy] = GOAL_SPOT[c]!;
  const horizontal = c === 0 || c === 2;
  const off = (i - 1.5) * 0.27;
  return horizontal ? [gx + off, gy] : [gx, gy + off];
}
