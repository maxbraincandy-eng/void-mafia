/**
 * სენსეის კუჭები — the world on the screen: sky, hills, ground, doors, flags, and the little
 * puffs and stars that go up when something happens. The people are in senseiDraw.ts.
 *
 * Everything is drawn from paths. The ground is painted once per world onto small hidden canvases
 * and stamped, so a screenful of tiles costs a screenful of copies, not a screenful of drawing.
 */

import { TS, Tile, type ThemeId, type GameEvent, type Spawn } from './senseiTypes.js';
import { tileAt, type Game, type Shot, type Ghost } from './senseiEngine.js';
import { drawItem, drawBody, drawEnemy, drawBoss, drawSensei, drawCap, drawStarPin, drawCapShape, drawKhinkali, drawNpc, INK } from './senseiDraw.js';
import { drawFish } from '../toko/tokoDraw.js';
import { bossBox } from './senseiBosses.js';
import { CHOMP, CHEF_NAME, TOKO_NAME } from './senseiText.js';
import { figureSvg } from '../yavela/yavelaArt.js';

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

// ── Palettes ───────────────────────────────────────────────────────────────────

interface Pal { sky: [string, string, string]; top: string; top2: string; fill: string; fill2: string; mortar: string; bricks: boolean; far: string; mid: string; near: string; glow: string }

const PAL: Record<ThemeId, Pal> = {
  village: { sky: ['#6fc3ff', '#b9e4ff', '#ffe9b8'], top: '#5dbb46', top2: '#88dc68', fill: '#a06c3f', fill2: '#865830', mortar: '#6a4326', bricks: false, far: '#9fb9d8', mid: '#6bb35a', near: '#3f8f3a', glow: '#fff3b0' },
  mountains: { sky: ['#5a7fd3', '#a9c5f3', '#eaf1fd'], top: '#f6f9ff', top2: '#cddfff', fill: '#76829f', fill2: '#616c89', mortar: '#4a5470', bricks: false, far: '#c7d6f2', mid: '#7e97c9', near: '#e8f0ff', glow: '#ffffff' },
  temple: { sky: ['#f19a55', '#f7c58a', '#fde9c0'], top: '#e7c685', top2: '#f4dca9', fill: '#c39b5d', fill2: '#a9813f', mortar: '#7d5a2a', bricks: true, far: '#d9a56a', mid: '#b98348', near: '#8f5f2f', glow: '#fff0b5' },
  underground: { sky: ['#241528', '#43283a', '#6a3f44'], top: '#c98b53', top2: '#e2a76c', fill: '#8b5630', fill2: '#704325', mortar: '#4a2a14', bricks: false, far: '#4d2f3c', mid: '#6b4240', near: '#8a5a3c', glow: '#ffcf5a' },
  castle: { sky: ['#2a1f49', '#5b3064', '#c4585b'], top: '#7169a0', top2: '#9088bb', fill: '#4b4568', fill2: '#3b3654', mortar: '#2a2540', bricks: true, far: '#3b2d5c', mid: '#2e2347', near: '#221a38', glow: '#ffd29a' },
  // the bright ones: pink icing, sand and boards, and a night with a purple floor
  carnival: { sky: ['#4cc3ff', '#a8e6ff', '#fff0b8'], top: '#ff7fb6', top2: '#ffc4de', fill: '#b6579e', fill2: '#9d4488', mortar: '#7a2f69', bricks: false, far: '#ffb4d6', mid: '#ffd05a', near: '#ff5c9e', glow: '#fff3a0' },
  lagoon: { sky: ['#35b4ee', '#8fe3f2', '#fff2c0'], top: '#ffd978', top2: '#ffeab0', fill: '#d9a35f', fill2: '#c18a47', mortar: '#8f6430', bricks: false, far: '#7fd0e8', mid: '#37a9d6', near: '#ffb347', glow: '#fffbd0' },
  moonlit: { sky: ['#140a33', '#32195f', '#8a3b86'], top: '#9b73e0', top2: '#c1a2f5', fill: '#3b2d5f', fill2: '#2f2450', mortar: '#1e1638', bricks: true, far: '#2a1850', mid: '#3d2370', near: '#ff6ad5', glow: '#fff4cf' },
};

// ── The ground, painted once ───────────────────────────────────────────────────

const R = 64; // pixels a tile has in the stamp
type Cv = HTMLCanvasElement;

interface Atlas { fill: Cv[]; top: Cv[]; oneway: Cv; dough: Cv; crumble: Cv; spikes: Cv }
const atlases = new Map<ThemeId, Atlas>();

function stamp(draw: (c: Ctx) => void): Cv {
  const cv = document.createElement('canvas');
  cv.width = R; cv.height = R;
  const c = cv.getContext('2d')!;
  c.scale(R / 32, R / 32);
  draw(c);
  return cv;
}

function seeded(n: number): () => number {
  let s = (n * 2654435761) >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function atlas(theme: ThemeId): Atlas {
  let a = atlases.get(theme);
  if (a) return a;
  const P = PAL[theme];
  const fillTile = (c: Ctx, v: number) => {
    const r = seeded(v + 7);
    c.fillStyle = P.fill; c.fillRect(0, 0, 32, 32);
    if (P.bricks) {
      c.fillStyle = P.fill2;
      for (let row = 0; row < 2; row++) for (let i = 0; i < 2; i++) { c.fillRect(i * 16 + (row ? 8 : 0) - 8 + 0.8, row * 16 + 0.8, 14.4, 14.4); }
      c.strokeStyle = P.mortar; c.lineWidth = 1.2;
      c.beginPath(); c.moveTo(0, 16); c.lineTo(32, 16); c.moveTo(16, 0); c.lineTo(16, 16); c.moveTo(8, 16); c.lineTo(8, 32); c.moveTo(24, 16); c.lineTo(24, 32); c.stroke();
    } else {
      for (let i = 0; i < 7; i++) { c.fillStyle = r() < 0.5 ? P.fill2 : 'rgba(255,255,255,.08)'; c.beginPath(); c.ellipse(r() * 30 + 1, r() * 30 + 1, 1.2 + r() * 2.6, 0.9 + r() * 1.8, r() * 3, 0, TAU); c.fill(); }
    }
  };
  a = {
    fill: [0, 1, 2, 3].map(v => stamp(c => fillTile(c, v))),
    top: [0, 1, 2].map(v => stamp(c => {
      fillTile(c, v + 10);
      const r = seeded(v + 31);
      c.fillStyle = P.top; c.beginPath(); c.moveTo(0, 0); c.lineTo(32, 0); c.lineTo(32, 7);
      for (let x = 32; x >= 0; x -= 4) c.quadraticCurveTo(x - 2, 7 + 3 + r() * 3, x - 4, 7);
      c.closePath(); c.fill();
      c.fillStyle = P.top2; c.fillRect(0, 0, 32, 2.6);
      c.strokeStyle = 'rgba(40,25,10,.55)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 0.6); c.lineTo(32, 0.6); c.stroke();
    })),
    oneway: stamp(c => {
      c.fillStyle = '#b87d48'; c.fillRect(0, 2, 32, 9); c.fillStyle = '#d5a066'; c.fillRect(0, 2, 32, 3);
      c.strokeStyle = INK; c.lineWidth = 1.5; c.strokeRect(0.7, 2.2, 30.6, 8.6);
      c.fillStyle = '#6a4326'; for (const x of [5, 16, 27]) { c.beginPath(); c.arc(x, 7, 1.1, 0, TAU); c.fill(); }
      c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1; c.beginPath(); c.moveTo(10, 3); c.lineTo(10, 10); c.moveTo(22, 3); c.lineTo(22, 10); c.stroke();
    }),
    dough: stamp(c => {
      c.beginPath(); c.moveTo(7, 1.5); c.arcTo(31, 1.5, 31, 31, 8); c.arcTo(31, 31, 1, 31, 8); c.arcTo(1, 31, 1, 1.5, 8); c.arcTo(1, 1.5, 31, 1.5, 8); c.closePath();
      const g = c.createLinearGradient(0, 0, 32, 32); g.addColorStop(0, '#fff6e0'); g.addColorStop(1, '#e8cb98');
      c.fillStyle = g; c.fill(); c.lineWidth = 1.8; c.strokeStyle = INK; c.stroke();
      c.strokeStyle = 'rgba(140,95,50,.55)'; c.lineWidth = 1.1;
      for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(16 + i * 1.6, 7); c.quadraticCurveTo(16 + i * 6, 17, 16 + i * 6.4, 28); c.stroke(); }
      c.beginPath(); c.ellipse(16, 8, 4.4, 3.6, 0, 0, TAU); c.fillStyle = '#fffaf0'; c.fill(); c.strokeStyle = INK; c.lineWidth = 1.3; c.stroke();
    }),
    crumble: stamp(c => {
      c.fillStyle = '#a8733b'; c.fillRect(0, 0, 32, 32);
      c.fillStyle = '#c28b4e'; c.fillRect(0, 0, 32, 5);
      c.strokeStyle = INK; c.lineWidth = 1.4; c.strokeRect(0.7, 0.7, 30.6, 30.6);
      c.beginPath(); c.moveTo(0, 11); c.lineTo(32, 11); c.moveTo(0, 21); c.lineTo(32, 21); c.stroke();
      c.lineWidth = 1.6; c.beginPath(); c.moveTo(9, 0); c.lineTo(12, 9); c.lineTo(8, 14); c.lineTo(13, 24); c.moveTo(22, 11); c.lineTo(19, 18); c.lineTo(24, 27); c.stroke();
    }),
    spikes: stamp(c => {
      c.fillStyle = '#4a4f5c'; c.fillRect(0, 27, 32, 5);
      for (const x0 of [2.5, 18]) {
        c.fillStyle = '#e3e8f0'; c.strokeStyle = INK; c.lineWidth = 1.3; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(x0, 28); c.lineTo(x0, 17); c.lineTo(x0 + 2.2, 4); c.lineTo(x0 + 4.4, 17); c.lineTo(x0 + 5.4, 17); c.lineTo(x0 + 7.2, 4); c.lineTo(x0 + 9, 17); c.lineTo(x0 + 10, 17); c.lineTo(x0 + 11.8, 4); c.lineTo(x0 + 14, 17); c.lineTo(x0 + 14, 28); c.closePath(); c.fill(); c.stroke();
        c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x0 + 0.5, 18, 3, 8);
      }
    }),
  };
  atlases.set(theme, a);
  return a;
}

// ── The sky ────────────────────────────────────────────────────────────────────

