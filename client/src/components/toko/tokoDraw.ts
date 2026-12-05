/**
 * თოკო და ქაშაყუნები — everything on the screen that is not a menu, drawn from paths and nothing else.
 *
 * No images are loaded: the pond, the park above it, Toko (tall, thin, a red pimple on his forehead),
 * the herrings in their seven kinds, and the rubbish on the hook are all a handful of curves with an
 * outline round them, so they are sharp at every size and cost nothing to download.
 *
 * The picture is laid out from the size of the screen (see `layoutFor`): the park and the dock on top,
 * the water below, the bar for the fight at the side. The state of the game decides the poses.
 */

import type { FishId, JunkId } from './tokoTypes.js';
import { LAND_T, JUNK_T, CAST_T, type Game, type TokoEvent } from './tokoEngine.js';
import { PARK } from './tokoText.js';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
export const INK = '#1f2a3a';

// ── Small helpers ───────────────────────────────────────────────────────────────

function ell(c: Ctx, x: number, y: number, rx: number, ry: number, rot = 0): void { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); }
function paint(c: Ctx, fill: string | CanvasGradient | null, lw = 2): void {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw > 0) { c.lineWidth = lw; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}
function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function limb(c: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, color: string, ink = true): void {
  c.lineCap = 'round';
  if (ink) { c.strokeStyle = INK; c.lineWidth = w + 2.2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
  c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
}
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => k * k * (3 - 2 * k);

// ── Where things are ────────────────────────────────────────────────────────────

export interface Layout {
  W: number; H: number;
  /** Pixels per design unit (a phone is about 390 wide). */
  u: number;
  waterY: number;
  waterH: number;
  dockTop: number;
  dockEnd: number;
  tokoX: number;
  tokoH: number;
  bucketX: number;
  barX: number; barTop: number; barH: number;
}

export function layoutFor(W: number, H: number, opts: { title?: boolean } = {}): Layout {
  const u = clamp(Math.min(W / 390, H / 740), 0.55, 2.2);
  // On the title screen the pond is lower, so that the name of the game has the sky to itself and does not stand on his head.
  const waterY = Math.round(H * (opts.title ? 0.5 : 0.4));
  const tokoH = Math.min(H * 0.285, W * 0.64);
  const tokoX = Math.max(tokoH * 0.42, W * 0.17);
  const dockEnd = tokoX + tokoH * 0.55 + 30 * u;
  const waterH = H - waterY;
  return {
    W, H, u, waterY, waterH, dockTop: waterY - 8 * u, dockEnd, tokoX, tokoH, bucketX: dockEnd - 20 * u,
    barX: W - 36 * u, barTop: waterY + waterH * 0.1, barH: Math.min(waterH * 0.74, 380 * u),
  };
}

/** Where the hook is, from where the game says it is. */
export function hookPx(L: Layout, h: { x: number; depth: number }): { x: number; y: number } {
  return { x: h.x * L.W, y: L.waterY + L.waterH * (0.12 + 0.7 * h.depth) };
}

// ── The picture that moves on its own ───────────────────────────────────────────

export interface Fx {
  k: 'drop' | 'ripple' | 'bubble' | 'star' | 'text' | 'ring';
  x: number; y: number; vx: number; vy: number; g: number; life: number; max: number; size: number; color: string; text?: string;
}
interface Swimmer { x: number; y: number; dir: 1 | -1; speed: number; size: number; kind: FishId; phase: number; toHook: boolean }
export interface Scene {
  t: number;
  clouds: Array<{ x: number; y: number; s: number; v: number }>;
  swimmers: Swimmer[];
  bubbles: Array<{ x: number; y: number; r: number; v: number; ph: number }>;
  fx: Fx[];
  /** What Toko is saying, so that his mouth moves. */
  talking: boolean;
  /** The fish that jump out of the water now and then, for the look of it: where from, when, which way, which kind. */
  leaps: Array<{ x: number; t0: number; dir: 1 | -1; kind: FishId; ended: boolean }>;
  leapAt: number;
}

export function makeScene(seed = 1): Scene {
  let s = seed >>> 0;
  const r = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  return {
    t: 0, talking: false, leaps: [], leapAt: 1.2, fx: [],
    clouds: Array.from({ length: 4 }, () => ({ x: r(), y: 0.04 + r() * 0.16, s: 0.7 + r() * 0.8, v: 0.004 + r() * 0.006 })),
    swimmers: Array.from({ length: 9 }, () => ({ x: r(), y: 0.15 + r() * 0.75, dir: r() < 0.5 ? -1 : 1, speed: 0.02 + r() * 0.035, size: 0.45 + r() * 0.3, kind: (['small', 'common', 'sleepy'] as FishId[])[Math.floor(r() * 3)]!, phase: r() * TAU, toHook: false })),
    bubbles: Array.from({ length: 14 }, () => ({ x: r(), y: r(), r: 1 + r() * 2.5, v: 0.03 + r() * 0.05, ph: r() * TAU })),
  };
}

const KIND_SCALE: Record<FishId, number> = { small: 0.7, common: 1, shiny: 1.05, stingy: 1, sleepy: 1.15, old: 1.5, golden: 1.2 };

// ── The sky and the park ────────────────────────────────────────────────────────

function drawSky(c: Ctx, L: Layout, sc: Scene): void {
  const { W, waterY, u } = L;
  const g = c.createLinearGradient(0, 0, 0, waterY);
  g.addColorStop(0, '#6cc2ff'); g.addColorStop(0.6, '#b7e4ff'); g.addColorStop(1, '#eaf7ff');
  c.fillStyle = g; c.fillRect(0, 0, W, waterY + 2);
  // the sun, and the glow round it
  const sx = W * 0.78, sy = waterY * 0.24;
  const gl = c.createRadialGradient(sx, sy, 6 * u, sx, sy, 120 * u);
  gl.addColorStop(0, 'rgba(255,244,170,.9)'); gl.addColorStop(1, 'rgba(255,244,170,0)');
  c.fillStyle = gl; c.beginPath(); c.arc(sx, sy, 120 * u, 0, TAU); c.fill();
  c.beginPath(); c.arc(sx, sy, 24 * u, 0, TAU); c.fillStyle = '#fff6b8'; c.fill();
  // clouds
  c.fillStyle = 'rgba(255,255,255,.92)';
  for (const k of sc.clouds) {
    const cx = ((k.x + sc.t * k.v) % 1.3 - 0.15) * W, cy = k.y * waterY, s = k.s * u;
    for (const [ox, oy, r] of [[0, 0, 15], [17, -7, 19], [38, 0, 14], [20, 5, 15]] as const) { c.beginPath(); c.arc(cx + ox * s, cy + oy * s, r * s, 0, TAU); c.fill(); }
  }
}

function tree(c: Ctx, x: number, base: number, h: number, w: number, shade: string, light: string): void {
  c.fillStyle = '#6b4a2a'; c.fillRect(x - w * 0.07, base - h * 0.35, w * 0.14, h * 0.35);
  for (const [ox, oy, r, col] of [[0, -h * 0.62, w * 0.5, shade], [-w * 0.28, -h * 0.5, w * 0.34, shade], [w * 0.28, -h * 0.5, w * 0.34, shade], [-w * 0.08, -h * 0.74, w * 0.3, light]] as const) {
    c.beginPath(); c.arc(x + ox, base + oy, r, 0, TAU); c.fillStyle = col; c.fill();
  }
}

function drawPark(c: Ctx, L: Layout, t: number, font: string): void {
  const { W, waterY, u } = L;
  const base = waterY - 6 * u;
  // the hills of the ravine
  c.fillStyle = '#9bd6a0';
  c.beginPath(); c.moveTo(0, base); c.lineTo(0, base - 70 * u); c.quadraticCurveTo(W * 0.2, base - 118 * u, W * 0.42, base - 62 * u); c.quadraticCurveTo(W * 0.64, base - 22 * u, W * 0.82, base - 74 * u); c.quadraticCurveTo(W * 0.94, base - 102 * u, W, base - 70 * u); c.lineTo(W, base); c.closePath(); c.fill();
  c.fillStyle = '#6cc27a';
  c.beginPath(); c.moveTo(0, base); c.lineTo(0, base - 36 * u); c.quadraticCurveTo(W * 0.3, base - 76 * u, W * 0.55, base - 34 * u); c.quadraticCurveTo(W * 0.8, base - 6 * u, W, base - 44 * u); c.lineTo(W, base); c.closePath(); c.fill();
  // trees
  for (const [fx, h, w] of [[0.06, 100, 64], [0.34, 70, 46], [0.58, 84, 54], [0.87, 108, 70], [0.97, 76, 50]] as const) tree(c, W * fx, base - 2 * u, h * u, w * u, '#2f9a4a', '#58c25f');
  // a little bridge, far off
  const bx = W * 0.66, by = base - 10 * u;
  c.fillStyle = '#c9b79a'; c.strokeStyle = INK; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(bx - 42 * u, by); c.lineTo(bx - 42 * u, by - 12 * u); c.quadraticCurveTo(bx, by - 26 * u, bx + 42 * u, by - 12 * u); c.lineTo(bx + 42 * u, by); c.closePath(); c.fill(); c.stroke();
  c.fillStyle = '#7bbbe0'; c.beginPath(); c.moveTo(bx - 16 * u, by); c.quadraticCurveTo(bx, by - 15 * u, bx + 16 * u, by); c.closePath(); c.fill();
  // lamp posts
  for (const lx of [W * 0.5, W * 0.9]) {
    c.strokeStyle = '#3a4455'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(lx, base); c.lineTo(lx, base - 44 * u); c.stroke();
    c.fillStyle = '#fff3b0'; c.beginPath(); c.arc(lx, base - 48 * u, 6 * u, 0, TAU); c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke();
  }
  // the bank, and the grass on it
  c.fillStyle = '#5db95a'; c.fillRect(0, waterY - 14 * u, W * 0.13, 14 * u);
  c.fillStyle = '#4aa44a'; for (let i = 0; i < 14; i++) { const gx = i * (W * 0.13 / 14); c.beginPath(); c.moveTo(gx, waterY - 14 * u); c.lineTo(gx + 2 * u, waterY - 20 * u); c.lineTo(gx + 4 * u, waterY - 14 * u); c.fill(); }
  // flowers
  for (const [fx, col] of [[0.02, '#ff6f8f'], [0.055, '#ffd23a'], [0.095, '#ff6f8f'], [0.115, '#ffffff']] as const) { c.fillStyle = col; c.beginPath(); c.arc(W * fx, waterY - 20 * u, 3 * u, 0, TAU); c.fill(); c.strokeStyle = '#2f7d3a'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(W * fx, waterY - 17 * u); c.lineTo(W * fx, waterY - 13 * u); c.stroke(); }
  // a bench
  const bnx = W * 0.02, bny = waterY - 14 * u;
  c.fillStyle = '#a56a35'; c.strokeStyle = INK; c.lineWidth = 1.4;
  c.fillRect(bnx, bny - 22 * u, 44 * u, 5 * u); c.strokeRect(bnx, bny - 22 * u, 44 * u, 5 * u);
  c.fillRect(bnx, bny - 12 * u, 44 * u, 5 * u); c.strokeRect(bnx, bny - 12 * u, 44 * u, 5 * u);
  c.fillRect(bnx + 5 * u, bny - 8 * u, 4 * u, 8 * u); c.fillRect(bnx + 35 * u, bny - 8 * u, 4 * u, 8 * u);
  void t; void font;
}

function drawDock(c: Ctx, L: Layout, sc: Scene, font: string): void {
  const { dockTop, dockEnd, u, waterY } = L;
  // the posts, going down into the water
  c.fillStyle = '#6b4a2a'; c.strokeStyle = INK; c.lineWidth = 1.6;
  for (const px of [dockEnd - 8 * u, L.W * 0.2]) { c.fillRect(px - 4 * u, dockTop, 8 * u, L.waterH * 0.34 + 8 * u); c.strokeRect(px - 4 * u, dockTop, 8 * u, L.waterH * 0.34 + 8 * u); }
  // the planks
  c.fillStyle = '#c28a50'; c.fillRect(0, dockTop, dockEnd, 11 * u); c.strokeRect(0, dockTop, dockEnd, 11 * u);
  c.strokeStyle = 'rgba(80,45,15,.55)'; c.lineWidth = 1.2;
  for (let x = 16 * u; x < dockEnd; x += 22 * u) { c.beginPath(); c.moveTo(x, dockTop); c.lineTo(x, dockTop + 11 * u); c.stroke(); }
  // the sign: it says where this is
  const sx = L.tokoX + L.tokoH * 0.48, sy = dockTop;
  c.fillStyle = '#6b4a2a'; c.fillRect(sx - 2 * u, sy - 40 * u, 4 * u, 40 * u);
  const text = PARK;
  c.font = `800 ${Math.round(11 * u)}px ${font}`;
  const w = Math.max(72 * u, c.measureText(text).width + 18 * u);
  rrect(c, sx - w / 2, sy - 62 * u, w, 24 * u, 5 * u); paint(c, '#f4e3b8', 2);
  c.fillStyle = '#4a2f12'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, sx, sy - 49.5 * u);
  void sc; void waterY;
}

