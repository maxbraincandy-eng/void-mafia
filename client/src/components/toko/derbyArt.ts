/**
 * ბადის დერბი — everything on the lake that is a picture, drawn from paths and nothing else.
 *
 * No images are loaded: the water, the herrings in their six kinds, the rubbish, the bubbles, the net and the sparks
 * are all a handful of curves with an ink outline round them (the same outline as the old pond's, so Toko and his
 * herrings are still themselves), sharp at every size and free to download. Everything is drawn in lake units — 600
 * wide, 800 deep — with the canvas already scaled to fit; widths are in those units too.
 *
 * Nothing here knows the rules: it is handed where a thing is and what it is doing.
 */

import type { Kind, FishKind, BubbleKind, Swimmer } from './derbyCore';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
export const INK = '#1f2a3a';
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

function ell(c: Ctx, x: number, y: number, rx: number, ry: number, rot = 0): void { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); }
function paint(c: Ctx, fill: string | CanvasGradient | null, lw = 1.6): void {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw > 0) { c.lineWidth = lw; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}

// ── The water ───────────────────────────────────────────────────────────────────

/** A number from an index, always the same: scatter without a random generator to keep. */
const hash = (i: number): number => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

/**
 * The lake: shallows at the top, deep water at the bottom, light coming through, reeds on the floor. `hour` is how far
 * into the golden hour it is (0 → 1): the water warms, and the sun's glints come out.
 */
export function drawLake(c: Ctx, W: number, H: number, time: number, hour: number): void {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, lerpColor([128, 232, 224], [255, 214, 120], hour * 0.55));
  g.addColorStop(0.22, lerpColor([54, 188, 214], [255, 170, 96], hour * 0.5));
  g.addColorStop(0.62, lerpColor([22, 124, 190], [226, 110, 110], hour * 0.4));
  g.addColorStop(1, lerpColor([10, 62, 128], [120, 56, 110], hour * 0.4));
  c.fillStyle = g; c.fillRect(0, 0, W, H);

  // light coming down through the water
  c.save();
  for (let i = 0; i < 5; i++) {
    const x0 = W * (0.06 + i * 0.22) + Math.sin(time * 0.35 + i * 1.7) * 26;
    const rg = c.createLinearGradient(0, 0, 0, H * 0.9);
    rg.addColorStop(0, `rgba(255,255,255,${0.2 + hour * 0.1})`); rg.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = rg; c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 + 54, 0); c.lineTo(x0 + 170, H * 0.9); c.lineTo(x0 + 70, H * 0.9); c.closePath(); c.fill();
  }
  c.restore();

  // plankton, drifting up very slowly
  c.fillStyle = 'rgba(255,255,255,.35)';
  for (let i = 0; i < 34; i++) {
    const x = (hash(i) * W + Math.sin(time * 0.3 + i) * 10 + W) % W;
    const y = (hash(i + 99) * H - time * (4 + hash(i + 7) * 6) + H * 4) % H;
    c.beginPath(); c.arc(x, y, 1 + hash(i + 3) * 1.6, 0, TAU); c.fill();
  }

  // the floor: sand, pebbles and reeds
  const fy = H - 46;
  const sg = c.createLinearGradient(0, fy, 0, H);
  sg.addColorStop(0, 'rgba(214,190,128,0)'); sg.addColorStop(1, lerpColor([186, 160, 104], [170, 110, 80], hour * 0.4));
  c.fillStyle = sg; c.fillRect(0, fy, W, H - fy);
  c.fillStyle = 'rgba(0,0,0,.14)';
  for (let i = 0; i < 16; i++) { ell(c, hash(i + 40) * W, H - 6 - hash(i + 60) * 22, 5 + hash(i) * 7, 2.4 + hash(i + 9) * 2.2); c.fill(); }
  c.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const x = 18 + i * (W / 13.5), h = 44 + hash(i + 11) * 58, sway = Math.sin(time * 1.1 + i * 0.9) * 8;
    c.strokeStyle = i % 2 ? '#1f8f6a' : '#2fb27a'; c.lineWidth = 4 + hash(i + 5) * 3;
    c.beginPath(); c.moveTo(x, H + 4); c.quadraticCurveTo(x + sway * 0.5, H - h * 0.5, x + sway, H - h); c.stroke();
  }

  // the surface: a bright edge with foam, two waves, lily pads
  for (const [amp, sp, col, off] of [[3.2, 1.7, 'rgba(255,255,255,.55)', 24], [2.2, 2.4, 'rgba(255,255,255,.34)', 34]] as const) {
    c.strokeStyle = col; c.lineWidth = 3; c.beginPath();
    for (let x = 0; x <= W; x += 10) { const y = off + Math.sin(x * 0.034 + time * sp) * amp; if (x === 0) c.moveTo(x, y); else c.lineTo(x, y); }
    c.stroke();
  }
  const sf = c.createLinearGradient(0, 0, 0, 40);
  sf.addColorStop(0, 'rgba(255,255,255,.5)'); sf.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = sf; c.fillRect(0, 0, W, 40);
  for (const [px, py, r] of [[70, 12, 17], [338, 8, 14], [536, 14, 18], [214, 4, 11]] as const) {
    const bob = Math.sin(time * 1.3 + px) * 1.4;
    c.save(); c.translate(px, py + bob); ell(c, 0, 0, r, r * 0.46); paint(c, '#3aa25a', 1.4);
    c.beginPath(); c.moveTo(0, 0); c.lineTo(r * 0.9, -2); c.strokeStyle = '#1f6a3a'; c.lineWidth = 1.2; c.stroke(); c.restore();
  }

  // the sun's glints, in the golden hour
  if (hour > 0) {
    c.save(); c.globalAlpha = hour;
    const rg = c.createRadialGradient(W * 0.82, 0, 10, W * 0.82, 0, W * 0.9);
    rg.addColorStop(0, 'rgba(255,236,150,.55)'); rg.addColorStop(1, 'rgba(255,200,90,0)');
    c.fillStyle = rg; c.fillRect(0, 0, W, H);
    c.fillStyle = 'rgba(255,255,255,.8)';
    for (let i = 0; i < 12; i++) {
      const k = (time * 0.7 + hash(i) * 3) % 1;
      const x = hash(i + 20) * W, y = 50 + hash(i + 30) * (H - 160);
      c.globalAlpha = hour * Math.sin(k * Math.PI);
      c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x + 1.8, y - 1.8); c.lineTo(x + 7, y); c.lineTo(x + 1.8, y + 1.8); c.lineTo(x, y + 7); c.lineTo(x - 1.8, y + 1.8); c.lineTo(x - 7, y); c.lineTo(x - 1.8, y - 1.8); c.closePath(); c.fill();
    }
    c.restore();
  }
}