function layer(c: Ctx, W: number, camX: number, factor: number, period: number, draw: (x0: number) => void): void {
  const off = -((camX * factor) % period);
  for (let x = off - period; x < W + period; x += period) draw(x);
}

/** Tall peaks, as many as are asked for, in a period. */
function peaks(c: Ctx, x0: number, base: number, u: number, list: Array<[number, number, number]>, color: string, snow: string | null): void {
  for (const [dx, w, h] of list) {
    const px = x0 + dx * u, pw = w * u, ph = h * u;
    c.beginPath(); c.moveTo(px - pw / 2, base); c.lineTo(px, base - ph); c.lineTo(px + pw / 2, base); c.closePath(); c.fillStyle = color; c.fill();
    if (snow) { c.beginPath(); c.moveTo(px - pw * 0.13, base - ph * 0.78); c.lineTo(px, base - ph); c.lineTo(px + pw * 0.13, base - ph * 0.78); c.lineTo(px + pw * 0.05, base - ph * 0.7); c.lineTo(px - pw * 0.02, base - ph * 0.78); c.closePath(); c.fillStyle = snow; c.fill(); }
  }
}

function backdrop(c: Ctx, theme: ThemeId, W: number, H: number, camX: number, camY: number, u: number, t: number): void {
  const P = PAL[theme];
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, P.sky[0]); g.addColorStop(0.6, P.sky[1]); g.addColorStop(1, P.sky[2]);
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  // where the ground row is on the screen, so the hills sit on it
  const base = (13 * TS - camY) * u;
  const lift = Math.max(0, base - H * 0.1);

  // a sun, a moon, a glow
  if (theme === 'village' || theme === 'mountains' || theme === 'temple' || theme === 'carnival' || theme === 'lagoon') {
    const sx = W * 0.78, sy = H * 0.2;
    const gr = c.createRadialGradient(sx, sy, 4, sx, sy, 120 * u);
    gr.addColorStop(0, P.glow); gr.addColorStop(0.25, 'rgba(255,245,200,.5)'); gr.addColorStop(1, 'rgba(255,245,200,0)');
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    c.fillStyle = theme === 'mountains' ? '#fffdf2' : '#fff7c4'; c.beginPath(); c.arc(sx, sy, 26 * u, 0, TAU); c.fill();
  } else if (theme === 'moonlit') {
    // a great round moon over the water, and stars that blink
    const sx = W * 0.72, sy = H * 0.24;
    for (let i = 0; i < 34; i++) { const x = (i * 211 + 37) % 997 / 997 * W, y = (i * 131 + 11) % 541 / 541 * H * 0.6; c.fillStyle = `rgba(255,255,255,${0.35 + 0.5 * Math.abs(Math.sin(t * 1.7 + i))})`; c.fillRect(x, y, 2 * u + (i % 3), 2 * u + (i % 3)); }
    const gr = c.createRadialGradient(sx, sy, 10, sx, sy, 200 * u);
    gr.addColorStop(0, 'rgba(255,244,207,.55)'); gr.addColorStop(1, 'rgba(255,244,207,0)');
    c.fillStyle = gr; c.fillRect(0, 0, W, H);
    c.fillStyle = '#fff4cf'; c.beginPath(); c.arc(sx, sy, 58 * u, 0, TAU); c.fill();
    c.fillStyle = 'rgba(216,196,150,.55)'; for (const [dx, dy, r] of [[-18, -10, 11], [14, 12, 15], [-4, 26, 8]] as const) { c.beginPath(); c.arc(sx + dx * u, sy + dy * u, r * u, 0, TAU); c.fill(); }
  } else if (theme === 'castle') {
    const sx = W * 0.2, sy = H * 0.18;
    c.fillStyle = 'rgba(255,230,200,.9)'; c.beginPath(); c.arc(sx, sy, 30 * u, 0, TAU); c.fill();
    c.fillStyle = P.sky[0]; c.beginPath(); c.arc(sx + 12 * u, sy - 5 * u, 26 * u, 0, TAU); c.fill();
  }

  if (theme === 'village' || theme === 'mountains' || theme === 'carnival' || theme === 'lagoon') {
    // clouds, drifting
    c.fillStyle = 'rgba(255,255,255,.85)';
    layer(c, W, camX + t * 14, 0.06, 520 * u, x0 => {
      for (const [dx, dy, s] of [[60, 70, 1], [300, 110, 0.8], [430, 50, 1.2]] as const) {
        const cx = x0 + dx * u, cy = dy * u * (H / 480 > 1 ? 1 : 1);
        for (const [ox, oy, r] of [[0, 0, 18], [18, -8, 22], [40, 0, 17], [20, 6, 18]] as const) { c.beginPath(); c.arc(cx + ox * s * u, cy + oy * s * u, r * s * u, 0, TAU); c.fill(); }
      }
    });
  }

  // far: the great shapes
  switch (theme) {
    case 'village':
      layer(c, W, camX, 0.1, 640 * u, x0 => peaks(c, x0, base - lift * 0.1, u, [[60, 220, 150], [260, 260, 190], [470, 200, 120], [600, 160, 100]], P.far, '#ffffff'));
      break;
    case 'mountains':
      layer(c, W, camX, 0.1, 700 * u, x0 => peaks(c, x0, base - lift * 0.05, u, [[90, 300, 260], [330, 340, 330], [600, 260, 220]], P.far, '#ffffff'));
      break;
    case 'temple':
      layer(c, W, camX, 0.1, 640 * u, x0 => {
        c.fillStyle = P.far;
        for (const [dx, w, h] of [[60, 90, 120], [220, 70, 170], [380, 100, 100], [540, 80, 150]] as const) {
          const px = x0 + dx * u; c.fillRect(px - w * u / 2, base - h * u, w * u, h * u);
          c.beginPath(); c.arc(px, base - h * u, w * u / 2, Math.PI, TAU); c.fill();
          c.fillRect(px - 2 * u, base - h * u - w * u / 2 - 22 * u, 4 * u, 22 * u);
        }
      });
      break;
    case 'underground':
      layer(c, W, camX, 0.1, 520 * u, x0 => {
        c.fillStyle = P.far;
        for (const [dx, w, h] of [[40, 50, 120], [150, 36, 80], [260, 64, 150], [380, 40, 100], [470, 56, 130]] as const) {
          const px = x0 + dx * u; c.beginPath(); c.moveTo(px - w * u / 2, 0); c.lineTo(px, h * u); c.lineTo(px + w * u / 2, 0); c.closePath(); c.fill();
        }
      });
      break;
    case 'carnival':
      layer(c, W, camX, 0.1, 640 * u, x0 => {
        // striped tents: a body, a roof of red and white wedges, a flag
        for (const [dx, w, h] of [[90, 120, 80], [330, 150, 110], [560, 100, 70]] as const) {
          const px = x0 + dx * u, tw = w * u, th = h * u;
          c.fillStyle = P.far; c.fillRect(px - tw / 2, base - th, tw, th);
          const n = 6;
          for (let i = 0; i < n; i++) { c.fillStyle = i % 2 ? '#ffffff' : '#ff6f9c'; c.beginPath(); c.moveTo(px - tw / 2 + tw * i / n, base - th); c.lineTo(px - tw / 2 + tw * (i + 1) / n, base - th); c.lineTo(px, base - th - 44 * u); c.closePath(); c.fill(); }
          c.fillStyle = '#ffd23a'; c.fillRect(px - 1.5 * u, base - th - 62 * u, 3 * u, 20 * u);
          c.fillStyle = '#4ad0a0'; c.beginPath(); c.moveTo(px + 1.5 * u, base - th - 62 * u); c.lineTo(px + 16 * u, base - th - 56 * u); c.lineTo(px + 1.5 * u, base - th - 50 * u); c.closePath(); c.fill();
        }
      });
      break;
    case 'lagoon':
      layer(c, W, camX, 0.1, 640 * u, x0 => {
        // the sea out to the edge of the sky, a lighthouse and two sails
        c.fillStyle = P.far; c.fillRect(x0 - 10, base - 54 * u, 660 * u, 54 * u);
        c.fillStyle = '#fff'; c.fillRect(x0 + 440 * u, base - 130 * u, 18 * u, 80 * u);
        c.fillStyle = '#ff5c6c'; for (const k of [0, 2]) c.fillRect(x0 + 440 * u, base - 130 * u + k * 16 * u, 18 * u, 8 * u);
        c.beginPath(); c.moveTo(x0 + 436 * u, base - 130 * u); c.lineTo(x0 + 449 * u, base - 148 * u); c.lineTo(x0 + 462 * u, base - 130 * u); c.closePath(); c.fillStyle = '#ffd23a'; c.fill();
        for (const dx of [120, 300]) {
          const bob = Math.sin(t * 1.4 + dx) * 2 * u, px = x0 + dx * u;
          c.fillStyle = '#fff'; c.beginPath(); c.moveTo(px, base - 80 * u + bob); c.lineTo(px + 26 * u, base - 36 * u + bob); c.lineTo(px, base - 36 * u + bob); c.closePath(); c.fill();
          c.fillStyle = '#ff8a3a'; c.fillRect(px - 14 * u, base - 36 * u + bob, 38 * u, 7 * u);
        }
      });
      break;
    case 'moonlit':
      layer(c, W, camX, 0.1, 640 * u, x0 => {
        c.fillStyle = P.far;
        for (const [dx, w, h] of [[40, 70, 120], [170, 56, 90], [300, 80, 150], [430, 60, 100], [560, 76, 130]] as const) {
          const px = x0 + dx * u; c.beginPath(); c.moveTo(px - w * u / 2, base); c.lineTo(px - 4 * u, base - h * u); c.lineTo(px, base - (h + 20) * u); c.lineTo(px + 4 * u, base - h * u); c.lineTo(px + w * u / 2, base); c.closePath(); c.fill();
        }
      });
      break;
    case 'castle':
      layer(c, W, camX, 0.1, 640 * u, x0 => {
        c.fillStyle = P.far;
        for (const [dx, w, h] of [[80, 60, 200], [260, 80, 150], [440, 54, 230], [580, 70, 170]] as const) {
          const px = x0 + dx * u; c.fillRect(px - w * u / 2, base - h * u, w * u, h * u);
          c.beginPath(); c.moveTo(px - w * u / 2 - 6 * u, base - h * u); c.lineTo(px, base - h * u - 50 * u); c.lineTo(px + w * u / 2 + 6 * u, base - h * u); c.closePath(); c.fill();
          c.fillStyle = 'rgba(255,200,120,.8)'; c.fillRect(px - 3 * u, base - h * u + 30 * u, 6 * u, 12 * u); c.fillStyle = P.far;
        }
      });
      break;
  }

  // middle: hills, pines, columns, crystals, walls
  switch (theme) {
    case 'village':
      layer(c, W, camX, 0.28, 560 * u, x0 => {
        c.fillStyle = P.mid;
        c.beginPath(); c.moveTo(x0, base); c.quadraticCurveTo(x0 + 140 * u, base - 110 * u, x0 + 280 * u, base - 30 * u); c.quadraticCurveTo(x0 + 420 * u, base - 90 * u, x0 + 560 * u, base); c.closePath(); c.fill();
        for (const [dx, dy] of [[150, 70], [380, 58]] as const) { // houses with red roofs
          const hx = x0 + dx * u, hy = base - dy * u;
          c.fillStyle = '#f7ead2'; c.fillRect(hx - 14 * u, hy, 28 * u, 20 * u); c.fillStyle = '#c4452f'; c.beginPath(); c.moveTo(hx - 18 * u, hy); c.lineTo(hx, hy - 13 * u); c.lineTo(hx + 18 * u, hy); c.closePath(); c.fill();
          c.fillStyle = '#7a5226'; c.fillRect(hx - 3 * u, hy + 8 * u, 6 * u, 12 * u);
        }
      });
      break;
    case 'mountains':
      layer(c, W, camX, 0.28, 400 * u, x0 => {
        for (const dx of [40, 130, 220, 330]) {
          const px = x0 + dx * u, ph = (60 + (dx % 70)) * u;
          c.fillStyle = '#2f5d4d'; c.beginPath(); c.moveTo(px - 24 * u, base); c.lineTo(px, base - ph); c.lineTo(px + 24 * u, base); c.closePath(); c.fill();
          c.fillStyle = '#f3f8ff'; c.beginPath(); c.moveTo(px - 11 * u, base - ph * 0.55); c.lineTo(px, base - ph); c.lineTo(px + 11 * u, base - ph * 0.55); c.quadraticCurveTo(px, base - ph * 0.62, px - 11 * u, base - ph * 0.55); c.closePath(); c.fill();
        }
      });
      break;
    case 'temple':
      layer(c, W, camX, 0.28, 360 * u, x0 => {
        for (const dx of [40, 200]) {
          const px = x0 + dx * u;
          c.fillStyle = P.mid; c.fillRect(px - 14 * u, base - 190 * u, 28 * u, 190 * u);
          c.fillStyle = P.near; c.fillRect(px - 20 * u, base - 196 * u, 40 * u, 12 * u); c.fillRect(px - 20 * u, base - 12 * u, 40 * u, 12 * u);
          c.strokeStyle = 'rgba(80,50,20,.35)'; c.lineWidth = 2 * u; for (const o of [-6, 0, 6]) { c.beginPath(); c.moveTo(px + o * u, base - 184 * u); c.lineTo(px + o * u, base - 12 * u); c.stroke(); }
        }
        c.strokeStyle = P.mid; c.lineWidth = 12 * u; c.beginPath(); c.arc(x0 + 120 * u, base - 190 * u, 80 * u, Math.PI, TAU); c.stroke();
      });
      break;
    case 'underground':
      layer(c, W, camX, 0.28, 420 * u, x0 => {
        for (const [dx, s, col] of [[50, 1, '#ffcf5a'], [210, 1.4, '#ff9a5a'], [330, 0.9, '#9ad0ff']] as const) {
          const px = x0 + dx * u;
          c.fillStyle = col; c.globalAlpha = 0.35; c.beginPath(); c.arc(px, base - 30 * u * s, 30 * u * s, 0, TAU); c.fill(); c.globalAlpha = 0.8;
          c.beginPath(); c.moveTo(px - 8 * u * s, base); c.lineTo(px - 4 * u * s, base - 44 * u * s); c.lineTo(px, base); c.moveTo(px, base); c.lineTo(px + 6 * u * s, base - 60 * u * s); c.lineTo(px + 12 * u * s, base); c.fill(); c.globalAlpha = 1;
        }
      });
      break;
    case 'carnival':
      layer(c, W, camX, 0.28, 420 * u, x0 => {
        // a string of flags between two poles, and balloons that bob
        c.strokeStyle = '#7a4a2a'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(x0, base); c.lineTo(x0, base - 120 * u); c.moveTo(x0 + 420 * u, base); c.lineTo(x0 + 420 * u, base - 120 * u); c.stroke();
        const colors = ['#ff5c6c', '#ffd23a', '#4ad0a0', '#4aa8ff', '#c98bff'];
        c.strokeStyle = '#444'; c.lineWidth = 1.5 * u; c.beginPath(); c.moveTo(x0, base - 120 * u); c.quadraticCurveTo(x0 + 210 * u, base - 70 * u, x0 + 420 * u, base - 120 * u); c.stroke();
        for (let i = 1; i < 14; i++) { const k = i / 14, fx = x0 + 420 * u * k, fy = (1 - 4 * (k - 0.5) * (k - 0.5)) * 25 * u + (base - 120 * u) + 0 ; c.fillStyle = colors[i % 5]!; c.beginPath(); c.moveTo(fx - 7 * u, fy); c.lineTo(fx + 7 * u, fy); c.lineTo(fx, fy + 16 * u); c.closePath(); c.fill(); }
        for (const [dx, col] of [[90, '#ff5c9e'], [250, '#4aa8ff'], [350, '#ffd23a']] as const) {
          const bx = x0 + dx * u, by = base - (60 + Math.sin(t * 1.3 + dx) * 6) * u;
          c.strokeStyle = '#555'; c.lineWidth = 1.2 * u; c.beginPath(); c.moveTo(bx, by + 14 * u); c.lineTo(bx - 3 * u, base - 8 * u); c.stroke();
          c.fillStyle = col; c.beginPath(); c.ellipse(bx, by, 11 * u, 14 * u, 0, 0, TAU); c.fill(); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.ellipse(bx - 4 * u, by - 5 * u, 3 * u, 5 * u, 0.4, 0, TAU); c.fill();
        }
      });
      break;
    case 'lagoon':
      layer(c, W, camX, 0.28, 360 * u, x0 => {
        // pier posts in the water, with the waves lapping at them, and a palm
        for (const dx of [40, 130, 220, 310]) { c.fillStyle = '#8a5a30'; c.fillRect(x0 + dx * u, base - 40 * u, 7 * u, 40 * u); }
        c.fillStyle = P.mid; c.globalAlpha = 0.85;
        c.beginPath(); c.moveTo(x0, base); for (let x = 0; x <= 360; x += 12) c.lineTo(x0 + x * u, base - (16 + Math.sin(t * 2 + x * 0.05) * 3) * u); c.lineTo(x0 + 360 * u, base); c.closePath(); c.fill(); c.globalAlpha = 1;
        const px = x0 + 270 * u;
        c.strokeStyle = '#7a5226'; c.lineWidth = 5 * u; c.beginPath(); c.moveTo(px, base); c.quadraticCurveTo(px + 10 * u, base - 50 * u, px + 4 * u, base - 90 * u); c.stroke();
        c.fillStyle = '#3fae5a'; for (const a of [-2.6, -2.0, -1.2, -0.5]) { c.save(); c.translate(px + 4 * u, base - 90 * u); c.rotate(a + Math.sin(t * 1.5) * 0.04); c.beginPath(); c.ellipse(24 * u, 0, 26 * u, 6 * u, 0, 0, TAU); c.fill(); c.restore(); }
      });
      break;
    case 'moonlit':
      layer(c, W, camX, 0.28, 480 * u, x0 => {
        // a club on the shore: windows lit pink and blue, a sign that hums, and a search-light that sweeps
        c.fillStyle = P.mid; c.fillRect(x0 + 40 * u, base - 110 * u, 200 * u, 110 * u);
        for (let i = 0; i < 6; i++) { c.fillStyle = ['#ff6ad5', '#6ad0ff', '#ffd86a'][(i + Math.floor(t * 1.2)) % 3]!; c.globalAlpha = 0.85; c.fillRect(x0 + (60 + i * 30) * u, base - 80 * u, 18 * u, 26 * u); }
        c.globalAlpha = 1; c.fillStyle = '#ff6ad5'; c.fillRect(x0 + 90 * u, base - 130 * u, 100 * u, 12 * u);
        const ang = Math.sin(t * 0.8) * 0.5;
        c.fillStyle = 'rgba(200,170,255,.22)'; c.beginPath(); c.moveTo(x0 + 330 * u, base); c.lineTo(x0 + (330 + Math.sin(ang) * 260 - 40) * u, base - 280 * u); c.lineTo(x0 + (330 + Math.sin(ang) * 260 + 40) * u, base - 280 * u); c.closePath(); c.fill();
      });
      break;
    case 'castle':
      layer(c, W, camX, 0.28, 320 * u, x0 => {
        c.fillStyle = P.mid; c.fillRect(x0, base - 70 * u, 320 * u, 70 * u);
        for (let i = 0; i < 8; i++) c.fillRect(x0 + i * 40 * u + 6 * u, base - 86 * u, 26 * u, 18 * u);
        c.fillStyle = '#d83a3a'; c.beginPath(); c.moveTo(x0 + 150 * u, base - 140 * u); c.lineTo(x0 + 190 * u, base - 130 * u); c.lineTo(x0 + 150 * u, base - 118 * u); c.closePath(); c.fill();
        c.fillStyle = '#7a6a8a'; c.fillRect(x0 + 148 * u, base - 150 * u, 3 * u, 80 * u);
      });
      break;
  }

  // near: what grows or burns in front
  switch (theme) {
    case 'village':
      layer(c, W, camX, 0.5, 280 * u, x0 => {
        c.fillStyle = P.near;
        for (const [dx, r] of [[30, 20], [90, 14], [200, 24]] as const) { c.beginPath(); c.arc(x0 + dx * u, base + 6 * u, r * u, Math.PI, TAU); c.fill(); }
        c.strokeStyle = '#7a5226'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(x0 + 120 * u, base); c.lineTo(x0 + 120 * u, base - 26 * u); c.moveTo(x0 + 150 * u, base); c.lineTo(x0 + 150 * u, base - 26 * u); c.moveTo(x0 + 112 * u, base - 18 * u); c.lineTo(x0 + 158 * u, base - 18 * u); c.stroke();
      });
      break;
    case 'carnival':
      layer(c, W, camX, 0.5, 300 * u, x0 => {
        // lollipops, pinned into the ground
        for (const [dx, col] of [[50, '#ff5c9e'], [160, '#4aa8ff'], [250, '#ffd23a']] as const) {
          const px = x0 + dx * u;
          c.strokeStyle = '#f4f4f4'; c.lineWidth = 3 * u; c.beginPath(); c.moveTo(px, base + 4 * u); c.lineTo(px, base - 34 * u); c.stroke();
          c.fillStyle = col; c.beginPath(); c.arc(px, base - 44 * u, 12 * u, 0, TAU); c.fill();
          c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 2 * u; c.beginPath(); c.arc(px, base - 44 * u, 7 * u, 0, 4.6); c.stroke();
        }
      });
      break;
    case 'lagoon':
      layer(c, W, camX, 0.5, 300 * u, x0 => {
        // a herring that jumps out of the water now and then, and reeds
        const k = ((t * 0.5 + x0 * 0.001) % 1 + 1) % 1;
        if (k < 0.5) { const hx = x0 + (60 + k * 120) * u, hy = base - Math.sin(k * 2 * Math.PI) * 54 * u; c.save(); c.translate(hx, hy); drawFish(c, 'shiny', 0, 0, 1, 0.3 * u, t, 'hooked'); c.restore(); }
        c.strokeStyle = '#3f9b5a'; c.lineWidth = 2.5 * u; for (const dx of [200, 212, 224]) { c.beginPath(); c.moveTo(x0 + dx * u, base + 4 * u); c.quadraticCurveTo(x0 + (dx + 4) * u, base - 20 * u, x0 + (dx + 2 + Math.sin(t * 2 + dx) * 3) * u, base - 34 * u); c.stroke(); }
      });
      break;
    case 'moonlit':
      layer(c, W, camX, 0.5, 300 * u, x0 => {
        // candles in the sand, and a bat or two
        for (const dx of [70, 230]) {
          const px = x0 + dx * u, f = Math.sin(t * 12 + dx) * 1.6 * u;
          c.fillStyle = '#f0e8ff'; c.fillRect(px - 3 * u, base - 18 * u, 6 * u, 18 * u);
          c.fillStyle = '#ffb347'; c.beginPath(); c.moveTo(px - 3 * u, base - 18 * u); c.quadraticCurveTo(px + f, base - 32 * u, px + 3 * u, base - 18 * u); c.closePath(); c.fill();
        }
        const bx = x0 + (150 + Math.sin(t * 0.7) * 60) * u, by = base - (120 + Math.sin(t * 1.9) * 12) * u, fl = Math.sin(t * 14) * 5 * u;
        c.fillStyle = '#120a28'; c.beginPath(); c.moveTo(bx - 14 * u, by + fl); c.quadraticCurveTo(bx - 6 * u, by - 4 * u, bx, by + 2 * u); c.quadraticCurveTo(bx + 6 * u, by - 4 * u, bx + 14 * u, by + fl); c.quadraticCurveTo(bx + 6 * u, by + 6 * u, bx, by + 8 * u); c.quadraticCurveTo(bx - 6 * u, by + 6 * u, bx - 14 * u, by + fl); c.closePath(); c.fill();
      });
      break;
    case 'castle':
      layer(c, W, camX, 0.5, 300 * u, x0 => {
        for (const dx of [60, 220]) {
          const px = x0 + dx * u;
          c.fillStyle = '#4a3a2a'; c.fillRect(px - 2 * u, base - 50 * u, 4 * u, 50 * u);
          const f = Math.sin(t * 14 + dx) * 2 * u;
          c.fillStyle = '#ff8a2a'; c.beginPath(); c.moveTo(px - 6 * u, base - 50 * u); c.quadraticCurveTo(px, base - 76 * u + f, px + 6 * u, base - 50 * u); c.closePath(); c.fill();
          c.fillStyle = '#ffd25a'; c.beginPath(); c.moveTo(px - 3 * u, base - 50 * u); c.quadraticCurveTo(px, base - 64 * u + f, px + 3 * u, base - 50 * u); c.closePath(); c.fill();
        }
      });
      break;
    case 'underground':
      layer(c, W, camX, 0.5, 300 * u, x0 => {
        for (const dx of [70, 230]) {
          const px = x0 + dx * u;
          c.fillStyle = '#f0e0c0'; c.fillRect(px - 2 * u, base - 14 * u, 4 * u, 14 * u);
          c.fillStyle = '#e04a4a'; c.beginPath(); c.arc(px, base - 14 * u, 10 * u, Math.PI, TAU); c.fill();
          c.fillStyle = '#fff'; for (const [ox, oy] of [[-4, -17], [3, -19], [0, -14]] as const) { c.beginPath(); c.arc(px + ox * u, base + oy * u, 1.6 * u, 0, TAU); c.fill(); }
        }
      });
      break;
    default: break;
  }

  // confetti at the fair, sparkles on the water, and fireflies in the dark: something is always falling
  if (theme === 'carnival' || theme === 'lagoon' || theme === 'moonlit') {
    const colors = theme === 'moonlit' ? ['#ff6ad5', '#8ad0ff', '#ffe27a'] : ['#ff5c6c', '#ffd23a', '#4ad0a0', '#4aa8ff', '#c98bff', '#ff8ac4'];
    const n = theme === 'carnival' ? 36 : 16;
    for (let i = 0; i < n; i++) {
      const sp = 28 + (i % 5) * 9;
      const x = (((i * 97.3 + Math.sin(t * 0.8 + i) * 18 - camX * 0.18) % W) + W) % W;
      const y = (((t * sp + i * 53.7) % (H + 20)) + H + 20) % (H + 20) - 10;
      c.save(); c.translate(x, y); c.rotate(t * (1.5 + (i % 4)) + i);
      c.fillStyle = colors[i % colors.length]!; c.globalAlpha = theme === 'moonlit' ? 0.6 : 0.9;
      if (theme === 'lagoon') { c.beginPath(); c.arc(0, 0, (1.4 + (i % 3)) * u, 0, TAU); c.fillStyle = 'rgba(255,255,255,.7)'; c.fill(); }
      else c.fillRect(-2.2 * u, -1.2 * u, 4.4 * u, 2.4 * u);
      c.restore();
    }
  }
}