// ── The pond ────────────────────────────────────────────────────────────────────

function drawWater(c: Ctx, L: Layout, sc: Scene): void {
  const { W, H, waterY, u } = L;
  const g = c.createLinearGradient(0, waterY, 0, H);
  g.addColorStop(0, '#58c4e4'); g.addColorStop(0.35, '#2e95c4'); g.addColorStop(1, '#10416f');
  c.fillStyle = g; c.fillRect(0, waterY, W, H - waterY);
  // the bank, cut through: earth under the grass
  c.fillStyle = '#7a5230'; c.fillRect(0, waterY - 2 * u, W * 0.13, H - waterY + 2 * u);
  c.fillStyle = '#5d3d22'; for (let y = waterY + 20 * u; y < H; y += 34 * u) { c.beginPath(); c.ellipse(W * 0.04 + (y % 3) * 14 * u, y, 7 * u, 3 * u, 0, 0, TAU); c.fill(); }
  // light coming down through the water
  c.save();
  for (let i = 0; i < 5; i++) {
    const x0 = W * (0.2 + i * 0.18) + Math.sin(sc.t * 0.4 + i) * 14 * u;
    const rg = c.createLinearGradient(0, waterY, 0, H);
    rg.addColorStop(0, 'rgba(255,255,255,.2)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = rg; c.beginPath(); c.moveTo(x0, waterY); c.lineTo(x0 + 26 * u, waterY); c.lineTo(x0 + 70 * u, H); c.lineTo(x0 + 24 * u, H); c.closePath(); c.fill();
  }
  c.restore();
  // reeds on the bottom
  c.strokeStyle = '#1f7a5a'; c.lineWidth = 3 * u; c.lineCap = 'round';
  for (let i = 0; i < 11; i++) {
    const x = W * (0.16 + i * 0.085), h2 = (26 + (i * 17) % 34) * u, sway = Math.sin(sc.t * 1.2 + i) * 4 * u;
    c.beginPath(); c.moveTo(x, H); c.quadraticCurveTo(x + sway, H - h2 * 0.5, x + sway * 1.6, H - h2); c.stroke();
  }
  // the surface: two waves, and a bright edge
  for (const [amp, sp, col, off] of [[3, 1.7, 'rgba(255,255,255,.35)', 0], [2, 2.4, 'rgba(255,255,255,.22)', 6]] as const) {
    c.strokeStyle = col; c.lineWidth = 2 * u; c.beginPath();
    for (let x = 0; x <= W; x += 6) { const y = waterY + off * u + Math.sin(x * 0.045 + sc.t * sp) * amp * u; if (x === 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,.55)'; c.fillRect(0, waterY - 1, W, 2 * u);
}

function drawSwimmers(c: Ctx, L: Layout, sc: Scene): void {
  c.save();
  for (const s of sc.swimmers) {
    const x = s.x * L.W, y = L.waterY + L.waterH * (0.12 + s.y * 0.8);
    if (x < L.W * 0.14) continue;
    c.globalAlpha = 0.5;
    drawFish(c, s.kind, x, y, s.dir, s.size * L.u * 0.85, sc.t + s.phase, 'swim');
  }
  c.restore();
  // bubbles
  c.fillStyle = 'rgba(255,255,255,.35)'; c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1;
  for (const b of sc.bubbles) {
    const x = (b.x * 0.86 + 0.14) * L.W + Math.sin(sc.t * 1.3 + b.ph) * 4 * L.u, y = L.waterY + (1 - ((b.y + sc.t * b.v) % 1)) * L.waterH;
    c.beginPath(); c.arc(x, y, b.r * L.u, 0, TAU); c.fill(); c.stroke();
  }
}

// ── The herrings, and what is not one ───────────────────────────────────────────

const PALETTE: Record<FishId, { back: string; belly: string; fin: string; line: string }> = {
  small: { back: '#7bb6d8', belly: '#f2f8fc', fin: '#9fcbe4', line: '#4e86a8' },
  common: { back: '#4f8fb5', belly: '#e8f0f6', fin: '#6aa6c8', line: '#356c8d' },
  shiny: { back: '#9ad0ee', belly: '#ffffff', fin: '#cdeaf8', line: '#5fa2c8' },
  stingy: { back: '#3f6f8f', belly: '#cfdbe4', fin: '#4f81a2', line: '#2b526b' },
  sleepy: { back: '#6f9fbf', belly: '#e0e9f0', fin: '#86b2cf', line: '#4a7893' },
  old: { back: '#5f7f90', belly: '#dfe6e8', fin: '#7897a8', line: '#40606f' },
  golden: { back: '#e3a000', belly: '#fff0a0', fin: '#ffd24a', line: '#a86f00' },
};

/**
 * A herring, side on, heading the way `dir` says. `mood` is what it is doing: swimming, nibbling, biting
 * (the mouth open), or hooked (thrashing).
 */
export function drawFish(c: Ctx, id: FishId, x: number, y: number, dir: 1 | -1, s: number, t: number, mood: 'swim' | 'nibble' | 'bite' | 'hooked' | 'bar' = 'swim'): void {
  const P = PALETTE[id];
  const L = 54 * s * KIND_SCALE[id], H = 19 * s * KIND_SCALE[id];
  const wag = Math.sin(t * (mood === 'hooked' ? 22 : 7)) * (mood === 'hooked' ? 0.35 : 0.13);
  c.save();
  c.translate(x, y);
  c.scale(dir, 1);
  c.rotate(mood === 'hooked' ? Math.sin(t * 18) * 0.3 : mood === 'nibble' ? -0.2 : 0);
  if (id === 'golden') {
    const gr = c.createRadialGradient(0, 0, 2, 0, 0, L * 0.85);
    gr.addColorStop(0, 'rgba(255,225,110,.7)'); gr.addColorStop(1, 'rgba(255,225,110,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, L * 0.85, 0, TAU); c.fill();
  }
  const lw = Math.max(1.1, 1.5 * s);
  // the tail
  c.save(); c.translate(-L * 0.4, 0); c.rotate(wag);
  c.beginPath(); c.moveTo(2 * s, -H * 0.1); c.lineTo(-L * 0.24, -H * 0.46); c.quadraticCurveTo(-L * 0.14, 0, -L * 0.24, H * 0.46); c.lineTo(2 * s, H * 0.1); c.closePath(); paint(c, P.fin, lw);
  c.restore();
  // the body
  c.beginPath();
  c.moveTo(L / 2, 0);
  c.quadraticCurveTo(L * 0.34, -H * 0.58, 0, -H * 0.52);
  c.quadraticCurveTo(-L * 0.3, -H * 0.42, -L * 0.42, -H * 0.1);
  c.lineTo(-L * 0.42, H * 0.1);
  c.quadraticCurveTo(-L * 0.3, H * 0.42, 0, H * 0.52);
  c.quadraticCurveTo(L * 0.34, H * 0.58, L / 2, 0);
  c.closePath();
  const bg = c.createLinearGradient(0, -H * 0.5, 0, H * 0.5);
  bg.addColorStop(0, P.back); bg.addColorStop(0.5, P.back); bg.addColorStop(0.62, P.belly); bg.addColorStop(1, P.belly);
  paint(c, bg, lw);
  // the fins on top and below
  c.beginPath(); c.moveTo(-L * 0.06, -H * 0.5); c.lineTo(-L * 0.16, -H * 0.86); c.lineTo(L * 0.1, -H * 0.5); c.closePath(); paint(c, P.fin, lw * 0.9);
  c.beginPath(); c.moveTo(L * 0.02, H * 0.5); c.lineTo(-L * 0.08, H * 0.74); c.lineTo(L * 0.14, H * 0.5); c.closePath(); paint(c, P.fin, lw * 0.9);
  // the gill, and a few scales
  c.strokeStyle = P.line; c.lineWidth = Math.max(0.8, 1.1 * s); c.lineCap = 'round';
  c.beginPath(); c.arc(L * 0.2, 0, H * 0.4, -1.1, 1.1); c.stroke();
  c.globalAlpha *= 0.55;
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-L * 0.08 - i * L * 0.1, -H * 0.12, H * 0.2, 0.2, 2.9); c.stroke(); }
  c.globalAlpha /= 0.55;
  // the eye
  const ex = L * 0.34, ey = -H * 0.1, er = Math.max(2, H * 0.17);
  const sleepy = id === 'sleepy' && mood !== 'hooked';
  if (sleepy) { c.strokeStyle = INK; c.lineWidth = Math.max(1, 1.4 * s); c.beginPath(); c.arc(ex, ey, er, 0.15, Math.PI - 0.15); c.stroke(); }
  else { ell(c, ex, ey, er, er); paint(c, '#fff', Math.max(0.9, 1.1 * s)); c.fillStyle = INK; c.beginPath(); c.arc(ex + er * 0.25, ey, er * 0.5, 0, TAU); c.fill(); }
  if (id === 'stingy') { c.strokeStyle = INK; c.lineWidth = Math.max(1.1, 1.6 * s); c.beginPath(); c.moveTo(ex - er * 1.5, ey - er * 1.6); c.lineTo(ex + er * 1.1, ey - er * 0.9); c.stroke(); }
  if (id === 'old') {
    // a pair of small round glasses and a white moustache
    c.strokeStyle = INK; c.lineWidth = Math.max(0.9, 1.1 * s);
    c.beginPath(); c.arc(ex, ey, er * 1.7, 0, TAU); c.stroke();
    c.strokeStyle = '#fff'; c.lineWidth = Math.max(1.2, 1.8 * s); c.beginPath(); c.moveTo(L * 0.5, H * 0.1); c.quadraticCurveTo(L * 0.4, H * 0.32, L * 0.28, H * 0.22); c.stroke();
  }
  // the mouth: open when it bites
  c.strokeStyle = INK; c.lineWidth = Math.max(1, 1.3 * s);
  if (mood === 'bite' || mood === 'hooked') { c.beginPath(); c.arc(L * 0.5, H * 0.08, H * 0.13, -1.2, 1.9); c.stroke(); }
  else { c.beginPath(); c.moveTo(L * 0.5, H * 0.02); c.lineTo(L * 0.42, H * 0.1); c.stroke(); }
  // shine on the white one, and on the gold one
  if (id === 'shiny' || id === 'golden') {
    const k = (t * 0.8) % 1;
    c.globalAlpha *= 0.85; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(lerp(-L * 0.3, L * 0.3, k), -H * 0.1, H * 0.1, H * 0.34, 0.5, 0, TAU); c.fill(); c.globalAlpha /= 0.85;
  }
  c.restore();
  // sleeping
  if (sleepy) { c.save(); c.fillStyle = '#fff'; c.font = `800 ${Math.round(11 * s)}px sans-serif`; c.fillText('z', x + dir * L * 0.4, y - H * 1.1 - Math.sin(t * 2) * 2 * s); c.restore(); }
}

export function drawJunk(c: Ctx, id: JunkId, x: number, y: number, s: number, rot = 0): void {
  c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s);
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (id === 'shoe') {
    c.beginPath(); c.moveTo(-15, -12); c.lineTo(-3, -12); c.lineTo(-1, -3); c.quadraticCurveTo(14, -2, 17, 6); c.lineTo(17, 10); c.lineTo(-15, 10); c.closePath(); paint(c, '#8b5a2b', 2);
    c.fillStyle = '#4a2e14'; c.fillRect(-15, 7, 32, 4);
    c.strokeStyle = '#f4e3b8'; c.lineWidth = 1.4; for (const k of [-10, -7, -4]) { c.beginPath(); c.moveTo(-8, k + 2); c.lineTo(-2, k + 3); c.stroke(); }
  } else if (id === 'bottle') {
    c.beginPath(); c.moveTo(-5, -8); c.lineTo(-5, -16); c.lineTo(5, -16); c.lineTo(5, -8); c.quadraticCurveTo(10, -4, 10, 4); c.lineTo(10, 16); c.lineTo(-10, 16); c.lineTo(-10, 4); c.quadraticCurveTo(-10, -4, -5, -8); c.closePath(); paint(c, 'rgba(120,200,120,.85)', 2);
    c.fillStyle = '#c28a50'; c.fillRect(-4, -20, 8, 5); c.strokeRect(-4, -20, 8, 5);
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-6, -2); c.lineTo(-6, 11); c.stroke();
  } else {
    c.strokeStyle = INK; c.lineWidth = 7; c.beginPath(); c.moveTo(-17, 4); c.lineTo(15, -6); c.stroke();
    c.strokeStyle = '#8a5a2a'; c.lineWidth = 4.4; c.beginPath(); c.moveTo(-17, 4); c.lineTo(15, -6); c.stroke();
    c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.moveTo(-2, -1); c.lineTo(5, -12); c.stroke();
    c.strokeStyle = '#8a5a2a'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-2, -1); c.lineTo(5, -12); c.stroke();
    c.beginPath(); c.ellipse(8, -13, 6, 3, -0.6, 0, TAU); paint(c, '#58c25f', 1.4);
  }
  c.restore();
}