function lerpColor(a: [number, number, number], b: [number, number, number], k: number): string {
  const t = clamp(k, 0, 1);
  return `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
}

// ── The herrings, and what is not one ───────────────────────────────────────────

interface FishLook { L: number; H: number; back: string; belly: string; fin: string; line: string; stripe?: string; spots?: string; whiskers?: number; glow?: string }
const LOOK: Record<FishKind, FishLook> = {
  sprat:   { L: 36, H: 14, back: '#7bb6d8', belly: '#f2f8fc', fin: '#9fcbe4', line: '#4e86a8' },
  red:     { L: 42, H: 17, back: '#e8553f', belly: '#ffd9c2', fin: '#ff8a6a', line: '#a8331f', stripe: 'rgba(255,255,255,.5)' },
  trout:   { L: 54, H: 16, back: '#5a9a5a', belly: '#f4f1d8', fin: '#7fb97a', line: '#2f6a37', stripe: '#ff8fb0', spots: 'rgba(30,70,40,.55)' },
  carp:    { L: 76, H: 36, back: '#c98a2e', belly: '#f5dc9a', fin: '#e6a84a', line: '#8a5a14', whiskers: 2 },
  golden:  { L: 38, H: 15, back: '#e3a000', belly: '#fff0a0', fin: '#ffd24a', line: '#a86f00', glow: 'rgba(255,225,110,.75)' },
  catfish: { L: 138, H: 50, back: '#4a5568', belly: '#aab4c0', fin: '#5f6b7c', line: '#2a323f', whiskers: 4 },
};

/** How much bigger than its kind a thing is to be drawn: so a big net does not look like it is catching dust. */
export const DRAW_SCALE = 1;

/**
 * A herring, side on, heading the way `dir` says. `wag` is a time in seconds (the tail), `wound` makes the big one flash.
 */
export function drawFish(c: Ctx, kind: FishKind, x: number, y: number, dir: 1 | -1, time: number, opts: { wound?: number; alpha?: number; scale?: number } = {}): void {
  const P = LOOK[kind];
  const s = opts.scale ?? 1;
  const L = P.L * s, H = P.H * s;
  const wag = Math.sin(time * (kind === 'golden' ? 16 : kind === 'catfish' ? 4 : 9) + x * 0.05) * 0.16;
  c.save();
  if (opts.alpha !== undefined) c.globalAlpha *= opts.alpha;
  c.translate(x, y); c.scale(dir, 1);
  if (P.glow) {
    const gr = c.createRadialGradient(0, 0, 2, 0, 0, L * 1.1);
    gr.addColorStop(0, P.glow); gr.addColorStop(1, 'rgba(255,225,110,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, L * 1.1, 0, TAU); c.fill();
  }
  const lw = Math.max(1.4, 2.2 * Math.min(1.4, s));
  // the tail
  c.save(); c.translate(-L * 0.4, 0); c.rotate(wag);
  c.beginPath(); c.moveTo(2, -H * 0.1); c.lineTo(-L * 0.26, -H * 0.5); c.quadraticCurveTo(-L * 0.14, 0, -L * 0.26, H * 0.5); c.lineTo(2, H * 0.1); c.closePath(); paint(c, P.fin, lw);
  c.restore();
  // the body
  c.beginPath();
  c.moveTo(L / 2, 0);
  c.quadraticCurveTo(L * 0.34, -H * 0.62, 0, -H * 0.54);
  c.quadraticCurveTo(-L * 0.3, -H * 0.44, -L * 0.42, -H * 0.1);
  c.lineTo(-L * 0.42, H * 0.1);
  c.quadraticCurveTo(-L * 0.3, H * 0.44, 0, H * 0.54);
  c.quadraticCurveTo(L * 0.34, H * 0.62, L / 2, 0);
  c.closePath();
  const bg = c.createLinearGradient(0, -H * 0.55, 0, H * 0.55);
  bg.addColorStop(0, P.back); bg.addColorStop(0.5, P.back); bg.addColorStop(0.64, P.belly); bg.addColorStop(1, P.belly);
  paint(c, bg, lw);
  if (P.stripe) { c.strokeStyle = P.stripe; c.lineWidth = Math.max(1.6, H * 0.12); c.lineCap = 'round'; c.beginPath(); c.moveTo(-L * 0.34, H * 0.02); c.quadraticCurveTo(0, -H * 0.06, L * 0.34, 0); c.stroke(); }
  if (P.spots) { c.fillStyle = P.spots; for (let i = 0; i < 7; i++) { c.beginPath(); c.arc(-L * 0.3 + i * L * 0.1, -H * 0.2 + (i % 2) * H * 0.14, H * 0.07, 0, TAU); c.fill(); } }
  // fins
  c.beginPath(); c.moveTo(-L * 0.06, -H * 0.52); c.lineTo(-L * 0.18, -H * 0.94); c.lineTo(L * 0.12, -H * 0.52); c.closePath(); paint(c, P.fin, lw * 0.9);
  c.beginPath(); c.moveTo(L * 0.02, H * 0.52); c.lineTo(-L * 0.1, H * 0.8); c.lineTo(L * 0.16, H * 0.52); c.closePath(); paint(c, P.fin, lw * 0.9);
  // the gill and a few scales
  c.strokeStyle = P.line; c.lineWidth = Math.max(1, lw * 0.6); c.lineCap = 'round';
  c.beginPath(); c.arc(L * 0.2, 0, H * 0.42, -1.1, 1.1); c.stroke();
  c.globalAlpha *= 0.5;
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(-L * 0.08 - i * L * 0.1, -H * 0.1, H * 0.2, 0.2, 2.9); c.stroke(); }
  c.globalAlpha /= 0.5;
  // the eye
  const ex = L * 0.34, ey = -H * 0.1, er = Math.max(2.2, H * 0.17);
  ell(c, ex, ey, er, er); paint(c, '#fff', Math.max(1, lw * 0.6)); c.fillStyle = INK; c.beginPath(); c.arc(ex + er * 0.25, ey, er * 0.52, 0, TAU); c.fill();
  // whiskers
  if (P.whiskers) {
    c.strokeStyle = INK; c.lineWidth = Math.max(1.2, lw * 0.8); c.lineCap = 'round';
    for (let i = 0; i < P.whiskers; i++) {
      const k = i % 2 ? 1 : -1, len = L * (0.2 + (i >> 1) * 0.12);
      c.beginPath(); c.moveTo(L * 0.5, H * 0.1 + (i >> 1) * 2); c.quadraticCurveTo(L * 0.5 + len * 0.6, H * 0.2 * k + Math.sin(time * 3 + i) * 3, L * 0.5 + len, H * 0.3 * k + Math.sin(time * 3 + i * 2) * 4 + H * 0.15); c.stroke();
    }
  }
  // the mouth
  c.strokeStyle = INK; c.lineWidth = Math.max(1, lw * 0.6);
  c.beginPath(); c.moveTo(L * 0.5, H * 0.02); c.lineTo(L * 0.42, H * 0.1); c.stroke();
  // a shine on the gold one
  if (kind === 'golden') { const k = (time * 0.9) % 1; c.globalAlpha *= 0.9; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(lerp(-L * 0.3, L * 0.3, k), -H * 0.1, H * 0.1, H * 0.34, 0.5, 0, TAU); c.fill(); c.globalAlpha /= 0.9; }
  // wounded: it goes red, and flashes
  if (opts.wound && opts.wound > 0) {
    c.globalAlpha *= 0.28 + 0.2 * Math.sin(time * 14); c.fillStyle = '#ff2d4a';
    c.beginPath(); c.ellipse(0, 0, L * 0.5, H * 0.58, 0, 0, TAU); c.fill();
  }
  c.restore();
}

/** Rubbish, and the two that are neither fish nor rubbish: a boot, a tin, a duck on the top, a puffer. */
export function drawJunk(c: Ctx, kind: 'boot' | 'can' | 'duck' | 'puffer', x: number, y: number, dir: 1 | -1, time: number, opts: { alpha?: number; swell?: number } = {}): void {
  c.save();
  if (opts.alpha !== undefined) c.globalAlpha *= opts.alpha;
  c.translate(x, y);
  c.lineJoin = 'round'; c.lineCap = 'round';
  if (kind === 'boot') {
    c.rotate(Math.sin(time * 1.4 + x * 0.02) * 0.25 - 0.25); c.scale(dir * 1.3, 1.3);
    c.beginPath(); c.moveTo(-15, -12); c.lineTo(-3, -12); c.lineTo(-1, -3); c.quadraticCurveTo(14, -2, 17, 6); c.lineTo(17, 10); c.lineTo(-15, 10); c.closePath(); paint(c, '#8b5a2b', 2);
    c.fillStyle = '#4a2e14'; c.fillRect(-15, 7, 32, 4);
    c.strokeStyle = '#f4e3b8'; c.lineWidth = 1.4; for (const k of [-10, -7, -4]) { c.beginPath(); c.moveTo(-8, k + 2); c.lineTo(-2, k + 3); c.stroke(); }
  } else if (kind === 'can') {
    c.rotate(Math.sin(time * 1.8 + x * 0.03) * 0.5 + 0.6); c.scale(1.25, 1.25);
    c.beginPath(); c.rect(-9, -13, 18, 26); paint(c, '#b9c2cc', 2);
    c.fillStyle = '#d94a3a'; c.fillRect(-9, -5, 18, 9); c.strokeStyle = INK; c.lineWidth = 1.2; c.strokeRect(-9, -5, 18, 9);
    c.fillStyle = '#e8edf2'; ell(c, 0, -13, 9, 3); c.fill(); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.7)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-5, -10); c.lineTo(-5, 11); c.stroke();
  } else if (kind === 'duck') {
    // swimming on the top: bobbing, with a ripple under it
    const bob = Math.sin(time * 2.4 + x * 0.04) * 2.2;
    c.translate(0, bob); c.scale(dir * 1.35, 1.35);
    c.fillStyle = 'rgba(255,255,255,.5)'; ell(c, 0, 12, 24, 4); c.fill();
    c.beginPath(); c.moveTo(-18, 4); c.quadraticCurveTo(-24, -8, -8, -6); c.quadraticCurveTo(0, -8, 8, -6); c.quadraticCurveTo(22, 2, 16, 11); c.quadraticCurveTo(0, 17, -14, 12); c.closePath(); paint(c, '#ffd93a', 2);
    c.beginPath(); c.arc(11, -11, 9, 0, TAU); paint(c, '#ffd93a', 2);
    c.beginPath(); c.moveTo(18, -12); c.lineTo(27, -9); c.lineTo(18, -7); c.closePath(); paint(c, '#ff8a2a', 1.6);
    c.fillStyle = INK; c.beginPath(); c.arc(13, -14, 1.7, 0, TAU); c.fill();
    c.strokeStyle = '#e0a800'; c.lineWidth = 1.6; c.beginPath(); c.arc(-4, 2, 6, 0.2, 2.6); c.stroke();
  } else {
    const sw = (opts.swell ?? 0) + Math.sin(time * 6 + x * 0.1) * 0.06;
    c.scale(1 + sw, 1 + sw);
    // spikes first, then the body over them
    c.fillStyle = '#c47a14'; c.strokeStyle = INK; c.lineWidth = 1.6;
    for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + time * 0.4, r0 = 21, r1 = 30; c.beginPath(); c.moveTo(Math.cos(a - 0.14) * r0, Math.sin(a - 0.14) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.lineTo(Math.cos(a + 0.14) * r0, Math.sin(a + 0.14) * r0); c.closePath(); c.fill(); c.stroke(); }
    c.beginPath(); c.arc(0, 0, 23, 0, TAU); paint(c, '#f6c23e', 2);
    c.fillStyle = 'rgba(255,255,255,.55)'; ell(c, 0, 8, 14, 9); c.fill();
    c.save(); c.scale(dir, 1);
    ell(c, 9, -6, 6.6, 7.2); paint(c, '#fff', 1.4); c.fillStyle = INK; c.beginPath(); c.arc(11, -5.5, 3, 0, TAU); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2.4; c.beginPath(); c.moveTo(0, -13); c.lineTo(15, -14); c.stroke();
    ell(c, 15, 6, 6, 4.4); paint(c, '#ff7a6a', 1.6);
    c.restore();
  }
  c.restore();
}

// ── The bubbles that give a power ───────────────────────────────────────────────

const BUBBLE_TINT: Record<BubbleKind, { a: string; b: string }> = {
  big: { a: 'rgba(120,220,255,.9)', b: 'rgba(40,140,230,.9)' },
  quick: { a: 'rgba(255,240,120,.95)', b: 'rgba(255,170,30,.95)' },
  magnet: { a: 'rgba(255,150,170,.95)', b: 'rgba(220,40,80,.95)' },
  firework: { a: 'rgba(210,160,255,.95)', b: 'rgba(130,60,230,.95)' },
};

export function drawBubble(c: Ctx, kind: BubbleKind, x: number, y: number, time: number): void {
  const T = BUBBLE_TINT[kind];
  const r = 25 + Math.sin(time * 4 + x) * 1.2;
  c.save(); c.translate(x, y);
  const g = c.createRadialGradient(-r * 0.3, -r * 0.35, 2, 0, 0, r);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.35, T.a); g.addColorStop(1, T.b);
  c.beginPath(); c.arc(0, 0, r, 0, TAU); paint(c, g, 2.2);
  c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2.2; c.beginPath(); c.arc(0, 0, r - 4, -2.6, -1.2); c.stroke();
  // the picture in it
  c.strokeStyle = INK; c.fillStyle = '#fff'; c.lineWidth = 2; c.lineJoin = 'round'; c.lineCap = 'round';
  if (kind === 'big') {                                  // a wide net
    c.beginPath(); c.arc(0, 1, 11, 0, TAU); c.stroke();
    for (let i = -1; i <= 1; i++) { c.beginPath(); c.moveTo(-10, i * 5 + 1); c.lineTo(10, i * 5 + 1); c.moveTo(i * 5, -9); c.lineTo(i * 5, 11); c.stroke(); }
  } else if (kind === 'quick') {                         // a lightning bolt
    c.beginPath(); c.moveTo(3, -13); c.lineTo(-8, 2); c.lineTo(-1, 2); c.lineTo(-4, 13); c.lineTo(9, -3); c.lineTo(1, -3); c.closePath(); c.fill(); c.stroke();
  } else if (kind === 'magnet') {                        // a horseshoe magnet
    c.lineWidth = 6; c.strokeStyle = INK; c.beginPath(); c.moveTo(-8, 10); c.lineTo(-8, -2); c.arc(0, -2, 8, Math.PI, 0); c.lineTo(8, 10); c.stroke();
    c.lineWidth = 3.4; c.strokeStyle = '#e8354a'; c.beginPath(); c.moveTo(-8, 8); c.lineTo(-8, -2); c.arc(0, -2, 8, Math.PI, 0); c.lineTo(8, 8); c.stroke();
    c.fillStyle = '#fff'; c.fillRect(-10, 6, 4, 5); c.fillRect(6, 6, 4, 5);
  } else {                                               // a burst
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + time * 2; c.beginPath(); c.moveTo(Math.cos(a) * 3, Math.sin(a) * 3); c.lineTo(Math.cos(a) * 13, Math.sin(a) * 13); c.stroke(); }
    c.beginPath(); c.arc(0, 0, 3, 0, TAU); c.fill();
  }
  c.restore();
}

/** The small picture of a power, for the strip along the bottom. */
export function drawBubbleIcon(c: Ctx, kind: BubbleKind, x: number, y: number, r: number): void {
  c.save(); c.translate(x, y); c.scale(r / 25, r / 25);
  const T = BUBBLE_TINT[kind];
  const g = c.createRadialGradient(-8, -9, 2, 0, 0, 25);
  g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(0.4, T.a); g.addColorStop(1, T.b);
  c.beginPath(); c.arc(0, 0, 25, 0, TAU); paint(c, g, 3);
  c.restore();
}

// ── The net ─────────────────────────────────────────────────────────────────────

/**
 * A cast net seen from above: a rim, a mesh, and little weights round the edge. `open` is how spread it is (0 to 1:
 * a bundle in the air, a full circle on the water); `closed` is how drawn in it is (0 to 1: the hauling in).
 */
export function drawNet(c: Ctx, x: number, y: number, r: number, open: number, closed: number, spin: number, alpha = 1): void {
  if (alpha <= 0.01) return;
  const R = r * lerp(0.28, 1, open) * lerp(1, 0.52, closed);
  c.save(); c.globalAlpha *= alpha; c.translate(x, y); c.rotate(spin);
  // the mesh: spokes and rings
  c.strokeStyle = 'rgba(255,255,255,.88)'; c.lineWidth = 1.6; c.lineCap = 'round';
  const rings = 3, spokes = 10;
  for (let k = 1; k <= rings; k++) { c.beginPath(); c.arc(0, 0, R * (k / rings), 0, TAU); c.stroke(); }
  for (let i = 0; i < spokes; i++) { const a = (i / spokes) * TAU; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * R, Math.sin(a) * R); c.stroke(); }
  c.fillStyle = 'rgba(255,255,255,.12)'; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
  // the rim: a rope
  c.strokeStyle = INK; c.lineWidth = 5.4; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
  c.strokeStyle = '#e8c27a'; c.lineWidth = 3.2; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
  c.fillStyle = '#8a95a6'; c.strokeStyle = INK; c.lineWidth = 1.2;
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU; c.beginPath(); c.arc(Math.cos(a) * R, Math.sin(a) * R, 3.2, 0, TAU); c.fill(); c.stroke(); }
  c.restore();
}

/** Where a net will come down: a ring that does not hurt, and shows how wide it is. */
export function drawRing(c: Ctx, x: number, y: number, r: number, color: string, time: number, dashed = true): void {
  c.save(); c.translate(x, y); c.rotate(time * 1.4);
  c.strokeStyle = color; c.lineWidth = 2.6; c.lineCap = 'round';
  if (dashed) c.setLineDash([9, 7]);
  c.beginPath(); c.arc(0, 0, r, 0, TAU); c.stroke();
  c.setLineDash([]);
  c.lineWidth = 2; c.beginPath(); c.moveTo(-8, 0); c.lineTo(8, 0); c.moveTo(0, -8); c.lineTo(0, 8); c.stroke();
  c.restore();
}

// ── Sparks, drops, rings and the numbers that float up ──────────────────────────

interface Part { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; color: string; kind: 'drop' | 'spark' | 'bubble' | 'star' | 'confetti'; rot: number; vr: number }
interface Wave { x: number; y: number; r0: number; r1: number; life: number; max: number; color: string; w: number }
interface Float { x: number; y: number; text: string; color: string; size: number; life: number; max: number; vy: number; weight: number }

/** Everything that flies off when something is caught: updated by seconds, drawn in lake units. */
export class Fx {
  parts: Part[] = [];
  waves: Wave[] = [];
  floats: Float[] = [];
  shake = 0;
  flash = 0;
  /** The part of the lake's width that is on the screen: words are kept inside it. */
  keepIn: [number, number] = [0, 600];
  flashColor = '#fff';

  private add(p: Omit<Part, 'life' | 'rot' | 'vr'> & Partial<Pick<Part, 'rot' | 'vr'>>): void {
    if (this.parts.length > 420) this.parts.shift();
    this.parts.push({ rot: 0, vr: 0, ...p, life: p.max });
  }

  splash(x: number, y: number, r: number, n = 22): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 60 + Math.random() * 190;
      this.add({ x: x + Math.cos(a) * r * 0.5, y: y + Math.sin(a) * r * 0.5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70, max: 0.5 + Math.random() * 0.4, size: 2 + Math.random() * 3.4, color: 'rgba(255,255,255,.9)', kind: 'drop' });
    }
    this.waves.push({ x, y, r0: r * 0.55, r1: r * 1.4, life: 0.55, max: 0.55, color: 'rgba(255,255,255,.8)', w: 3 });
    this.waves.push({ x, y, r0: r * 0.3, r1: r * 1.0, life: 0.4, max: 0.4, color: 'rgba(255,255,255,.55)', w: 2 });
  }
  /** A fish brought up: scales and sparks of its colour. */
  pop(x: number, y: number, color: string, n = 12, stars = false): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, sp = 50 + Math.random() * 150;
      this.add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, max: 0.55 + Math.random() * 0.4, size: 2.4 + Math.random() * 3.4, color, kind: stars ? 'star' : 'spark', rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 12 });
    }
  }
  bubbles(x: number, y: number, n = 6): void {
    for (let i = 0; i < n; i++) this.add({ x: x + (Math.random() - 0.5) * 30, y: y + (Math.random() - 0.5) * 20, vx: (Math.random() - 0.5) * 24, vy: -40 - Math.random() * 50, max: 0.8 + Math.random() * 0.6, size: 2.4 + Math.random() * 3.4, color: 'rgba(255,255,255,.8)', kind: 'bubble' });
  }
  /** A shower of coloured paper, for a record and for the firework. */
  confetti(x: number, y: number, n = 40, spread = 260): void {
    const cols = ['#ffd24a', '#ff5d8a', '#5ad1ff', '#7dff9a', '#c084fc', '#ff9f43'];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4, sp = 120 + Math.random() * spread;
      this.add({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, max: 1.1 + Math.random() * 0.8, size: 3 + Math.random() * 4, color: cols[i % cols.length]!, kind: 'confetti', rot: Math.random() * TAU, vr: (Math.random() - 0.5) * 14 });
    }
  }
  ring(x: number, y: number, r0: number, r1: number, color: string, life = 0.5, w = 4): void { this.waves.push({ x, y, r0, r1, life, max: life, color, w }); }
  /** A picture behind a menu has no words on it. */
  mute = false;
  float(x: number, y: number, text: string, color: string, size = 22, life = 0.95, weight = 900): void {
    if (this.mute) return;
    if (this.floats.length > 24) this.floats.shift();
    const pad = Math.max(40, text.length * size * 0.36 + 6);
    const x2 = clamp(x, this.keepIn[0] + pad, Math.max(this.keepIn[0] + pad, this.keepIn[1] - pad));
    this.floats.push({ x: x2, y, text, color, size, life, max: life, vy: -52, weight });
  }
  bump(shake: number): void { this.shake = Math.max(this.shake, shake); }
  blink(color: string, amount = 0.4): void { this.flash = Math.max(this.flash, amount); this.flashColor = color; }

  update(dt: number): void {
    for (const p of this.parts) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      if (p.kind === 'drop' || p.kind === 'spark' || p.kind === 'star') p.vy += 420 * dt;
      else if (p.kind === 'confetti') { p.vy += 260 * dt; p.vx *= 1 - 1.4 * dt; }
    }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const w of this.waves) w.life -= dt;
    this.waves = this.waves.filter(w => w.life > 0);
    for (const f of this.floats) { f.life -= dt; f.y += f.vy * dt; f.vy *= 1 - 1.6 * dt; }
    this.floats = this.floats.filter(f => f.life > 0);
    this.shake = Math.max(0, this.shake - dt * 28);
    this.flash = Math.max(0, this.flash - dt * 2.6);
  }

  draw(c: Ctx): void {
    for (const w of this.waves) {
      const k = 1 - w.life / w.max;
      c.save(); c.globalAlpha = Math.max(0, 1 - k); c.strokeStyle = w.color; c.lineWidth = w.w * (1 - k * 0.6);
      c.beginPath(); c.arc(w.x, w.y, lerp(w.r0, w.r1, k), 0, TAU); c.stroke(); c.restore();
    }
    for (const p of this.parts) {
      const k = clamp(p.life / p.max, 0, 1);
      c.save(); c.globalAlpha = k; c.translate(p.x, p.y); c.rotate(p.rot);
      if (p.kind === 'drop') { c.fillStyle = p.color; c.beginPath(); c.ellipse(0, 0, p.size * 0.7, p.size, 0, 0, TAU); c.fill(); }
      else if (p.kind === 'bubble') { c.strokeStyle = p.color; c.lineWidth = 1.4; c.beginPath(); c.arc(0, 0, p.size, 0, TAU); c.stroke(); }
      else if (p.kind === 'confetti') { c.fillStyle = p.color; c.fillRect(-p.size, -p.size * 0.4, p.size * 2, p.size * 0.8); }
      else if (p.kind === 'star') {
        c.fillStyle = p.color; c.beginPath();
        for (let i = 0; i < 8; i++) { const r = i % 2 ? p.size * 0.45 : p.size * 1.5, a = (i / 8) * TAU; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
        c.closePath(); c.fill();
      } else { c.fillStyle = p.color; c.beginPath(); c.moveTo(0, -p.size); c.lineTo(p.size * 0.7, 0); c.lineTo(0, p.size); c.lineTo(-p.size * 0.7, 0); c.closePath(); c.fill(); }
      c.restore();
    }
    for (const f of this.floats) {
      const k = clamp(f.life / f.max, 0, 1);
      const pop = k > 0.85 ? lerp(0.6, 1.25, (1 - k) / 0.15) : 1;
      c.save(); c.globalAlpha = Math.min(1, k * 2.2); c.translate(f.x, f.y); c.scale(pop, pop);
      c.font = `${f.weight} ${f.size}px Rajdhani, "Noto Sans Georgian", system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = Math.max(3, f.size * 0.22); c.strokeStyle = INK; c.lineJoin = 'round'; c.strokeText(f.text, 0, 0);
      c.fillStyle = f.color; c.fillText(f.text, 0, 0);
      c.restore();
    }
  }
}

/** The direction a swimmer is heading, for drawing it: its speed, or — for the one that zig-zags — where it goes next. */
export function headingOf(s: Swimmer, here: { x: number; y: number }, ahead: { x: number; y: number } | null): 1 | -1 {
  if (s.path) return ahead && ahead.x < here.x ? -1 : 1;
  return s.vx < 0 ? -1 : 1;
}

export type { Kind };