// ── Camera ─────────────────────────────────────────────────────────────────────

export interface Camera { x: number; y: number; scale: number; w: number; h: number; shake: number }
export const makeCamera = (): Camera => ({ x: 0, y: 0, scale: 1, w: 0, h: 0, shake: 0 });

/** The scale that shows at least twelve tiles across and nine up and down, and not enormously more. */
export function fitScale(vw: number, vh: number): number {
  return Math.max(0.5, Math.min(vw / (12 * TS), vh / (9 * TS), 2));
}

export function updateCamera(cam: Camera, g: Game, vw: number, vh: number, dt: number, snap = false): void {
  cam.w = vw; cam.h = vh;
  // a fight wants more of the room in view than a run does
  cam.scale = g.level.boss ? Math.max(0.5, Math.min(fitScale(vw, vh), vw / (16 * TS))) : fitScale(vw, vh);
  const viewW = vw / cam.scale, viewH = vh / cam.scale;
  const p = g.player;
  const lw = g.level.w * TS, lh = g.level.h * TS;
  let tx = p.x + p.w / 2 - viewW / 2 + p.facing * Math.min(70, viewW * 0.13);
  const b = g.boss;
  if (b && b.started && b.alive) {
    // between the two of them, as far as keeps him comfortably in the picture
    const mid = (p.x + p.w / 2 + b.x + b.w / 2) / 2 - viewW / 2;
    tx = Math.max(p.x + p.w / 2 - viewW * 0.82, Math.min(p.x + p.w / 2 - viewW * 0.18, mid));
  }
  let ty = p.y + p.h / 2 - viewH * 0.6;
  tx = lw <= viewW ? (lw - viewW) / 2 : Math.max(0, Math.min(lw - viewW, tx));
  ty = lh <= viewH ? lh - viewH : Math.max(0, Math.min(lh - viewH, ty));
  if (snap) { cam.x = tx; cam.y = ty; }
  else {
    cam.x += (tx - cam.x) * (1 - Math.exp(-7 * dt));
    cam.y += (ty - cam.y) * (1 - Math.exp(-5 * dt));
  }
  cam.shake = Math.max(0, cam.shake - dt * 2.4);
}