// ── Toko ────────────────────────────────────────────────────────────────────────

export interface Pose {
  /** Leaning towards the water (positive) or away from it. */
  lean: number;
  /** The rod: its angle (0 is straight towards the water, negative is up), how much it bends, and where it is held. */
  rodA: number;
  bend: number;
  handF: [number, number];
  handB: [number, number];
  mouth: number;
  eyes: 'open' | 'wide' | 'happy' | 'hurt' | 'closed';
  sweat: boolean;
  /** How much he is hopping, in design units; and how much he is shaking. */
  hop: number;
  shake: number;
  braced: boolean;
}

/** From what the game is doing, how he stands. All in units of a hundredth of his height. */
export function poseFor(g: Game, t: number, talking: boolean): Pose {
  const idle: Pose = { lean: Math.sin(t * 1.5) * 0.015, rodA: -0.62, bend: 0.08, handF: [15, -61], handB: [9, -58], mouth: 0, eyes: 'open', sweat: false, hop: 0, shake: 0, braced: false };
  const p: Pose = { ...idle };
  const u = g.phaseT;
  switch (g.phase) {
    case 'idle': p.rodA = -0.7 + Math.sin(t * 1.4) * 0.03; break;
    case 'cast': {
      const k = clamp(u / CAST_T, 0, 1);
      let back: number;
      if (k < 0.38) { const e = ease(k / 0.38); p.rodA = lerp(-0.7, -2.2, e); p.lean = lerp(0, -0.1, e); back = e; }
      else { const e = ease((k - 0.38) / 0.62); p.rodA = lerp(-2.2, -0.34, e); p.lean = lerp(-0.1, 0.06, e); back = 1 - e; }
      p.handF = [lerp(15, 9, back), lerp(-61, -70, back)]; p.handB = [lerp(9, 3, back), lerp(-58, -66, back)];
      break;
    }
    case 'wait': {
      p.lean = 0.04 + Math.sin(t * 1.1) * 0.01; p.rodA = -0.34 + Math.sin(t * 1.2) * 0.015;
      const tg = g.target;
      if (tg && tg.nibbled > 0 && g.waitT - (tg.nibbles[tg.nibbled - 1] ?? -9) < 0.3) p.bend = 0.2;
      break;
    }
    case 'bite': p.lean = -0.07; p.rodA = -0.16; p.bend = 0.45; p.eyes = 'wide'; p.mouth = 0.8; p.hop = 3 + Math.sin(u * 40) * 1.2; p.handF = [16, -65]; p.handB = [10, -61]; break;
    case 'fight': {
      const f = g.fight;
      const tn = f ? f.tension : 0;
      p.lean = -0.2 - 0.05 * tn; p.rodA = -0.95; p.bend = 0.55 + 0.45 * tn; p.braced = true; p.eyes = 'open'; p.mouth = 0.3 + 0.3 * tn; p.sweat = (f?.time ?? 0) > 3;
      p.shake = 0.5 + 1.8 * tn; p.handF = [18, -64]; p.handB = [8, -56];
      break;
    }
    case 'land': {
      const k = clamp(u / LAND_T, 0, 1);
      p.lean = -0.03; p.rodA = -0.72; p.bend = 0.16; p.eyes = 'happy'; p.mouth = talking ? 0.6 : 0.25; p.hop = Math.abs(Math.sin(u * 7)) * 5 * (1 - k);
      p.handF = [14, -76]; p.handB = [5, -72];
      break;
    }
    case 'junk': p.lean = -0.06; p.rodA = -0.72; p.eyes = 'wide'; p.mouth = talking ? 0.5 : 0.1; p.handF = [14, -72]; p.handB = [6, -68]; break;
    case 'escape': p.lean = 0.1; p.rodA = 0.15; p.bend = 0.05; p.eyes = 'hurt'; p.sweat = true; p.mouth = 0.4; p.handF = [11, -50]; p.handB = [6, -48]; break;
    case 'early': p.lean = -0.1; p.rodA = -1.2; p.bend = 0.1; p.handF = [13, -70]; p.handB = [7, -66]; break;
    case 'over': p.lean = 0.12; p.rodA = 0.3; p.eyes = 'closed'; p.sweat = true; p.handF = [10, -48]; p.handB = [5, -46]; break;
  }
  if (talking) p.mouth = Math.max(p.mouth, 0.5 + 0.5 * Math.abs(Math.sin(t * 13)));
  return p;
}

/** Two bones from the shoulder to the hand, with the elbow bent the way `bend` says. */
function elbowOf(sx: number, sy: number, hx: number, hy: number, a: number, b: number, bend: 1 | -1): [number, number, number, number] {
  let dx = hx - sx, dy = hy - sy;
  let d = Math.hypot(dx, dy) || 0.001;
  const max = a + b - 0.05;
  if (d > max) { dx *= max / d; dy *= max / d; hx = sx + dx; hy = sy + dy; d = max; }
  const k = (a * a - b * b + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, a * a - k * k));
  return [sx + dx * k / d - dy * h / d * bend, sy + dy * k / d + dx * h / d * bend, hx, hy];
}

/**
 * Toko: tall — nearly three heads taller than anyone needs to be — and thin everywhere, with a red pimple
 * in the middle of his forehead. `x` is where his feet are, `y` the dock under them, `h` how tall he is.
 * Returns where the tip of the rod is, so that the line can be tied to it.
 */
export function drawToko(c: Ctx, x: number, y: number, h: number, p: Pose, t: number): { x: number; y: number } {
  const s = h / 100;
  const SKIN = '#f0c4a0', SHIRT = '#58b0a4', SHORTS = '#b9a266', SHOE = '#f4f4f4', HAIR = '#2a1c14';
  c.save();
  c.translate(x, y - p.hop * s);
  c.scale(s, s);
  const shake = p.shake ? Math.sin(t * 55) * p.shake * 0.4 : 0;
  c.translate(shake, 0);
  c.lineJoin = 'round'; c.lineCap = 'round';
  // shadow on the planks
  c.fillStyle = 'rgba(0,0,0,.18)'; ell(c, 0, p.hop + 1, 14, 2.4); c.fill();

  // legs: long and thin, bare below the shorts
  const stance = p.braced ? 6 : 3.4;
  for (const [lx, back] of [[-stance, true], [stance, false]] as const) {
    const hipX = back ? -2.6 : 2.6, hipY = -48;
    const kneeX = lx * 1.0 + (p.braced ? (back ? -3 : 2) : 0), kneeY = -25;
    limb(c, hipX, hipY, kneeX, kneeY, 3.3, SKIN); limb(c, kneeX, kneeY, lx + (back ? -0.6 : 0.6), -3, 3.1, SKIN);
    limb(c, hipX, hipY, hipX + (kneeX - hipX) * 0.5, hipY + (kneeY - hipY) * 0.5, 5.4, SHORTS);
    ell(c, lx + 2.2, -1.8, 5.6, 2.8); paint(c, SHOE, 1.4);
    c.fillStyle = '#d9453a'; c.fillRect(lx - 1.2, -2.6, 7, 1.2);
  }
  c.save();
  // the body leans from the hips
  c.translate(0, -48); c.rotate(p.lean); c.translate(0, 48);
  // torso
  c.beginPath(); c.moveTo(-6.4, -72); c.quadraticCurveTo(-5.4, -60, -4.6, -46); c.lineTo(4.6, -46); c.quadraticCurveTo(5.4, -60, 6.4, -72); c.closePath(); paint(c, SHIRT, 1.6);
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; for (const yy of [-66, -60, -54, -48]) { c.beginPath(); c.moveTo(-5.2, yy); c.lineTo(5.2, yy); c.stroke(); }
  // shorts
  c.beginPath(); c.moveTo(-4.8, -47); c.lineTo(4.8, -47); c.lineTo(5.6, -38); c.lineTo(0.4, -38.6); c.lineTo(-0.4, -38.6); c.lineTo(-5.6, -38); c.closePath(); paint(c, SHORTS, 1.4);
  // the arm behind
  const shB: [number, number] = [-1.6, -69.6], shF: [number, number] = [3.4, -69.6];
  const eb = elbowOf(shB[0], shB[1], p.handB[0], p.handB[1], 17, 17, -1);
  limb(c, shB[0], shB[1], eb[0], eb[1], 3, SKIN); limb(c, eb[0], eb[1], eb[2], eb[3], 2.8, SKIN);
  limb(c, shB[0], shB[1], lerp(shB[0], eb[0], 0.45), lerp(shB[1], eb[1], 0.45), 4.4, SHIRT);
  ell(c, eb[2], eb[3], 2.2, 2.2); paint(c, SKIN, 1.2);

  // the rod: from the hand, out over the water, bending
  const ang = p.rodA;
  const rodL = 74;
  const gx = p.handF[0], gy = p.handF[1];
  const bendX = Math.cos(ang) * rodL, bendY = Math.sin(ang) * rodL;
  const sag = p.bend * 34;
  const tipX = gx + bendX * 0.97 + Math.sin(ang) * sag * -0.2, tipY = gy + bendY * 0.97 + sag * 0.55;
  c.strokeStyle = INK; c.lineWidth = 3.4; c.beginPath(); c.moveTo(gx - Math.cos(ang) * 10, gy - Math.sin(ang) * 10); c.quadraticCurveTo(gx + bendX * 0.55, gy + bendY * 0.55 + sag * 0.1, tipX, tipY); c.stroke();
  c.strokeStyle = '#d6a05a'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(gx - Math.cos(ang) * 10, gy - Math.sin(ang) * 10); c.quadraticCurveTo(gx + bendX * 0.55, gy + bendY * 0.55 + sag * 0.1, tipX, tipY); c.stroke();
  // the reel
  c.beginPath(); c.arc(gx + Math.cos(ang) * 6, gy + Math.sin(ang) * 6 + 3, 2.6, 0, TAU); paint(c, '#c94a3a', 1);

  // neck and head
  limb(c, 0.4, -73, 0.9, -78.4, 3.6, SKIN);
  const hx = 1.4, hy = -86.5;
  // the ear and the hair behind
  ell(c, hx - 6.8, hy + 1, 1.9, 2.8); paint(c, SKIN, 1.1);
  ell(c, hx, hy, 7.4, 8.8); paint(c, SKIN, 1.7);
  c.beginPath(); c.moveTo(hx - 7.5, hy - 1); c.quadraticCurveTo(hx - 8.8, hy - 11, hx, hy - 10.4); c.quadraticCurveTo(hx + 8.4, hy - 10.8, hx + 7.3, hy - 3.4);
  c.lineTo(hx + 6, hy - 5.6); c.lineTo(hx + 4.6, hy - 3.4); c.lineTo(hx + 3, hy - 6.2); c.lineTo(hx + 1.4, hy - 3.6); c.lineTo(hx - 0.6, hy - 6.4); c.lineTo(hx - 2.8, hy - 3.8); c.lineTo(hx - 4.4, hy - 5.8); c.lineTo(hx - 6, hy - 3.6); c.closePath(); paint(c, HAIR, 1.5);
  // the spikes on top
  c.beginPath(); c.moveTo(hx - 3, hy - 10); c.lineTo(hx - 4.2, hy - 14.2); c.lineTo(hx - 0.6, hy - 11); c.lineTo(hx + 1.2, hy - 15); c.lineTo(hx + 2.6, hy - 10.6); c.lineTo(hx + 6, hy - 13); c.lineTo(hx + 5.6, hy - 8.6); c.closePath(); paint(c, HAIR, 1.2);
  // the pimple: in the middle of the forehead, red, and quite sure of itself
  const throb = 1 + Math.sin(t * 3) * 0.08 + (p.eyes === 'wide' || p.eyes === 'happy' ? 0.15 : 0);
  c.beginPath(); c.arc(hx + 2.2, hy - 4.9, 1.75 * throb, 0, TAU); c.fillStyle = '#e0392e'; c.fill(); c.lineWidth = 0.6; c.strokeStyle = '#8c1a12'; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(hx + 1.7, hy - 5.4, 0.55, 0, TAU); c.fill();
  c.strokeStyle = 'rgba(224,57,46,.35)'; c.lineWidth = 0.8; c.beginPath(); c.arc(hx + 2.2, hy - 4.9, 2.5 * throb, 0, TAU); c.stroke();
  // eyes: looking at the water
  const ex1 = hx + 0.6, ex2 = hx + 5.2, ey = hy - 0.6;
  if (p.eyes === 'happy') { c.strokeStyle = INK; c.lineWidth = 1.3; for (const e of [ex1, ex2]) { c.beginPath(); c.arc(e, ey + 0.6, 1.5, Math.PI + 0.3, TAU - 0.3); c.stroke(); } }
  else if (p.eyes === 'hurt') { c.strokeStyle = INK; c.lineWidth = 1.2; for (const e of [ex1, ex2]) { c.beginPath(); c.moveTo(e - 1.2, ey - 1.2); c.lineTo(e + 1.2, ey + 1.2); c.moveTo(e + 1.2, ey - 1.2); c.lineTo(e - 1.2, ey + 1.2); c.stroke(); } }
  else if (p.eyes === 'closed' || (Math.floor(t * 0.7) % 5 === 0 && (t * 0.7) % 1 < 0.1)) { c.strokeStyle = INK; c.lineWidth = 1.2; for (const e of [ex1, ex2]) { c.beginPath(); c.moveTo(e - 1.4, ey); c.lineTo(e + 1.4, ey); c.stroke(); } }
  else { const r = p.eyes === 'wide' ? 2.4 : 1.8; for (const e of [ex1, ex2]) { ell(c, e, ey, r, r * 1.1); paint(c, '#fff', 1); c.fillStyle = INK; c.beginPath(); c.arc(e + r * 0.35, ey + 0.2, r * 0.5, 0, TAU); c.fill(); } }
  c.strokeStyle = INK; c.lineWidth = 1.1; c.beginPath(); c.moveTo(ex1 - 1.6, ey - 3 - (p.eyes === 'wide' ? 1 : 0)); c.lineTo(ex1 + 1.6, ey - 3.3); c.moveTo(ex2 - 1.6, ey - 3.3); c.lineTo(ex2 + 1.6, ey - 3 - (p.eyes === 'wide' ? 1 : 0)); c.stroke();
  // a long nose
  c.beginPath(); c.moveTo(hx + 6.7, hy - 0.2); c.quadraticCurveTo(hx + 10.6, hy + 2, hx + 7, hy + 3); paint(c, SKIN, 1.2);
  // the mouth
  const mo = p.mouth;
  if (mo > 0.12) { ell(c, hx + 4, hy + 5.6, 2 + mo * 0.9, 0.6 + mo * 2); paint(c, '#7a2a22', 1.1); }
  else { c.strokeStyle = INK; c.lineWidth = 1.2; c.beginPath(); c.moveTo(hx + 2, hy + 5.4); c.quadraticCurveTo(hx + 4, hy + 6.4, hx + 6, hy + 5.2); c.stroke(); }
  if (p.sweat) { c.fillStyle = '#8fd4ff'; const k = (t * 1.4) % 1; c.globalAlpha = 1 - k * 0.7; ell(c, hx - 8.6, hy - 6 + k * 14, 1.3, 2); c.fill(); c.globalAlpha = 1; }

  // the arm in front, over the body
  const ef = elbowOf(shF[0], shF[1], p.handF[0], p.handF[1], 17, 17, -1);
  limb(c, shF[0], shF[1], ef[0], ef[1], 3, SKIN); limb(c, ef[0], ef[1], ef[2], ef[3], 2.8, SKIN);
  limb(c, shF[0], shF[1], lerp(shF[0], ef[0], 0.45), lerp(shF[1], ef[1], 0.45), 4.4, SHIRT);
  ell(c, ef[2], ef[3], 2.3, 2.3); paint(c, SKIN, 1.2);
  c.restore();
  c.restore();
  // the tip of the rod, in the screen's own coordinates
  const bodyX = Math.sin(p.lean) * 0, tx = x + (tipX + bodyX) * s, ty = y - p.hop * s + (tipY + (p.lean * 48)) * s * 1;
  return { x: tx, y: ty };
}