// ── Little effects ─────────────────────────────────────────────────────────────

export interface Fx { k: 'dot' | 'star' | 'ring' | 'text' | 'chunk' | 'cap'; x: number; y: number; vx: number; vy: number; g: number; life: number; max: number; size: number; color: string; text?: string; rot: number; vr: number }

export function addFx(list: Fx[], f: Partial<Fx> & Pick<Fx, 'k' | 'x' | 'y'>): void {
  if (list.length > 220) list.shift();
  list.push({ vx: 0, vy: 0, g: 0, life: 0.6, max: 0.6, size: 4, color: '#fff', rot: 0, vr: 0, ...f });
}

export function updateFx(list: Fx[], dt: number): void {
  for (const f of list) { f.life -= dt; f.vy += f.g * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt; }
  for (let i = list.length - 1; i >= 0; i--) if (list[i]!.life <= 0) list.splice(i, 1);
}

/** What the screen does when the game says something happened. */
export function eventFx(list: Fx[], e: GameEvent, cam: Camera, r: () => number): void {
  const burst = (x: number, y: number, n: number, colors: string[], spd = 120, k: Fx['k'] = 'star', size = 4) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r(), s = spd * (0.5 + r() * 0.7);
      addFx(list, { k, x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 30, g: 260, life: 0.5 + r() * 0.3, max: 0.8, size: size * (0.7 + r() * 0.6), color: colors[i % colors.length]!, rot: r() * 3, vr: (r() - 0.5) * 8 });
    }
  };
  const puff = (x: number, y: number, n: number, dir = 0) => {
    for (let i = 0; i < n; i++) addFx(list, { k: 'dot', x: x + (r() - 0.5) * 10, y, vx: (r() - 0.5) * 50 + dir * 30, vy: -r() * 24, g: -10, life: 0.4, max: 0.4, size: 3 + r() * 3, color: 'rgba(255,255,255,.7)' });
  };
  switch (e.type) {
    case 'jump': puff(e.x, e.y, 4); break;
    case 'double': burst(e.x, e.y, 6, ['#fff', '#bfe6ff'], 80, 'dot', 3); addFx(list, { k: 'ring', x: e.x, y: e.y, life: 0.3, max: 0.3, size: 14, color: '#bfe6ff' }); break;
    case 'land': if (e.hard) puff(e.x, e.y, 7); else puff(e.x, e.y, 3); break;
    case 'eat': {
      burst(e.x, e.y, e.gold ? 10 : 5, e.gold ? ['#ffe27a', '#fff6b0', '#fff'] : ['#fff2c8', '#ffd98a'], e.gold ? 150 : 90, 'star', e.gold ? 5 : 3.4);
      addFx(list, { k: 'text', x: e.x, y: e.y - 10, vy: -42, life: 0.75, max: 0.75, size: e.gold ? 18 : 14, color: e.gold ? '#fff0a0' : '#ffffff', text: CHOMP[Math.floor(r() * CHOMP.length)]! });
      break;
    }
    case 'stomp': case 'enemyDie': burst(e.x, e.y + 8, 8, ['#ffe46a', '#fff', '#ff9a5a'], 130); cam.shake = Math.max(cam.shake, 0.12); break;
    case 'capOff': burst(e.x, e.y, 10, ['#ffe46a', '#fff'], 150); addFx(list, { k: 'ring', x: e.x, y: e.y, life: 0.4, max: 0.4, size: 30, color: '#ff6a5a' }); cam.shake = 0.35; break;
    case 'capBack': burst(e.x, e.y - 6, 10, ['#9be08a', '#fff'], 120); addFx(list, { k: 'ring', x: e.x, y: e.y - 6, life: 0.4, max: 0.4, size: 26, color: '#9be08a' }); break;
    case 'dash': puff(e.x, e.y + 8, 5); break;
    case 'spin': addFx(list, { k: 'ring', x: e.x, y: e.y, life: 0.4, max: 0.4, size: 60, color: '#fff2a0' }); break;
    case 'checkpoint': burst(e.x, e.y, 14, ['#ff6a5a', '#ffe46a', '#7ad07a', '#6ab4ff'], 130, 'dot', 3.4); break;
    case 'secret': burst(e.x, e.y, 16, ['#c58bff', '#ffe46a', '#fff'], 150); addFx(list, { k: 'ring', x: e.x, y: e.y, life: 0.7, max: 0.7, size: 50, color: '#c58bff' }); break;
    case 'break': for (let i = 0; i < 7; i++) addFx(list, { k: 'chunk', x: e.x + (r() - 0.5) * 16, y: e.y, vx: (r() - 0.5) * 140, vy: -r() * 140 - 40, g: 520, life: 0.8, max: 0.8, size: 3 + r() * 3.4, color: r() < 0.5 ? '#f2d7a0' : '#e0b878', rot: r() * 3, vr: (r() - 0.5) * 14 }); break;
    case 'spring': addFx(list, { k: 'ring', x: e.x, y: e.y + 28, life: 0.3, max: 0.3, size: 20, color: '#ffffff' }); break;
    case 'steal': burst(e.x, e.y, 8, ['#ff6a5a', '#fff'], 120); break;
    case 'recover': burst(e.x, e.y, 10, ['#9be08a', '#ffe46a'], 120); break;
    case 'unlock': break;
    case 'bossHit': burst(e.x, e.y, 14, ['#ffe46a', '#fff', '#ff9a5a'], 190, 'star', 6); addFx(list, { k: 'ring', x: e.x, y: e.y, life: 0.45, max: 0.45, size: 60, color: '#fff2a0' }); cam.shake = 0.5; break;
    case 'bossDie': burst(e.x, e.y, 30, ['#ffe46a', '#fff', '#ff9a5a', '#ff6a5a'], 260, 'star', 7); cam.shake = 1; break;
    case 'bossPhase': addFx(list, { k: 'ring', x: cam.x + cam.w / cam.scale / 2, y: cam.y + cam.h / cam.scale / 2, life: 0.5, max: 0.5, size: 120, color: '#ff6a5a' }); cam.shake = 0.6; break;
    case 'bossShout':
      cam.shake = Math.max(cam.shake, 0.9);
      burst(e.x, e.y, 18, ['#c98bff', '#ff6ad5', '#fff'], 220, 'star', 6);
      addFx(list, { k: 'ring', x: e.x, y: e.y, life: 0.7, max: 0.7, size: 140, color: '#c98bff' });
      break;
    case 'quake': cam.shake = Math.max(cam.shake, 0.55); puff(e.x - 30, e.y, 6, -1); puff(e.x + 30, e.y, 6, 1); break;
    case 'die': cam.shake = 0.5; break;
    default: break;
  }
}