// ── The line, the float, the hook ───────────────────────────────────────────────

function drawBobber(c: Ctx, x: number, y: number, u: number, dip: number, t: number): void {
  c.save(); c.translate(x, y + dip);
  c.strokeStyle = INK; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(0, -16 * u); c.lineTo(0, -8 * u); c.stroke();
  ell(c, 0, -2 * u, 6 * u, 8 * u); paint(c, '#fff', 1.6);
  c.save(); c.beginPath(); c.ellipse(0, -2 * u, 6 * u, 8 * u, 0, 0, TAU); c.clip(); c.fillStyle = '#e0392e'; c.fillRect(-7 * u, -10 * u, 14 * u, 8 * u); c.restore();
  ell(c, 0, -2 * u, 6 * u, 8 * u); c.lineWidth = 1.6; c.strokeStyle = INK; c.stroke();
  c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(0, -17 * u, 2.2 * u, 0, TAU); c.fill();
  void t;
  c.restore();
}

function drawHook(c: Ctx, x: number, y: number, u: number): void {
  c.strokeStyle = '#d7dde6'; c.lineWidth = 2 * u; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x, y - 8 * u); c.lineTo(x, y + 2 * u); c.arc(x - 4 * u, y + 2 * u, 4 * u, 0, Math.PI * 0.95); c.stroke();
  // the bait: a pink worm
  c.strokeStyle = '#ff8fa3'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(x - 7 * u, y + 3 * u); c.quadraticCurveTo(x - 4 * u, y + 9 * u, x - 9 * u, y + 8 * u); c.stroke();
}