function drawFx(c: Ctx, list: Fx[], font: string): void {
  for (const f of list) {
    const k = Math.max(0, f.life / f.max);
    c.save();
    c.globalAlpha = Math.min(1, k * 1.6);
    switch (f.k) {
      case 'dot': c.fillStyle = f.color; c.beginPath(); c.arc(f.x, f.y, f.size * (0.6 + (1 - k) * 0.6), 0, TAU); c.fill(); break;
      case 'star': {
        c.translate(f.x, f.y); c.rotate(f.rot); c.fillStyle = f.color; c.beginPath();
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r2 = i % 2 ? f.size * 0.45 : f.size; c.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); }
        c.closePath(); c.fill(); break;
      }
      case 'ring': c.strokeStyle = f.color; c.lineWidth = 3 * k + 0.5; c.beginPath(); c.arc(f.x, f.y, f.size * (1 - k * 0.8) + 4, 0, TAU); c.stroke(); break;
      case 'cap': c.translate(f.x, f.y); c.rotate(f.rot); drawCapShape(c, f.size); break;
      case 'chunk': c.translate(f.x, f.y); c.rotate(f.rot); c.fillStyle = f.color; c.fillRect(-f.size / 2, -f.size / 2, f.size, f.size); c.strokeStyle = INK; c.lineWidth = 1; c.strokeRect(-f.size / 2, -f.size / 2, f.size, f.size); break;
      case 'text':
        c.font = `800 ${f.size}px ${font}`; c.textAlign = 'center'; c.lineJoin = 'round';
        c.strokeStyle = INK; c.lineWidth = 3.5; c.strokeText(f.text ?? '', f.x, f.y); c.fillStyle = f.color; c.fillText(f.text ?? '', f.x, f.y); break;
    }
    c.restore();
  }
}

// ── Doors, flags and the rest of what stands about ─────────────────────────────

function drawExit(c: Ctx, g: Game, t: number): void {
  const ex = g.level.exit;
  if (!ex) return;
  const x = ex.x * TS + 16, yb = (ex.y + 1) * TS;
  const open = g.exitOpen;
  c.save(); c.translate(x, yb);
  if (open) {
    const gr = c.createRadialGradient(0, -30, 6, 0, -30, 70); gr.addColorStop(0, `rgba(255,220,120,${0.55 + Math.sin(t * 5) * 0.12})`); gr.addColorStop(1, 'rgba(255,220,120,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(0, -30, 70, 0, TAU); c.fill();
  }
  // the stone arch
  c.beginPath(); c.moveTo(-23, 0); c.lineTo(-23, -46); c.arc(0, -46, 23, Math.PI, 0); c.lineTo(23, 0); c.closePath(); c.fillStyle = '#b4b0a8'; c.fill(); c.lineWidth = 2.4; c.strokeStyle = INK; c.stroke();
  // the door, or the light behind it
  c.beginPath(); c.moveTo(-17, 0); c.lineTo(-17, -45); c.arc(0, -45, 17, Math.PI, 0); c.lineTo(17, 0); c.closePath();
  if (open) {
    const gr = c.createLinearGradient(0, -62, 0, 0); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(1, '#ffb347'); c.fillStyle = gr; c.fill(); c.lineWidth = 2; c.stroke();
    for (let i = 0; i < 3; i++) { const s = (t * 0.8 + i / 3) % 1; c.fillStyle = `rgba(255,255,255,${0.7 - s * 0.7})`; c.beginPath(); c.arc(Math.sin(t * 2 + i * 2) * 8, -10 - s * 40, 2.4, 0, TAU); c.fill(); }
  } else {
    c.fillStyle = '#6a4326'; c.fill(); c.lineWidth = 2; c.stroke();
    c.strokeStyle = '#2d2d36'; c.lineWidth = 3.2;
    for (const bx of [-9, 0, 9]) { c.beginPath(); c.moveTo(bx, -2); c.lineTo(bx, -58); c.stroke(); }
    c.beginPath(); c.moveTo(-16, -22); c.lineTo(16, -22); c.moveTo(-16, -44); c.lineTo(16, -44); c.stroke();
    // a padlock, big enough to read at a glance: until the one who keeps this door has been beaten, it stays shut
    c.save(); c.translate(0, -27 + Math.sin(t * 2.4) * 1.2);
    c.lineCap = 'round';
    c.strokeStyle = INK; c.lineWidth = 5; c.beginPath(); c.arc(0, -6, 6.5, Math.PI, 0); c.lineTo(6.5, -2); c.moveTo(-6.5, -6); c.lineTo(-6.5, -2); c.stroke();
    c.strokeStyle = '#dfe3ec'; c.lineWidth = 2.4; c.beginPath(); c.arc(0, -6, 6.5, Math.PI, 0); c.lineTo(6.5, -2); c.moveTo(-6.5, -6); c.lineTo(-6.5, -2); c.stroke();
    const bodyGrad = c.createLinearGradient(-10, -4, 10, 14); bodyGrad.addColorStop(0, '#ffe27a'); bodyGrad.addColorStop(1, '#e0a100');
    c.beginPath(); c.moveTo(-8, -3); c.arcTo(-11, -3, -11, 0, 3); c.lineTo(-11, 10); c.arcTo(-11, 13, -8, 13, 3); c.lineTo(8, 13); c.arcTo(11, 13, 11, 10, 3); c.lineTo(11, 0); c.arcTo(11, -3, 8, -3, 3); c.closePath();
    c.fillStyle = bodyGrad; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
    c.fillStyle = INK; c.beginPath(); c.arc(0, 4, 2.4, 0, TAU); c.fill(); c.fillRect(-1.1, 4, 2.2, 5);
    c.restore();
  }
  c.restore();
}

function drawFlag(c: Ctx, x: number, y: number, hit: boolean, t: number): void {
  c.save(); c.translate(x + 16, y + TS);
  c.strokeStyle = INK; c.lineWidth = 4.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -44); c.stroke();
  c.strokeStyle = '#d5d9e2'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -44); c.stroke();
  const w = hit ? Math.sin(t * 6) * 3 : Math.sin(t * 2) * 1;
  c.beginPath(); c.moveTo(1, -44); c.bezierCurveTo(10, -48 + w, 18, -40 - w, 28, -42 + w); c.lineTo(26, -28 + w); c.bezierCurveTo(18, -26 - w, 10, -32 + w, 1, -28); c.closePath();
  c.fillStyle = hit ? '#5fbf5a' : '#d9453a'; c.fill(); c.lineWidth = 1.8; c.strokeStyle = INK; c.stroke();
  drawKhinkali(c, 13, -35 + w * 0.5, 11, { top: true, t });
  if (hit) { c.fillStyle = 'rgba(160,255,160,.35)'; c.beginPath(); c.arc(0, -22, 26 + Math.sin(t * 4) * 2, 0, TAU); c.fill(); }
  c.restore();
}