// ── The bar for the fight ───────────────────────────────────────────────────────

export function drawFightBar(c: Ctx, L: Layout, g: Game, t: number): void {
  const f = g.fight;
  if (!f) return;
  const { u, barX, barTop, barH } = L;
  const w = 28 * u, x = barX - w / 2;
  const yOf = (v: number) => barTop + barH * (1 - v);
  c.save();
  rrect(c, x - 4 * u, barTop - 6 * u, w + 8 * u + 18 * u, barH + 12 * u, 10 * u); c.fillStyle = 'rgba(8,28,52,.62)'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1.5; c.stroke();
  // the water inside, with marks
  rrect(c, x, barTop, w, barH, 7 * u); c.fillStyle = 'rgba(80,190,230,.35)'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.25)'; c.lineWidth = 1;
  for (let i = 1; i < 10; i++) { c.beginPath(); c.moveTo(x, barTop + barH * i / 10); c.lineTo(x + (i % 5 === 0 ? 10 : 6) * u, barTop + barH * i / 10); c.stroke(); }
  // the zone
  const zt = yOf(f.z + f.size / 2), zh = f.size * barH;
  const inside = Math.abs(f.f - f.z) <= f.size / 2;
  rrect(c, x - 1.5 * u, zt, w + 3 * u, zh, 6 * u); c.fillStyle = inside ? 'rgba(110,230,120,.78)' : 'rgba(110,230,120,.5)'; c.fill();
  c.lineWidth = 2.2; c.strokeStyle = inside ? '#2d9a3a' : '#3fbf50'; c.stroke();
  // the fish
  drawFish(c, g.fight!.fish, x + w / 2, yOf(f.f), 1, 0.36 * u, t, 'bar');
  // the line filling up beside it
  const px = x + w + 5 * u, pw = 9 * u;
  rrect(c, px, barTop, pw, barH, 4 * u); c.fillStyle = 'rgba(0,0,0,.4)'; c.fill();
  const ph = barH * clamp(f.p, 0, 1);
  const pg = c.createLinearGradient(0, barTop + barH, 0, barTop);
  pg.addColorStop(0, '#ff8a4a'); pg.addColorStop(0.5, '#ffd24a'); pg.addColorStop(1, '#7be06a');
  rrect(c, px, barTop + barH - ph, pw, ph, 4 * u); c.fillStyle = pg; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.2; rrect(c, px, barTop, pw, barH, 4 * u); c.stroke();
  c.restore();
}

// ── Effects ─────────────────────────────────────────────────────────────────────

export function addFx(list: Fx[], f: Partial<Fx> & Pick<Fx, 'k' | 'x' | 'y'>): void {
  if (list.length > 220) list.shift();
  list.push({ vx: 0, vy: 0, g: 0, life: 1, max: 1, size: 3, color: '#fff', ...f });
}

/** What the game says happened, as things to see. */
export function eventFx(list: Fx[], L: Layout, g: Game, e: TokoEvent, rnd: () => number, tip: { x: number; y: number }): void {
  const hk = hookPx(L, g.hook);
  const u = L.u;
  switch (e.type) {
    case 'splash':
      for (let i = 0; i < 12; i++) addFx(list, { k: 'drop', x: hk.x, y: L.waterY, vx: (rnd() - 0.5) * 120 * u, vy: -(80 + rnd() * 120) * u, g: 520 * u, life: 0.7, max: 0.7, size: (1.5 + rnd() * 2) * u, color: '#d6f3ff' });
      addFx(list, { k: 'ripple', x: hk.x, y: L.waterY, life: 1.2, max: 1.2, size: 10 * u, color: '#ffffff' });
      break;
    case 'nibble': addFx(list, { k: 'ripple', x: hk.x, y: L.waterY, life: 0.8, max: 0.8, size: 6 * u, color: '#ffffff' }); break;
    case 'bite': for (let i = 0; i < 6; i++) addFx(list, { k: 'drop', x: hk.x, y: L.waterY, vx: (rnd() - 0.5) * 80 * u, vy: -(60 + rnd() * 80) * u, g: 520 * u, life: 0.5, max: 0.5, size: 2 * u, color: '#d6f3ff' }); break;
    case 'catch':
      for (let i = 0; i < 12; i++) addFx(list, { k: 'drop', x: hk.x, y: L.waterY, vx: (rnd() - 0.5) * 140 * u, vy: -(90 + rnd() * 140) * u, g: 520 * u, life: 0.7, max: 0.7, size: (1.5 + rnd() * 2) * u, color: '#d6f3ff' });
      for (let i = 0; i < (e.fish === 'golden' ? 22 : 10); i++) addFx(list, { k: 'star', x: tip.x, y: tip.y - 20 * u, vx: (rnd() - 0.5) * 220 * u, vy: -(60 + rnd() * 180) * u, g: 360 * u, life: 1, max: 1, size: (3 + rnd() * 3) * u, color: e.fish === 'golden' ? '#ffe46a' : '#ffffff' });
      addFx(list, { k: 'text', x: L.tokoX + 26 * u, y: L.dockTop - L.tokoH * 1.05, vy: -34 * u, life: 1.4, max: 1.4, size: 20 * u, color: e.perfect ? '#ffe46a' : '#ffffff', text: `+${e.points}` });
      break;
    case 'escape': for (let i = 0; i < 8; i++) addFx(list, { k: 'drop', x: hk.x, y: L.waterY, vx: (rnd() - 0.5) * 140 * u, vy: -(70 + rnd() * 90) * u, g: 520 * u, life: 0.6, max: 0.6, size: 2 * u, color: '#d6f3ff' }); break;
    default: break;
  }
}

export function updateFx(list: Fx[], dt: number): void {
  for (const f of list) { f.life -= dt; f.x += f.vx * dt; f.y += f.vy * dt; f.vy += f.g * dt; }
  for (let i = list.length - 1; i >= 0; i--) if (list[i]!.life <= 0) list.splice(i, 1);
}