function drawSign(c: Ctx, x: number, y: number, near: boolean, t: number): void {
  c.save(); c.translate(x + 16, y + TS);
  c.fillStyle = '#7a5226'; c.fillRect(-2.5, -20, 5, 20); c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(-2.5, -20, 5, 20);
  c.beginPath(); c.moveTo(-14, -34); c.lineTo(14, -34); c.lineTo(14, -14); c.lineTo(-14, -14); c.closePath(); c.fillStyle = '#e6c28a'; c.fill(); c.lineWidth = 2; c.stroke();
  c.fillStyle = '#7a3a1a'; c.font = 'bold 15px Arial'; c.textAlign = 'center'; c.fillText('!', 0, -19);
  if (near) { c.fillStyle = 'rgba(255,240,160,.9)'; c.beginPath(); c.arc(0, -42 + Math.sin(t * 6) * 2, 3, 0, TAU); c.fill(); }
  c.restore();
}

// ── Yavela's shop ──────────────────────────────────────────────────────────────

/** Him, as a picture in each of two moods: made the first time one is wanted, drawn once it has loaded. */
const yavelaPics: Partial<Record<'idle' | 'cheer', HTMLImageElement>> = {};

function yavelaPic(mood: 'idle' | 'cheer'): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  let img = yavelaPics[mood];
  if (!img) {
    img = new Image();
    // The drawing has a viewBox and no size of its own. Give it one, twice what it is shown at, so it stays sharp.
    const svg = figureSvg(mood).replace('<svg ', '<svg width="240" height="340" ');
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    yavelaPics[mood] = img;
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

const shopCache = new WeakMap<object, Spawn[]>();
/** The shop fronts of a level (there is one, on the first stage). */
function shopsOf(level: Game['level']): Spawn[] {
  let list = shopCache.get(level);
  if (!list) { list = level.spawns.filter(s => s.type === 'shop'); shopCache.set(level, list); }
  return list;
}

function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

const tagWidth = new Map<string, number>();

/** A name over somebody's head: small cream letters on a dark tag. It is drawn upright whichever way he faces. */
function nameTag(c: Ctx, x: number, y: number, text: string, font: string, accent = 'rgba(255,214,150,.6)'): void {
  c.save();
  c.font = `800 10.5px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  const key = `${font}|${text}`;
  let tw = tagWidth.get(key);
  if (tw === undefined) { tw = Math.ceil(c.measureText(text).width); tagWidth.set(key, tw); }
  const w = tw + 14, h = 16;
  rrect(c, x - w / 2, y - h / 2, w, h, h / 2);
  c.fillStyle = 'rgba(34,15,9,.84)'; c.fill();
  c.lineWidth = 1.3; c.strokeStyle = accent; c.stroke();
  c.fillStyle = '#fff1d0'; c.fillText(text, x, y + 0.6);
  c.restore();
}

function starAt(c: Ctx, cx: number, cy: number, r: number): void {
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, d = i % 2 === 0 ? r : r * 0.5;
    if (i === 0) c.moveTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d); else c.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
  }
  c.closePath();
}

function medalAt(c: Ctx, x: number, y: number, metal: string, ribbon: string, drop: number): void {
  c.strokeStyle = ribbon; c.lineWidth = 3.4; c.lineCap = 'butt';
  c.beginPath(); c.moveTo(x - 3.5, y - drop); c.lineTo(x - 1.2, y - 3); c.moveTo(x + 3.5, y - drop); c.lineTo(x + 1.2, y - 3); c.stroke();
  c.beginPath(); c.arc(x, y, 6.4, 0, TAU); c.fillStyle = metal; c.fill(); c.lineWidth = 1.6; c.strokeStyle = INK; c.stroke();
  starAt(c, x, y + 0.4, 3.6); c.fillStyle = 'rgba(90,50,0,.55)'; c.fill();
}

function cupAt(c: Ctx, x: number, base: number): void {
  c.lineWidth = 1.5; c.strokeStyle = INK;
  c.fillStyle = '#c98e10'; c.fillRect(x - 7, base - 3.5, 14, 3.5); c.strokeRect(x - 7, base - 3.5, 14, 3.5);
  c.fillStyle = '#e0a100'; c.fillRect(x - 2, base - 9, 4, 5.5); c.strokeRect(x - 2, base - 9, 4, 5.5);
  c.beginPath(); c.moveTo(x - 8, base - 24); c.lineTo(x + 8, base - 24); c.quadraticCurveTo(x + 8, base - 9, x, base - 9); c.quadraticCurveTo(x - 8, base - 9, x - 8, base - 24); c.closePath();
  c.fillStyle = '#ffd24a'; c.fill(); c.lineWidth = 1.7; c.stroke();
  c.beginPath(); c.moveTo(x - 8, base - 21); c.quadraticCurveTo(x - 14, base - 20, x - 10, base - 14); c.moveTo(x + 8, base - 21); c.quadraticCurveTo(x + 14, base - 20, x + 10, base - 14); c.lineWidth = 2; c.stroke();
  c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(x - 5, base - 21, 2, 8);
}

/**
 * The shop the first stage begins at: a striped awning, a window with medals and a cup in it, a door,
 * a blue sign over the roof — and Yavela, standing between the window and the door, who throws his
 * arms up when Sensei comes near. Scenery: nothing in the game can touch it.
 */
function drawShop(c: Ctx, s: Spawn, g: Game, t: number, font: string): void {
  const W = (s.w ?? 7) * TS;
  const base = (s.y + 1) * TS;
  c.save(); c.translate(s.x * TS, base);
  c.lineJoin = 'round'; c.lineCap = 'round';

  // the front, on a stone footing
  c.fillStyle = '#f3e2bd'; c.fillRect(6, -88, W - 12, 88);
  c.fillStyle = '#b79a68'; c.fillRect(6, -10, W - 12, 10);
  c.strokeStyle = INK; c.lineWidth = 2.4; c.strokeRect(6, -88, W - 12, 88);
  c.lineWidth = 1.6; c.beginPath(); c.moveTo(6, -10); c.lineTo(W - 6, -10); c.stroke();

  // the window: dark inside, a shelf, a cup and two medals
  const wx = 14, wy = -58, ww = 76, wh = 36;
  c.fillStyle = '#2e3552'; c.fillRect(wx, wy, ww, wh);
  c.fillStyle = 'rgba(255,214,120,.16)'; c.fillRect(wx, wy + wh - 12, ww, 12);
  c.fillStyle = '#a56a35'; c.fillRect(wx + 3, wy + 22, ww - 6, 3);
  medalAt(c, wx + 17, wy + 14, '#ffd24a', '#d63a4b', 12);
  medalAt(c, wx + ww - 17, wy + 14, '#d8dee8', '#3d8bff', 12);
  cupAt(c, wx + ww / 2, wy + 22);
  c.globalAlpha = 0.45 + 0.45 * Math.sin(t * 4); c.fillStyle = '#ffffff'; starAt(c, wx + ww / 2 + 14, wy + 6, 3.2); c.fill(); c.globalAlpha = 1;
  c.fillStyle = 'rgba(255,255,255,.13)'; c.beginPath(); c.moveTo(wx + 8, wy); c.lineTo(wx + 24, wy); c.lineTo(wx + 8, wy + wh); c.lineTo(wx, wy + wh); c.lineTo(wx, wy + 8); c.closePath(); c.fill();
  c.strokeStyle = '#7a5226'; c.lineWidth = 4; c.strokeRect(wx, wy, ww, wh);
  c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(wx - 2, wy - 2, ww + 4, wh + 4);

  // the door
  const dx = 148, dw = 38;
  c.fillStyle = '#7a5226'; c.fillRect(dx, -60, dw, 60); c.lineWidth = 2.2; c.strokeRect(dx, -60, dw, 60);
  c.fillStyle = '#a9dcff'; c.fillRect(dx + 6, -53, dw - 12, 24); c.lineWidth = 1.6; c.strokeRect(dx + 6, -53, dw - 12, 24);
  c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.moveTo(dx + 10, -53); c.lineTo(dx + 17, -53); c.lineTo(dx + 10, -40); c.closePath(); c.fill();
  c.fillStyle = '#ffcf4a'; c.beginPath(); c.arc(dx + 8, -22, 2.8, 0, TAU); c.fill(); c.lineWidth = 1.2; c.stroke();

  // the striped awning, scalloped, hanging over both
  const n = 14, sw = W / n;
  for (let i = 0; i < n; i++) {
    const x = i * sw;
    c.beginPath(); c.moveTo(x, -92); c.lineTo(x + sw, -92); c.lineTo(x + sw, -72); c.arc(x + sw / 2, -72, sw / 2, 0, Math.PI); c.closePath();
    c.fillStyle = i % 2 === 0 ? '#d9453a' : '#fff1d0'; c.fill(); c.lineWidth = 1.6; c.strokeStyle = INK; c.stroke();
  }
  c.lineWidth = 2.4; c.beginPath(); c.moveTo(0, -92); c.lineTo(W, -92); c.stroke();

  // the sign over the roof
  const bx = 12, bw = W - 24, bh = 34, by = -138;
  c.fillStyle = '#7a5226'; c.lineWidth = 1.6;
  for (const px of [bx + 24, bx + bw - 30]) { c.fillRect(px, by + bh - 2, 6, 16); c.strokeRect(px, by + bh - 2, 6, 16); }
  const bg = c.createLinearGradient(0, by, 0, by + bh); bg.addColorStop(0, '#2c5bc4'); bg.addColorStop(1, '#14307a');
  rrect(c, bx, by, bw, bh, 8); c.fillStyle = bg; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
  rrect(c, bx + 3.5, by + 3.5, bw - 7, bh - 7, 5.5); c.lineWidth = 1.5; c.strokeStyle = '#ffd24a'; c.stroke();
  for (const sx of [bx + 20, bx + bw - 20]) { starAt(c, sx, by + bh / 2, 9.5); c.fillStyle = '#6fb4ff'; c.fill(); c.lineWidth = 1.7; c.strokeStyle = INK; c.stroke(); }
  const text = s.text ?? '';
  let size = 17;
  c.font = `800 ${size}px ${font}`;
  const room = bw - 64, wide = c.measureText(text).width;
  if (wide > room) { size = Math.max(9, Math.floor((size * room) / wide)); c.font = `800 ${size}px ${font}`; }
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 3.6; c.strokeStyle = INK; c.strokeText(text, W / 2, by + bh / 2 + 1);
  c.fillStyle = '#ffe28a'; c.fillText(text, W / 2, by + bh / 2 + 1);

  // him
  const near = Math.abs(g.player.x + g.player.w / 2 - (s.x * TS + 118)) < 140;
  const pic = (near ? yavelaPic('cheer') : null) ?? yavelaPic('idle');
  if (pic) {
    const bob = near ? Math.abs(Math.sin(t * 7)) * 4 : 0;
    c.drawImage(pic, 118 - 21, -59 - bob, 42, 60);
  }
  c.restore();
}

const ROLE_COLOR: Record<'sensei' | 'yavela', string> = { sensei: '#ffc94a', yavela: '#7fb8ff' };

/** When the other player is out of sight: a coloured disc at the edge of the screen, with an arrow towards him. */
function drawPartnerEdge(c: Ctx, gh: Ghost, cam: { x: number; y: number; scale: number }, vw: number, vh: number, font: string): void {
  const u = cam.scale;
  const sx = (gh.p.x + gh.p.w / 2 - cam.x) * u, sy = (gh.p.y + gh.p.h / 2 - cam.y) * u;
  if (sx > 6 && sx < vw - 6 && sy > 6 && sy < vh - 6) return;
  const ex = Math.max(26, Math.min(vw - 26, sx)), ey = Math.max(118, Math.min(vh - 26, sy));
  const a = Math.atan2(sy - ey, sx - ex);
  const col = ROLE_COLOR[gh.role];
  c.save();
  c.translate(ex, ey);
  c.globalAlpha = 0.95;
  c.beginPath(); c.arc(0, 0, 16, 0, TAU); c.fillStyle = col; c.fill(); c.lineWidth = 2.4; c.strokeStyle = INK; c.stroke();
  c.save(); c.rotate(a); c.beginPath(); c.moveTo(25, 0); c.lineTo(17, -7); c.lineTo(17, 7); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 2; c.stroke(); c.restore();
  c.fillStyle = INK; c.font = `900 15px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(gh.role === 'yavela' ? 'ყ' : 'ს', 0, 1);
  c.restore();
}

function drawSpring(c: Ctx, x: number, y: number, sq: number): void {
  c.save(); c.translate(x + 16, y + TS);
  const h = 15 - sq * 22 * 0.4;
  c.fillStyle = '#4a4f5c'; c.fillRect(-12, -3, 24, 3); c.strokeStyle = INK; c.lineWidth = 1.4; c.strokeRect(-12, -3, 24, 3);
  c.strokeStyle = INK; c.lineWidth = 5.4; c.beginPath(); c.moveTo(-9, -3);
  for (let i = 0; i < 4; i++) { c.lineTo(9, -3 - h * (i + 0.5) / 4); c.lineTo(-9, -3 - h * (i + 1) / 4); }
  c.stroke();
  c.strokeStyle = '#ffcf4a'; c.lineWidth = 2.8; c.beginPath(); c.moveTo(-9, -3);
  for (let i = 0; i < 4; i++) { c.lineTo(9, -3 - h * (i + 0.5) / 4); c.lineTo(-9, -3 - h * (i + 1) / 4); }
  c.stroke();
  c.fillStyle = '#d9453a'; c.fillRect(-13, -4 - h - 3, 26, 5); c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(-13, -4 - h - 3, 26, 5);
  c.restore();
}

function drawMover(c: Ctx, m: { x: number; y: number; w: number }, t: number): void {
  c.save(); c.translate(m.x, m.y);
  c.fillStyle = '#b87d48'; c.fillRect(0, 0, m.w, 12); c.fillStyle = '#d5a066'; c.fillRect(0, 0, m.w, 4);
  c.strokeStyle = INK; c.lineWidth = 1.8; c.strokeRect(0.9, 0.9, m.w - 1.8, 10.2);
  c.fillStyle = '#4a4f5c'; c.fillRect(0, 0, 6, 12); c.fillRect(m.w - 6, 0, 6, 12); c.strokeRect(0.9, 0.9, 5, 10.2); c.strokeRect(m.w - 5.9, 0.9, 5, 10.2);
  for (const wx of [m.w * 0.22, m.w * 0.78]) {
    c.save(); c.translate(wx, 16); c.rotate(t * 3); c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fillStyle = '#6a4326'; c.fill(); c.lineWidth = 1.6; c.stroke();
    c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); c.moveTo(0, -5); c.lineTo(0, 5); c.stroke(); c.restore();
  }
  c.restore();
}

function drawShot(c: Ctx, s: Shot, t: number, floorY: number): void {
  const cx = s.x + s.w / 2, cy = s.y + s.h / 2;
  if (s.delay !== undefined && s.delay > 0) {
    // a warning: a shadow on the floor, or a mark where the fire will be
    const k = 1 - Math.min(1, s.delay / 0.9);
    if (s.kind === 'flame') {
      c.save(); c.globalAlpha = 0.35 + 0.35 * Math.abs(Math.sin(t * 16)); c.fillStyle = '#ff6a2a'; c.fillRect(s.x, floorY - 8, s.w, 8);
      c.strokeStyle = '#ff6a2a'; c.setLineDash([5, 4]); c.lineWidth = 2; c.strokeRect(s.x, s.y, s.w, s.h); c.restore();
    } else if (s.kind === 'crumb') {
      c.save(); c.globalAlpha = 0.25 + k * 0.4; ell2(c, cx, floorY - 1, 6 + k * 8, 3 + k * 2, '#000'); c.restore();
    }
    return;
  }
  c.save(); c.translate(cx, cy);
  switch (s.kind) {
    case 'tomato': c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fillStyle = '#e0392e'; c.fill(); c.lineWidth = 1.8; c.strokeStyle = INK; c.stroke(); c.fillStyle = '#3f9b3a'; c.fillRect(-2.5, -7, 5, 3); break;
    case 'dough': c.rotate(t * 8); c.beginPath(); c.arc(0, 0, 8, 0, TAU); c.fillStyle = '#f2d7a0'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke(); c.strokeStyle = 'rgba(140,95,50,.6)'; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, 4, 0.5, 4); c.stroke(); break;
    case 'soup': case 'rain': {
      c.rotate(s.kind === 'rain' ? 0 : Math.atan2(s.vy, s.vx) + Math.PI / 2);
      c.beginPath(); c.moveTo(0, -9); c.quadraticCurveTo(9, 2, 0, 8); c.quadraticCurveTo(-9, 2, 0, -9); c.closePath(); c.fillStyle = '#f09a2a'; c.fill(); c.lineWidth = 1.8; c.strokeStyle = INK; c.stroke();
      c.fillStyle = 'rgba(255,240,180,.7)'; c.beginPath(); c.arc(-2, 0, 2, 0, TAU); c.fill(); break;
    }
    case 'pin': c.rotate(t * 14); c.fillStyle = '#c58a4f'; c.fillRect(-9, -3.2, 18, 6.4); c.strokeStyle = INK; c.lineWidth = 1.6; c.strokeRect(-9, -3.2, 18, 6.4); c.fillStyle = '#a56a35'; c.fillRect(-13, -1.6, 4, 3.2); c.fillRect(9, -1.6, 4, 3.2); break;
    case 'crumb': c.rotate(t * 5 + s.x); c.beginPath(); c.moveTo(-7, 3); c.lineTo(-3, -7); c.lineTo(6, -5); c.lineTo(7, 4); c.closePath(); c.fillStyle = '#8a909e'; c.fill(); c.lineWidth = 1.8; c.strokeStyle = INK; c.stroke(); break;
    case 'flame': {
      const f = Math.sin(t * 24 + s.x) * 3;
      c.translate(0, s.h / 2);
      c.beginPath(); c.moveTo(-s.w / 2, 0); c.quadraticCurveTo(-s.w / 2 - 4, -s.h * 0.6, -3 + f, -s.h); c.quadraticCurveTo(0, -s.h * 0.7, 3 - f, -s.h * 0.95); c.quadraticCurveTo(s.w / 2 + 4, -s.h * 0.6, s.w / 2, 0); c.closePath();
      const gr = c.createLinearGradient(0, 0, 0, -s.h); gr.addColorStop(0, '#ffe46a'); gr.addColorStop(0.5, '#ff8a2a'); gr.addColorStop(1, '#d83a3a'); c.fillStyle = gr; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke(); break;
    }
    case 'herring': c.rotate(Math.atan2(s.vy, Math.abs(s.vx)) * (s.vx >= 0 ? 1 : -1)); drawFish(c, 'common', 0, 0, s.vx >= 0 ? 1 : -1, 0.28, t, 'hooked'); break;
    case 'shoe': c.rotate(t * 11); rrect2(c, -6, -3.5, 12, 7, 2.5, '#d94aa0'); c.fillStyle = '#d94aa0'; c.beginPath(); c.moveTo(-6, 3.5); c.lineTo(-8, 9); c.lineTo(-4.5, 9); c.closePath(); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.5; c.stroke(); break;
    case 'howl': {
      // a crescent of sound, going along the floor: a dark core, a pale edge
      c.scale(s.vx >= 0 ? 1 : -1, 1);
      const pulse = 1 + Math.sin(t * 20) * 0.06;
      c.beginPath(); c.moveTo(-s.w / 2, s.h / 2); c.quadraticCurveTo(s.w / 2 + 4, s.h / 2 - 2, s.w / 2 + 2, -s.h / 2 * pulse); c.quadraticCurveTo(-2, -2, -s.w / 2, s.h / 2); c.closePath();
      c.fillStyle = '#9b4fd8'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke();
      c.strokeStyle = '#f0d8ff'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-s.w / 4, s.h / 2 - 3); c.quadraticCurveTo(s.w / 3, s.h / 2 - 4, s.w / 2 - 2, -s.h / 4); c.stroke();
      break;
    }
    case 'wave': {
      c.beginPath(); c.moveTo(-s.w / 2, s.h / 2); for (let i = 0; i < 4; i++) c.lineTo(-s.w / 2 + (i + 0.5) * s.w / 4, -s.h / 2 + (i % 2) * 3); c.lineTo(s.w / 2, s.h / 2); c.closePath();
      c.fillStyle = '#ffe9b0'; c.fill(); c.lineWidth = 2; c.strokeStyle = INK; c.stroke(); break;
    }
  }
  c.restore();
}