function drawFx(c: Ctx, list: Fx[], font: string): void {
  for (const f of list) {
    const k = clamp(f.life / f.max, 0, 1);
    c.save(); c.globalAlpha = k;
    switch (f.k) {
      case 'drop': c.fillStyle = f.color; c.beginPath(); c.arc(f.x, f.y, f.size, 0, TAU); c.fill(); break;
      case 'ripple': c.strokeStyle = f.color; c.lineWidth = 1.6; c.beginPath(); c.ellipse(f.x, f.y, f.size + (1 - k) * f.size * 5, (f.size + (1 - k) * f.size * 5) * 0.28, 0, 0, TAU); c.stroke(); break;
      case 'star': c.translate(f.x, f.y); c.rotate((1 - k) * 6); c.fillStyle = f.color; c.beginPath(); for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? f.size * 0.45 : f.size; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); break;
      case 'text': c.font = `900 ${Math.round(f.size)}px ${font}`; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = INK; c.lineJoin = 'round'; c.strokeText(f.text ?? '', f.x, f.y); c.fillStyle = f.color; c.fillText(f.text ?? '', f.x, f.y); break;
      case 'ring': c.strokeStyle = f.color; c.lineWidth = 3; c.beginPath(); c.arc(f.x, f.y, f.size + (1 - k) * f.size * 3, 0, TAU); c.stroke(); break;
      case 'bubble': c.fillStyle = f.color; c.beginPath(); c.arc(f.x, f.y, f.size, 0, TAU); c.fill(); break;
    }
    c.restore();
  }
}

// ── The moving parts ────────────────────────────────────────────────────────────

export function stepScene(sc: Scene, L: Layout, g: Game, dt: number, lively = false): void {
  sc.t += dt;
  // now and then one of them jumps, for the look of it
  if (sc.t >= sc.leapAt) {
    sc.leapAt = sc.t + (lively ? 1.4 : 5.5) + (sc.t * 7.31 % 1) * (lively ? 2 : 6);
    const kind = (['small', 'common', 'shiny', 'common'] as FishId[])[Math.floor((sc.t * 13.7) % 4)]!;
    const x = L.W * (0.3 + (sc.t * 3.17 % 1) * 0.6);
    sc.leaps.push({ x, t0: sc.t, dir: (sc.t * 5.9 % 1) < 0.5 ? -1 : 1, kind, ended: false });
    addFx(sc.fx, { k: 'ripple', x, y: L.waterY, life: 1, max: 1, size: 8 * L.u, color: '#ffffff' });
    for (let i = 0; i < 6; i++) addFx(sc.fx, { k: 'drop', x, y: L.waterY, vx: (((i * 37) % 11) - 5) * 14 * L.u, vy: -(60 + (i * 29) % 70) * L.u, g: 520 * L.u, life: 0.6, max: 0.6, size: 1.8 * L.u, color: '#d6f3ff' });
  }
  for (const lp of sc.leaps) {
    if (!lp.ended && sc.t - lp.t0 >= 1.0) {
      lp.ended = true;
      addFx(sc.fx, { k: 'ripple', x: lp.x + lp.dir * 70 * L.u, y: L.waterY, life: 1, max: 1, size: 8 * L.u, color: '#ffffff' });
      for (let i = 0; i < 5; i++) addFx(sc.fx, { k: 'drop', x: lp.x + lp.dir * 70 * L.u, y: L.waterY, vx: (((i * 41) % 11) - 5) * 14 * L.u, vy: -(50 + (i * 31) % 60) * L.u, g: 520 * L.u, life: 0.5, max: 0.5, size: 1.6 * L.u, color: '#d6f3ff' });
    }
  }
  sc.leaps = sc.leaps.filter(lp => sc.t - lp.t0 < 1.2);
  const hk = hookPx(L, g.hook);
  for (const s of sc.swimmers) {
    s.phase += dt;
    const want = g.phase === 'wait' && g.target?.friends && s.size < 0.8;
    s.toHook = !!want;
    if (s.toHook) {
      const tx = hk.x / L.W + (Math.sin(s.phase * 0.9) * 0.06), ty = clamp(g.hook.depth + Math.sin(s.phase * 1.3) * 0.12, 0.05, 0.95);
      s.dir = tx > s.x ? 1 : -1;
      s.x += (tx - s.x) * Math.min(1, dt * 0.9); s.y += (ty - s.y) * Math.min(1, dt * 0.9);
    } else {
      s.x += s.dir * s.speed * dt;
      s.y += Math.sin(s.phase * 0.7) * 0.01 * dt;
      if (s.x > 1.06) { s.dir = -1; } else if (s.x < 0.12) { s.dir = 1; }
      s.y = clamp(s.y, 0.08, 0.95);
    }
  }
  updateFx(sc.fx, dt);
}

// ── The whole picture ───────────────────────────────────────────────────────────

/** Where Toko's head is, for the speech above it: in pixels. */
export function headTop(L: Layout): { x: number; y: number } { return { x: L.tokoX + L.tokoH * 0.04, y: L.dockTop - L.tokoH * 1.07 }; }