function rrect2(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string): void {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  c.fillStyle = fill; c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.stroke();
}

function ell2(c: Ctx, x: number, y: number, rx: number, ry: number, color: string): void { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fillStyle = color; c.fill(); }

// ── The whole picture ──────────────────────────────────────────────────────────

/** Draw everything. `vw` and `vh` are the size in CSS pixels; the canvas itself is `dpr` times as big. */
export function drawFrame(c: Ctx, g: Game, cam: Camera, fx: Fx[], t: number, vw: number, vh: number, dpr: number, font: string): void {
  const u = cam.scale;
  const theme = g.level.theme;
  const A = atlas(theme);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.imageSmoothingEnabled = true;
  backdrop(c, theme, vw, vh, cam.x, cam.y, u, t);

  // the world
  const shake = cam.shake;
  const jx = shake > 0 ? (Math.random() - 0.5) * shake * 9 : 0, jy = shake > 0 ? (Math.random() - 0.5) * shake * 9 : 0;
  const k = dpr * u;
  c.setTransform(k, 0, 0, k, Math.round((-cam.x * u + jx) * dpr), Math.round((-cam.y * u + jy) * dpr));

  const L = g.level;
  const viewW = vw / u, viewH = vh / u;
  const x0 = Math.max(0, Math.floor(cam.x / TS) - 1), x1 = Math.min(L.w - 1, Math.ceil((cam.x + viewW) / TS) + 1);
  const y0 = Math.max(0, Math.floor(cam.y / TS) - 1), y1 = Math.min(L.h - 1, Math.ceil((cam.y + viewH) / TS) + 1);
  const hash = (x: number, y: number) => ((x * 73856093) ^ (y * 19349663)) >>> 0;

  // below the level there is only more of whatever it is made of
  if (cam.y + viewH > L.h * TS) { c.fillStyle = PAL[theme].fill2; c.fillRect(cam.x - 10, L.h * TS, viewW + 20, viewH); }

  // the soup is orange in the story, and in the bright worlds it is the sea, or a compote: it kills just the same
  const SC = theme === 'lagoon' || theme === 'moonlit' ? { top: '#5fd0f0', mid: '#2aa5d8', low: '#1b7fc0', line: '#e0f8ff' }
    : theme === 'carnival' ? { top: '#ff8ac4', mid: '#f0589e', low: '#c93a82', line: '#ffe0f0' } : { top: '#f6b04a', mid: '#e8932c', low: '#d97a1c', line: '#ffe9b0' };
  const soupTop: number[] = [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      const tt = tileAt(g, tx, ty);
      if (tt === Tile.EMPTY) continue;
      const px = tx * TS, py = ty * TS;
      const h = hash(tx, ty);
      switch (tt) {
        case Tile.SOLID: {
          const above = ty > 0 ? tileAt(g, tx, ty - 1) : Tile.SOLID;
          const covered = above === Tile.SOLID || above === Tile.DOUGH || above === Tile.CRUMBLE;
          c.drawImage(covered ? A.fill[h % 4]! : A.top[h % 3]!, px, py, TS + 0.5, TS + 0.5);
          break;
        }
        case Tile.ONEWAY: c.drawImage(A.oneway, px, py, TS, TS); break;
        case Tile.SPIKES: c.drawImage(A.spikes, px, py, TS, TS); break;
        case Tile.DOUGH: c.drawImage(A.dough, px, py, TS, TS); break;
        case Tile.CRUMBLE: {
          const cr = g.crumble.get(ty * L.w + tx);
          const sh = cr && !cr.fallen ? Math.sin(t * 90 + tx) * 1.4 : 0;
          c.drawImage(A.crumble, px + sh, py, TS, TS);
          break;
        }
        case Tile.SOUP: soupTop.push(tx, ty); break;
      }
    }
  }

  // an open pit gets dark as it goes down
  {
    const pg = c.createLinearGradient(0, 13 * TS, 0, 17 * TS);
    pg.addColorStop(0, 'rgba(12,6,22,0)'); pg.addColorStop(1, 'rgba(12,6,22,.92)');
    c.fillStyle = pg;
    let run = -1;
    for (let tx = x0; tx <= x1 + 1; tx++) {
      const open = tx <= x1 && tileAt(g, tx, 15) === Tile.EMPTY && tileAt(g, tx, 14) === Tile.EMPTY;
      if (open && run < 0) run = tx;
      if (!open && run >= 0) { c.fillRect(run * TS, 13 * TS, (tx - run) * TS, 4 * TS + viewH); run = -1; }
    }
  }

  // the shop the first stage begins at
  for (const sh of shopsOf(L)) { if (sh.x * TS + (sh.w ?? 7) * TS > cam.x && sh.x * TS < cam.x + viewW) drawShop(c, sh, g, t, font); }

  // signs, flags, springs, platforms, the door
  for (const s of g.signs) {
    if (!(s.x + TS > cam.x && s.x < cam.x + viewW)) continue;
    const near = Math.abs(g.player.x + 10 - (s.x + 16)) < 60;
    if (s.npc === undefined) drawSign(c, s.x, s.y, near, t);
    else { drawNpc(c, s.x, s.y, s.npc, near, t); nameTag(c, s.x + 16, s.y + TS - 68, s.npc === 0 ? TOKO_NAME : CHEF_NAME, font); }
  }
  for (const f of g.checkpoints) if (f.x + TS > cam.x - 30 && f.x < cam.x + viewW + 30) drawFlag(c, f.x, f.y, f.hit, t);
  for (const s of g.springs) drawSpring(c, s.x, s.y, s.t / 0.3);
  for (const m of g.movers) drawMover(c, m, t);
  drawExit(c, g, t);

  // what is left on the floor, then what can still be eaten
  for (const b of g.bodies) drawBody(c, b);
  for (const it of g.items) if (!it.taken && it.x > cam.x - 30 && it.x < cam.x + viewW + 30) drawItem(c, it, t);

  // the soup monster is under the surface of the soup, so it goes first
  if (g.boss && g.boss.id === 'soup') drawBoss(c, g.boss, t, g);
  for (const e of g.enemies) {
    if (e.x + 40 > cam.x && e.x < cam.x + viewW + 40) {
      drawEnemy(c, e, t, g);
      // the cook who throws the tomatoes has his name over his tall hat
      if (e.kind === 'shooter' && e.state !== 'dying') nameTag(c, e.x + e.w / 2, e.y + e.h - (e.skin === 6 ? 58 : 52), e.skin === 6 ? TOKO_NAME : CHEF_NAME, font);
    }
  }
  if (g.boss && g.boss.id !== 'soup') drawBoss(c, g.boss, t, g);
  if (g.boss && g.boss.vulnerable && g.boss.alive) {
    const b = bossBox(g.boss);
    if (b) { c.save(); c.globalAlpha = 0.5 + Math.sin(t * 10) * 0.2; c.strokeStyle = '#fff2a0'; c.lineWidth = 2; c.setLineDash([6, 5]); c.strokeRect(b.x - 3, b.y - 3, b.w + 6, b.h + 6); c.restore(); }
  }

  // the soup itself, over everything that sank into it
  const surf = (x: number) => Math.sin(x * 0.07 + t * 3.2) * 2.2 + Math.sin(x * 0.19 - t * 4.1) * 1.2;
  for (let i = 0; i < soupTop.length; i += 2) {
    const tx = soupTop[i]!, ty = soupTop[i + 1]!;
    const above = ty > 0 ? tileAt(g, tx, ty - 1) : Tile.EMPTY;
    const px = tx * TS, py = ty * TS;
    const isTop = above !== Tile.SOUP;
    const gr = c.createLinearGradient(0, py, 0, py + TS);
    gr.addColorStop(0, isTop ? SC.top : SC.mid); gr.addColorStop(1, SC.low);
    c.fillStyle = gr; c.globalAlpha = 0.96;
    if (isTop) {
      c.beginPath(); c.moveTo(px, py + 5 + surf(px)); for (let sx = 0; sx <= TS; sx += 8) c.lineTo(px + sx, py + 5 + surf(px + sx)); c.lineTo(px + TS, py + TS + 1); c.lineTo(px, py + TS + 1); c.closePath(); c.fill();
      c.globalAlpha = 1; c.strokeStyle = SC.line; c.lineWidth = 2; c.beginPath(); c.moveTo(px, py + 5 + surf(px)); for (let sx = 0; sx <= TS; sx += 8) c.lineTo(px + sx, py + 5 + surf(px + sx)); c.stroke();
      const ph = (t * 0.9 + tx * 0.37) % 1;
      c.fillStyle = 'rgba(255,240,190,.85)'; c.beginPath(); c.arc(px + 10 + (tx % 3) * 6, py + 6 - ph * 4, 2 + ph * 2, 0, TAU); c.fill();
    } else { c.fillRect(px, py, TS + 0.5, TS + 0.5); c.globalAlpha = 1; }
  }
  c.globalAlpha = 1;

  for (const s of g.shots) drawShot(c, s, t, g.boss ? g.boss.floorY : L.h * TS);
  if (g.cap) (g.role === 'yavela' ? drawStarPin : drawCap)(c, g.cap, t);
  // the other player: in the picture, with his name over his head, a little less solid than the one who is playing
  const gh = g.partner;
  if (gh && gh.has) {
    c.save(); c.globalAlpha = gh.paused ? 0.5 : 0.9;
    drawSensei(c, gh.p, t, gh.role);
    c.restore();
    nameTag(c, gh.p.x + gh.p.w / 2, gh.p.y + gh.p.h - 53, gh.name, font, ROLE_COLOR[gh.role]);
  }
  drawSensei(c, g.player, t, g.role);
  // somebody watching sees both of them named: the one the picture follows has his name over his head too
  if (g.observer?.name) nameTag(c, g.player.x + g.player.w / 2, g.player.y + g.player.h - 53, g.observer.name, font, ROLE_COLOR[g.role]);
  drawFx(c, fx, font);

  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (gh && gh.has) drawPartnerEdge(c, gh, cam, vw, vh, font);
  // a darker edge, to keep the eye in the middle
  const vg = c.createRadialGradient(vw / 2, vh / 2, Math.min(vw, vh) * 0.45, vw / 2, vh / 2, Math.max(vw, vh) * 0.78);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.28)');
  c.fillStyle = vg; c.fillRect(0, 0, vw, vh);
}