export function drawFrame(c: Ctx, L: Layout, g: Game, sc: Scene, font: string, dpr: number, opts: { hint?: boolean } = {}): { tip: { x: number; y: number } } {
  const { W, H, u } = L;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, W, H);
  drawSky(c, L, sc);
  drawPark(c, L, sc.t, font);
  drawWater(c, L, sc);
  drawSwimmers(c, L, sc);
  // the ones that leap out of it
  for (const lp of sc.leaps) {
    const k = (sc.t - lp.t0) / 1.0;
    if (k < 0 || k > 1) continue;
    const x = lp.x + lp.dir * 70 * u * k, y = L.waterY - Math.sin(k * Math.PI) * 78 * u;
    const rot = Math.atan2(-Math.cos(k * Math.PI) * 78 * u * Math.PI, 70 * u * lp.dir) * (lp.dir > 0 ? 1 : -1) * 0.5;
    c.save(); c.translate(x, y); c.rotate(lp.dir > 0 ? -Math.cos(k * Math.PI) * 0.9 : Math.cos(k * Math.PI) * 0.9); void rot;
    drawFish(c, lp.kind, 0, 0, lp.dir, 0.9 * u, sc.t, 'swim');
    c.restore();
  }

  const hk = hookPx(L, g.hook);
  const tg = g.target;
  // the fish that is coming, or biting, or on the hook
  let bobDip = Math.sin(sc.t * 2.2) * 1.2 * u;
  let fishAt: { x: number; y: number; dir: 1 | -1; mood: 'swim' | 'nibble' | 'bite' } | null = null;
  if (g.phase === 'wait' && tg) {
    const k = clamp(g.waitT / tg.biteAt, 0, 1);
    const e = ease(Math.pow(k, 0.7));
    const fx = lerp(tg.fromX * W, hk.x + (tg.fromX < g.hook.x ? -1 : 1) * 24 * u, e), fy = lerp(L.waterY + L.waterH * (0.12 + 0.7 * tg.fromDepth), hk.y, e);
    const near = tg.nibbled > 0 && g.waitT - (tg.nibbles[tg.nibbled - 1] ?? -9) < 0.28;
    fishAt = { x: fx + Math.sin(sc.t * 2.5) * 3 * u * (1 - e), y: fy, dir: (tg.fromX < g.hook.x ? 1 : -1), mood: near ? 'nibble' : 'swim' };
    if (near) bobDip = 4 * u + Math.sin(g.phaseT * 60) * 1.5 * u;
  } else if (g.phase === 'bite' && tg) {
    fishAt = { x: hk.x + (tg.fromX < g.hook.x ? -1 : 1) * 20 * u, y: hk.y, dir: (tg.fromX < g.hook.x ? 1 : -1), mood: 'bite' };
    bobDip = 13 * u;
  } else if (g.phase === 'fight') bobDip = 9 * u + Math.sin(sc.t * 30) * 2 * u;

  const pose = poseFor(g, sc.t, sc.talking);
  // the rod tip is needed before the line, and Toko must be drawn over the dock but under his own line: two passes
  c.save();
  const tipProbe = drawTokoProbe(L, pose);
  c.restore();

  const showLine = g.phase !== 'idle' && g.phase !== 'early' && g.phase !== 'land' && g.phase !== 'junk' && g.phase !== 'escape' && g.phase !== 'over';
  if (fishAt && tg) {
    const kind = tg.fish ?? null;
    if (kind) drawFish(c, kind, fishAt.x, fishAt.y, fishAt.dir, 0.9 * u, sc.t, fishAt.mood);
    else if (tg.junk) drawJunk(c, tg.junk, fishAt.x, fishAt.y, 0.9 * u, Math.sin(sc.t) * 0.2);
  }
  // the line comes first from the rod, floats on the surface, then goes down to the hook
  if (showLine || g.phase === 'cast') {
    const tipIn = tipProbe;
    let bx = hk.x, by = L.waterY;
    if (g.phase === 'cast') {
      const k = clamp(g.phaseT / CAST_T, 0, 1);
      const f = k < 0.4 ? 0 : ease((k - 0.4) / 0.6);
      bx = lerp(tipIn.x + 6 * u, hk.x, f); by = lerp(tipIn.y - 20 * u, L.waterY, f) - Math.sin(f * Math.PI) * 60 * u;
    }
    const tight = g.phase === 'fight' || g.phase === 'bite';
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = Math.max(1, 1.2 * u); c.beginPath();
    c.moveTo(tipIn.x, tipIn.y);
    const sag = tight ? 6 * u : 22 * u;
    c.quadraticCurveTo((tipIn.x + bx) / 2, Math.max(tipIn.y, by) + sag, bx, by + (g.phase === 'cast' ? 0 : bobDip - 8 * u));
    c.stroke();
    if (g.phase !== 'cast') {
      c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = Math.max(1, 1 * u); c.beginPath(); c.moveTo(hk.x, L.waterY + bobDip); c.lineTo(hk.x, hk.y - 8 * u); c.stroke();
      drawHook(c, hk.x, hk.y, u);
      drawBobber(c, hk.x, L.waterY, u, bobDip, sc.t);
      if (g.phase === 'fight' && g.fight) drawFish(c, g.fight.fish, hk.x + 8 * u, hk.y + 4 * u, -1, 0.9 * u, sc.t, 'hooked');
    } else drawBobber(c, bx, by, u, 0, sc.t);
  }

  // the dock, the sign and Toko
  drawDock(c, L, sc, font);
  const tip = drawToko(c, L.tokoX, L.dockTop, L.tokoH, pose, sc.t);
  // the bucket, with a tail or two out of it
  drawBucket(c, L, g, sc.t);

  // what is landed comes up to the rod, is held there while he talks to it, and goes into the bucket;
  // rubbish is held up the same way, looked at, and thrown back
  if (g.phase === 'land' && g.last?.fish) {
    const k = g.phaseT / LAND_T;
    const hang = { x: tip.x + Math.sin(sc.t * 5) * 4 * u, y: tip.y + 30 * u };
    let px: number, py: number, rot = 0;
    if (k < 0.3) { const e = ease(k / 0.3); px = lerp(hk.x, hang.x, e); py = lerp(hk.y, hang.y, e) - Math.sin(e * Math.PI) * 70 * u; rot = lerp(0, -1.4, e); }
    else if (k < 0.62) { px = hang.x; py = hang.y; rot = -1.4 + Math.sin(sc.t * 9) * 0.25; }
    else if (k < 0.86) { const e = ease((k - 0.62) / 0.24); px = lerp(hang.x, L.bucketX, e); py = lerp(hang.y, L.dockTop - 14 * u, e) - Math.sin(e * Math.PI) * 30 * u; rot = lerp(-1.4, -0.4, e); }
    else { px = L.bucketX; py = L.dockTop + 200; }
    if (py < L.H + 50) {
      if (k >= 0.3 && k < 0.62) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = Math.max(1, 1.2 * u); c.beginPath(); c.moveTo(tip.x, tip.y); c.lineTo(px, py - 14 * u); c.stroke(); }
      c.save(); c.translate(px, py); c.rotate(rot); drawFish(c, g.last.fish, 0, 0, 1, 0.95 * u, sc.t, 'hooked'); c.restore();
    }
  } else if (g.phase === 'junk' && g.last?.junk) {
    const k = g.phaseT / JUNK_T;
    const hang = { x: tip.x + Math.sin(sc.t * 4) * 5 * u, y: tip.y + 28 * u };
    let px: number, py: number, rot = 0;
    if (k < 0.32) { const e = ease(k / 0.32); px = lerp(hk.x, hang.x, e); py = lerp(hk.y, hang.y, e) - Math.sin(e * Math.PI) * 70 * u; rot = e * 3; }
    else if (k < 0.78) { px = hang.x; py = hang.y; rot = Math.sin(sc.t * 4) * 0.3; }
    else { const e = ease((k - 0.78) / 0.22); px = lerp(hang.x, L.tokoX - L.tokoH * 0.6, e); py = lerp(hang.y, L.waterY + 40 * u, e) - Math.sin(e * Math.PI) * 50 * u; rot = e * 8; }
    if (k >= 0.32 && k < 0.78) { c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = Math.max(1, 1.2 * u); c.beginPath(); c.moveTo(tip.x, tip.y); c.lineTo(px, py - 12 * u); c.stroke(); }
    drawJunk(c, g.last.junk, px, py, 1.1 * u, rot);
  } else if (g.phase === 'escape' && g.last?.fish) {
    const k = clamp(g.phaseT / ESC_AIR, 0, 1);
    drawFish(c, g.last.fish, hk.x + k * 90 * u, hk.y - k * 24 * u + Math.sin(k * Math.PI) * -18 * u, 1, 0.9 * u, sc.t, 'swim');
  }
  drawFx(c, sc.fx, font);
  if (g.phase === 'fight') drawFightBar(c, L, g, sc.t);
  // the moment to press: a red mark over the float, and over his head
  if (g.phase === 'bite') {
    const pulse = 1 + Math.sin(sc.t * 22) * 0.12;
    drawBang(c, hk.x, L.waterY - 52 * u, 17 * u * pulse, font);
    drawBang(c, L.tokoX + L.tokoH * 0.2, L.dockTop - L.tokoH * 1.12, 12 * u * pulse, font);
  }
  void opts;
  return { tip };
}

const ESC_AIR = 0.9;

/** The tip of the rod is where the line is tied: worked out the same way as when he is drawn, without drawing. */
function drawTokoProbe(L: Layout, p: Pose): { x: number; y: number } {
  const s = L.tokoH / 100;
  const gx = p.handF[0], gy = p.handF[1];
  const ang = p.rodA, rodL = 74, sag = p.bend * 34;
  const tipX = gx + Math.cos(ang) * rodL * 0.97 + Math.sin(ang) * sag * -0.2, tipY = gy + Math.sin(ang) * rodL * 0.97 + sag * 0.55;
  // the body leans from the hips: a rotation about (0, -48)
  const dx = tipX, dy = tipY + 48;
  const cs = Math.cos(p.lean), sn = Math.sin(p.lean);
  const rx = dx * cs - dy * sn, ry = dx * sn + dy * cs - 48;
  return { x: L.tokoX + (rx + (p.shake ? 0 : 0)) * s, y: L.dockTop - p.hop * s + ry * s };
}

/** The mark that says: now. */
function drawBang(c: Ctx, x: number, y: number, r: number, font: string): void {
  c.save();
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = '#e0392e'; c.fill(); c.lineWidth = 3; c.strokeStyle = '#ffffff'; c.stroke();
  c.beginPath(); c.moveTo(x - r * 0.3, y + r * 0.95); c.lineTo(x + r * 0.3, y + r * 0.95); c.lineTo(x, y + r * 1.5); c.closePath(); c.fillStyle = '#e0392e'; c.fill();
  c.fillStyle = '#fff'; c.font = `900 ${Math.round(r * 1.5)}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', x, y + r * 0.08);
  c.restore();
}

function drawBucket(c: Ctx, L: Layout, g: Game, t: number): void {
  const { u, bucketX, dockTop } = L;
  const x = bucketX, y = dockTop;
  c.save(); c.translate(x, y);
  // the fish in it: tails up
  const n = Math.min(5, g.n);
  for (let i = 0; i < n; i++) {
    c.save(); c.translate((i - (n - 1) / 2) * 6 * u, -16 * u); c.rotate(-0.3 + i * 0.15 + Math.sin(t * 3 + i) * 0.05);
    c.beginPath(); c.moveTo(0, 6 * u); c.lineTo(-5 * u, -8 * u); c.lineTo(5 * u, -8 * u); c.closePath(); paint(c, '#9fcbe4', 1.2);
    c.restore();
  }
  c.beginPath(); c.moveTo(-14 * u, -20 * u); c.lineTo(14 * u, -20 * u); c.lineTo(11 * u, 0); c.lineTo(-11 * u, 0); c.closePath(); paint(c, '#b8c2d0', 1.8);
  c.strokeStyle = INK; c.lineWidth = 1.2 * u; c.beginPath(); c.moveTo(-14 * u, -17 * u); c.lineTo(14 * u, -17 * u); c.stroke();
  c.strokeStyle = '#6b7a90'; c.lineWidth = 2 * u; c.beginPath(); c.arc(0, -20 * u, 14 * u, Math.PI, TAU); c.stroke();
  c.restore();
}
