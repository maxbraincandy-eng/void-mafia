/**
 * სენსეის კუჭები — the people and the food, drawn with paths and nothing else.
 *
 * No images are loaded anywhere in this game: everything on the screen is a handful of curves with
 * an outline round them, so it is sharp at every size and costs nothing to download.
 *
 * Sensei himself is here, and so is the thing he must never lose: the black cap. The word on it is
 * the one place the real name of the cap is written, and it is a picture of a word, a few pixels
 * high. Wherever the game talks about the cap it says დიზელის ქუდი.
 */

import type { Player, Enemy, CapEntity, Item, Body, Game } from './senseiEngine.js';
import type { Boss } from './senseiBosses.js';
import type { Role } from './senseiTypes.js';

export const INK = '#2a1a14';
const TAU = Math.PI * 2;

type Ctx = CanvasRenderingContext2D;

function ell(c: Ctx, x: number, y: number, rx: number, ry: number, rot = 0): void { c.beginPath(); c.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), rot, 0, TAU); }
function paint(c: Ctx, fill: string | CanvasGradient | null, lw = 2): void {
  if (fill) { c.fillStyle = fill; c.fill(); }
  if (lw > 0) { c.lineWidth = lw; c.strokeStyle = INK; c.lineJoin = 'round'; c.lineCap = 'round'; c.stroke(); }
}
function rrect(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function limb(c: Ctx, x0: number, y0: number, x1: number, y1: number, w: number, color: string): void {
  c.lineCap = 'round';
  c.strokeStyle = INK; c.lineWidth = w + 2.4; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
}
function star(c: Ctx, x: number, y: number, r: number, rot: number, fill: string): void {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot + i * Math.PI / 5 - Math.PI / 2, rr2 = i % 2 ? r * 0.45 : r; c.lineTo(x + Math.cos(a) * rr2, y + Math.sin(a) * rr2); }
  c.closePath(); paint(c, fill, 1.2);
}

// ── A khinkali, and what is left of it ─────────────────────────────────────────

/**
 * The whole khinkali is a plump little bag, gathered at the top into pleats that end in a knob.
 * The knob is the კუჭი. With `top: false` it has been bitten off and only the stump is left, which
 * is how he leaves every one of them.
 */
export function drawKhinkali(c: Ctx, x: number, y: number, s: number, o: { top?: boolean; gold?: boolean; t?: number; glow?: boolean } = {}): void {
  const top = o.top !== false, gold = !!o.gold, t = o.t ?? 0;
  const w = s * 0.5, h = s * 0.5;
  c.save();
  c.translate(x, y);
  if (gold || o.glow) {
    const gr = c.createRadialGradient(0, 0, 2, 0, 0, s * 0.95);
    gr.addColorStop(0, gold ? 'rgba(255,224,110,.6)' : 'rgba(255,240,200,.4)');
    gr.addColorStop(1, 'rgba(255,224,110,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(0, 0, s * 0.95, 0, TAU); c.fill();
  }
  c.beginPath();
  c.moveTo(-w * 0.28, -h * 0.5);
  c.bezierCurveTo(-w * 1.3, -h * 0.05, -w * 1.15, h * 0.98, 0, h * 0.92);
  c.bezierCurveTo(w * 1.15, h * 0.98, w * 1.3, -h * 0.05, w * 0.28, -h * 0.5);
  c.closePath();
  const g = c.createLinearGradient(-w, 0, w, 0);
  g.addColorStop(0, gold ? '#ffe27a' : '#fffaf0'); g.addColorStop(1, gold ? '#e9a41c' : '#e6d2ac');
  paint(c, g, 1.8);
  // the pleats, all running up to the same point
  c.strokeStyle = gold ? 'rgba(150,90,0,.6)' : 'rgba(130,90,50,.55)'; c.lineWidth = 1;
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * w * 0.09, -h * 0.47); c.quadraticCurveTo(i * w * 0.6, h * 0.05, i * w * 0.68, h * 0.62); c.stroke(); }
  if (top) {
    const bob = Math.sin(t * 4) * 0.6;
    ell(c, 0, -h * 0.66 + bob, w * 0.32, w * 0.28);
    paint(c, gold ? '#fff2a8' : '#fff7e6', 1.8);
    c.strokeStyle = 'rgba(130,90,50,.7)'; c.lineWidth = 0.9;
    c.beginPath(); c.arc(0, -h * 0.66 + bob, w * 0.13, 0.4, 4.4); c.stroke();
  } else {
    ell(c, 0, -h * 0.5, w * 0.34, w * 0.13);
    paint(c, '#dcc08f', 1.4);
    ell(c, 0, -h * 0.49, w * 0.14, w * 0.05);
    c.fillStyle = '#b9935c'; c.fill();
  }
  c.restore();
}

/** The little ring of steam over something hot. */
export function drawSteam(c: Ctx, x: number, y: number, t: number, s = 1): void {
  c.save();
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1.6 * s; c.lineCap = 'round';
  for (let i = -1; i <= 1; i++) {
    const ph = t * 2 + i * 1.7;
    c.beginPath(); c.moveTo(x + i * 5 * s, y);
    c.bezierCurveTo(x + i * 5 * s + Math.sin(ph) * 3 * s, y - 5 * s, x + i * 5 * s - Math.sin(ph) * 3 * s, y - 9 * s, x + i * 5 * s + Math.sin(ph + 1) * 2 * s, y - 14 * s);
    c.stroke();
  }
  c.restore();
}

// ── Medals: what Yavela takes where Sensei eats ────────────────────────────────

const METALS = {
  bronze: { hi: '#f0b27a', mid: '#cd7f32', lo: '#7a4318', ribbon: '#d63a4b' },
  silver: { hi: '#ffffff', mid: '#c4ccd8', lo: '#7d8999', ribbon: '#3d8bff' },
  gold: { hi: '#fff3b0', mid: '#ffd24a', lo: '#b97a00', ribbon: '#d63a4b' },
};
export type Metal = keyof typeof METALS;

/** A medal on its ribbon, `s` across. */
export function drawMedal(c: Ctx, x: number, y: number, s: number, metal: Metal, t = 0): void {
  const m = METALS[metal], r = s * 0.3;
  c.save();
  c.translate(x, y);
  // the ribbon
  c.fillStyle = m.ribbon; c.strokeStyle = INK; c.lineWidth = 1.4; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-r * 0.9, -r * 2.3); c.lineTo(-r * 0.15, -r * 0.5); c.lineTo(-r * 0.95, -r * 0.1); c.lineTo(-r * 1.55, -r * 2.1); c.closePath(); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(r * 0.9, -r * 2.3); c.lineTo(r * 0.15, -r * 0.5); c.lineTo(r * 0.95, -r * 0.1); c.lineTo(r * 1.55, -r * 2.1); c.closePath(); c.fill(); c.stroke();
  // the disc
  const gr = c.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r * 1.2);
  gr.addColorStop(0, m.hi); gr.addColorStop(0.55, m.mid); gr.addColorStop(1, m.lo);
  c.beginPath(); c.arc(0, 0, r, 0, TAU); paint(c, gr, 1.8);
  c.beginPath(); c.arc(0, 0, r * 0.72, 0, TAU); c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 1; c.stroke();
  star(c, 0, r * 0.05, r * 0.5, 0, m.lo);
  // a glint that goes across now and then
  const k = (t * 0.7) % 1;
  if (k < 0.3) { c.globalAlpha = Math.sin(k / 0.3 * Math.PI) * 0.75; c.fillStyle = '#fff'; c.beginPath(); c.ellipse(-r * 0.4 + k * r * 2, -r * 0.25, r * 0.16, r * 0.5, 0.6, 0, TAU); c.fill(); c.globalAlpha = 1; }
  c.restore();
}

/** The cup: what a golden kuchi is, to Yavela. */
export function drawCup(c: Ctx, x: number, y: number, s: number, t = 0): void {
  const k = s / 28;
  c.save();
  c.translate(x, y + 9 * k);
  c.scale(k, k);
  c.lineJoin = 'round'; c.lineCap = 'round'; c.strokeStyle = INK;
  const gr = c.createLinearGradient(-10, -22, 10, 0); gr.addColorStop(0, '#fff3b0'); gr.addColorStop(0.5, '#ffd24a'); gr.addColorStop(1, '#b97a00');
  // the handles
  c.lineWidth = 2.6; c.beginPath(); c.moveTo(-9, -18); c.quadraticCurveTo(-17, -17, -12, -9); c.stroke();
  c.beginPath(); c.moveTo(9, -18); c.quadraticCurveTo(17, -17, 12, -9); c.stroke();
  c.strokeStyle = '#e0a100'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(-9, -18); c.quadraticCurveTo(-17, -17, -12, -9); c.moveTo(9, -18); c.quadraticCurveTo(17, -17, 12, -9); c.stroke();
  // the bowl, the stem, the foot
  c.strokeStyle = INK;
  c.beginPath(); c.moveTo(-10, -24); c.lineTo(10, -24); c.quadraticCurveTo(10, -8, 0, -7); c.quadraticCurveTo(-10, -8, -10, -24); c.closePath(); paint(c, gr, 1.8);
  c.fillStyle = '#e0a100'; c.fillRect(-2.4, -8, 4.8, 6); c.lineWidth = 1.4; c.strokeRect(-2.4, -8, 4.8, 6);
  c.fillStyle = '#b97a00'; c.fillRect(-8, -2.6, 16, 4); c.strokeRect(-8, -2.6, 16, 4);
  star(c, 0, -16, 4.6, 0, '#b97a00');
  c.fillStyle = 'rgba(255,255,255,.7)'; c.fillRect(-7, -22, 2.2, 10);
  c.restore();
  void t;
}

export function drawItem(c: Ctx, it: Item, t: number): void {
  if (it.taken) return;
  const bob = Math.sin(it.bob) * 2.2;
  if ((it.own ?? 'sensei') === 'yavela') {
    // a medal for the ones that are worth one, a cup for the ones that are worth ten
    const big = it.from === 'boss';
    const size = big ? 46 : it.gold ? 30 : 24;
    if (it.gold) {
      const gr = c.createRadialGradient(it.x, it.y + bob, 2, it.x, it.y + bob, size * 0.95);
      gr.addColorStop(0, 'rgba(255,224,110,.55)'); gr.addColorStop(1, 'rgba(255,224,110,0)');
      c.fillStyle = gr; c.beginPath(); c.arc(it.x, it.y + bob, size * 0.95, 0, TAU); c.fill();
      drawCup(c, it.x, it.y + bob, size, t);
      for (let i = 0; i < (big ? 4 : 2); i++) {
        const a = t * 2.2 + i * (TAU / (big ? 4 : 2)) + it.id;
        star(c, it.x + Math.cos(a) * size * 0.62, it.y + bob + Math.sin(a) * size * 0.5, big ? 4.5 : 3, a, '#fff6b0');
      }
    } else {
      drawMedal(c, it.x, it.y + bob + 3, size, (['bronze', 'silver', 'gold'] as const)[it.id % 3]!, t + it.id);
    }
    return;
  }
  const big = it.from === 'boss';
  const size = big ? 46 : it.gold ? 28 : 22;
  drawKhinkali(c, it.x, it.y + bob, size, { gold: it.gold, t: t + it.id, glow: !it.gold && it.from !== 'level' });
  if (it.gold) {
    for (let i = 0; i < (big ? 4 : 2); i++) {
      const a = t * 2.2 + i * (TAU / (big ? 4 : 2)) + it.id;
      star(c, it.x + Math.cos(a) * size * 0.62, it.y + bob + Math.sin(a) * size * 0.5, big ? 4.5 : 3, a, '#fff6b0');
    }
  }
}

/** What he left: the khinkali with no top. */
export function drawBody(c: Ctx, b: Body): void {
  c.save();
  c.translate(b.x, b.y);
  c.rotate(b.rot * 0.3);
  c.globalAlpha = Math.min(1, b.life / 2);
  drawKhinkali(c, 0, 0, 20, { top: false });
  c.restore();
}

// ── The cap ────────────────────────────────────────────────────────────────────

/** The cap on its own: a black dome, a brim, and on the front, tiny, the name. */
export function drawCapShape(c: Ctx, scale = 1, withName = true): void {
  c.save();
  c.scale(scale, scale);
  // the dome
  c.beginPath();
  c.moveTo(-9.5, 0);
  c.bezierCurveTo(-10, -10.5, 10, -10.5, 9.5, 0);
  c.closePath();
  paint(c, '#17171c', 1.8);
  // a shine
  c.strokeStyle = 'rgba(255,255,255,.22)'; c.lineWidth = 1.3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-5.5, -6.5); c.quadraticCurveTo(-2.5, -9, 1.5, -8.6); c.stroke();
  // the seam and the button
  c.strokeStyle = 'rgba(255,255,255,.12)'; c.lineWidth = 0.8;
  c.beginPath(); c.moveTo(0, -9.4); c.lineTo(0, -1); c.stroke();
  c.fillStyle = '#17171c'; c.beginPath(); c.arc(0, -9.6, 1.1, 0, TAU); c.fill();
  // the brim, to the front (right)
  c.beginPath();
  c.moveTo(1, -1.4); c.quadraticCurveTo(12, -3.6, 16.5, 0.6); c.quadraticCurveTo(9, 2.4, 1, 1.4); c.closePath();
  paint(c, '#101014', 1.6);
  if (withName) {
    c.fillStyle = '#f4f4f4';
    c.font = `bold ${scale > 1.5 ? 4.4 : 3.6}px "Arial Black", Arial, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.save(); c.translate(4.5, -4.9); c.rotate(0.05);
    c.fillText('DIESEL', 0, 0);
    c.restore();
  }
  c.restore();
}

export function drawCap(c: Ctx, cap: CapEntity, t: number): void {
  c.save();
  c.translate(cap.x + 9, cap.y + 8);
  if (cap.onGround) {
    // resting: a bobbing arrow, so he can see where it is
    c.save();
    c.translate(0, -16 + Math.sin(t * 6) * 3);
    c.beginPath(); c.moveTo(-5, -4); c.lineTo(5, -4); c.lineTo(0, 4); c.closePath(); paint(c, '#ffd23a', 1.6);
    c.restore();
  }
  c.rotate(cap.rot);
  drawCapShape(c, 1.15);
  c.restore();
}

/** The blue star of his rank, knocked off his lapel: it lies where it fell, and then it comes back. */
export function drawStarPin(c: Ctx, cap: CapEntity, t: number): void {
  c.save();
  c.translate(cap.x + 9, cap.y + 8);
  if (cap.onGround) {
    c.save();
    c.translate(0, -16 + Math.sin(t * 6) * 3);
    c.beginPath(); c.moveTo(-5, -4); c.lineTo(5, -4); c.lineTo(0, 4); c.closePath(); paint(c, '#ffd23a', 1.6);
    c.restore();
  }
  c.rotate(cap.rot);
  star(c, 0, 0, 10, 0, '#4aa3ff');
  star(c, 0, 0, 4.4, 0, '#bfe0ff');
  c.restore();
}

// ── Sensei ─────────────────────────────────────────────────────────────────────

const SKIN = '#f2c79c';
const SHIRT = '#2f7aa8';
const PANTS = '#4a5368';
// Yavela: dark suit, dark hair, a short beard
const YSKIN = '#e3a982';
const YSUIT = '#15171f';
const YPANTS = '#1c1f2b';
const YHAIR = '#2b1d15';
const YBEARD = '#3a2a22';

/**
 * Sensei: round, hungry, and in the cap. He leans into a run, stretches in a jump, puffs his cheeks
 * when he eats, and without the cap he is a different man: a few stiff hairs, wide eyes, sweat.
 *
 * `who` says whose body this is. Yavela moves exactly as he does — the same legs, the same lean, the
 * same stretch — in a dark suit and a short beard, with the blue star of his rank on the lapel where
 * Sensei has the cap: knocked off it, he is the same man in the same panic.
 */
export function drawSensei(c: Ctx, p: Player, t: number, who: Role = 'sensei'): void {
  const yav = who === 'yavela';
  const skin = yav ? YSKIN : SKIN, pants = yav ? YPANTS : PANTS, sleeve = yav ? YSUIT : SKIN;
  const cx = p.x + p.w / 2, by = p.y + p.h;
  const moving = Math.abs(p.vx) > 25 && p.onGround;
  const air = !p.onGround;
  const ph = t * 15;
  c.save();
  c.translate(cx, by);
  if (p.invuln > 0 && p.dashT <= 0 && p.spinT <= 0 && p.alive && Math.floor(t * 14) % 2 === 0) c.globalAlpha = 0.45;

  // a dash leaves ghosts behind
  if (p.dashT > 0) {
    for (let i = 3; i >= 1; i--) {
      c.save(); c.globalAlpha = 0.16 * (4 - i); c.translate(-p.facing * i * 11, 0); c.scale(p.facing, 1); c.rotate(0.28);
      c.fillStyle = '#fff'; ell(c, 0, -15, 9, 14); c.fill(); c.restore();
    }
  }

  let sx = 1, sy = 1;
  if (air) { const st = Math.max(-0.16, Math.min(0.16, -p.vy / 3200)); sy = 1 + st; sx = 1 - st * 0.7; }
  if (p.landSquash > 0) { sy *= 1 - 0.22 * p.landSquash; sx *= 1 + 0.22 * p.landSquash; }
  if (p.eatT > 0) sy *= 1 + Math.sin(t * 34) * 0.035;
  c.scale(p.facing * sx, sy);
  if (!p.alive) { c.translate(0, -14); c.rotate(t * 7); c.translate(0, 14); }
  else if (p.spinT > 0) { c.translate(0, -14); c.rotate(t * 24); c.translate(0, 14); }
  else if (p.dashT > 0) c.rotate(0.3);
  else if (moving) c.rotate(0.07);

  const bob = moving ? Math.abs(Math.sin(ph)) * -2 : Math.sin(t * 3) * 0.5;
  c.translate(0, bob);

  // legs
  let l1 = 0, l2 = 0;
  if (moving) { l1 = Math.sin(ph) * 0.85; l2 = -l1; }
  else if (air) { if (p.vy < 0) { l1 = 0.75; l2 = -0.4; } else { l1 = 0.25; l2 = -0.15; } }
  if (p.gliding) { l1 = 0.1; l2 = -0.1; }
  for (const [a, off] of [[l2, -3], [l1, 3]] as const) {
    const hx = off, hy = -9.5;
    const fx = hx + Math.sin(a) * 9.5, fy = hy + Math.cos(a) * 9.5 - (air && a > 0.5 ? 2 : 0);
    limb(c, hx, hy, fx, fy, 4.6, pants);
    ell(c, fx + 1.8, fy - 0.4, 4.8, 3); paint(c, yav ? '#0e0f14' : '#f6f6f6', 1.5);
  }

  // arms behind the body
  const armSwing = moving ? Math.sin(ph) * 0.9 : air ? (p.vy < 0 ? -2.3 : -1.0) : Math.sin(t * 3) * 0.08;
  const armUp = p.gliding || p.spinT > 0;
  const drawArm = (side: number, a: number) => {
    const sxp = side * 7.5, syp = -19.5;
    const ang = armUp ? -2.7 + side * 0.25 : a * side + side * 0.2 + (p.eatT > 0 && side > 0 ? -2.2 + Math.sin(t * 30) * 0.15 : 0);
    const ex = sxp + Math.sin(ang) * 9.5, ey = syp + Math.cos(ang) * 9.5;
    limb(c, sxp, syp, ex, ey, yav ? 4.4 : 4, sleeve);
    c.fillStyle = skin; c.beginPath(); c.arc(ex, ey, 2.6, 0, TAU); c.fill(); c.strokeStyle = INK; c.lineWidth = 1.2; c.stroke();
    if (p.eatT > 0 && side > 0) { if (yav) drawMedal(c, ex + 2, ey - 1, 9, 'gold', t); else drawKhinkali(c, ex + 2, ey - 3, 9, { top: p.eatT > 0.28 }); }
  };
  drawArm(-1, armSwing);

  if (yav) {
    // the suit: a white shirt, a red tie, the blue star on the lapel (until it is knocked off), and his medals
    rrect(c, -8.5, -24, 17, 16, 6); paint(c, YSUIT, 2);
    c.beginPath(); c.moveTo(-4.4, -24); c.lineTo(4.4, -24); c.lineTo(0, -13.5); c.closePath(); paint(c, '#f4f4f7', 1.2);
    c.beginPath(); c.moveTo(-0.9, -23); c.lineTo(0.9, -23); c.lineTo(1.5, -16); c.lineTo(0, -13.8); c.lineTo(-1.5, -16); c.closePath(); paint(c, '#a3222f', 1);
    c.fillStyle = '#2a2e3d';
    c.beginPath(); c.moveTo(-5, -24); c.lineTo(-0.6, -14.5); c.lineTo(-7.6, -16.6); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(5, -24); c.lineTo(0.6, -14.5); c.lineTo(7.6, -16.6); c.closePath(); c.fill();
    if (!p.hatless) star(c, -4.5, -19.3, 3.1, Math.sin(t * 2) * 0.15, '#4aa3ff');
    for (const [mx, col] of [[2.4, '#cd7f32'], [4.9, '#c4ccd8'], [7.2, '#ffd24a']] as const) { c.beginPath(); c.arc(mx, -14.4, 1.4, 0, TAU); c.fillStyle = col; c.fill(); c.lineWidth = 0.7; c.strokeStyle = INK; c.stroke(); }
  } else {
    // body, with the napkin tucked in
    rrect(c, -8.5, -24, 17, 16, 6); paint(c, SHIRT, 2);
    c.beginPath(); c.moveTo(-5, -24); c.lineTo(5, -24); c.lineTo(0, -15.5); c.closePath(); paint(c, '#fdfdf6', 1.3);
    c.strokeStyle = 'rgba(200,60,60,.7)'; c.lineWidth = 0.9; c.beginPath(); c.moveTo(-2.6, -21.5); c.lineTo(2.6, -21.5); c.stroke();
    c.beginPath(); c.moveTo(-1.5, -19); c.lineTo(1.5, -19); c.stroke();
  }
  drawArm(1, -armSwing);

  // head
  const hy = -30.5;
  ell(c, 0, hy, 9.4, 9.2); paint(c, skin, 2);
  ell(c, -9, hy + 1, 2.4, 3); paint(c, skin, 1.3);
  const cheek = p.eatT > 0 ? 3.3 + Math.sin(t * 34) * 0.9 : 2.2;
  c.fillStyle = 'rgba(255,120,120,.45)'; c.beginPath(); c.ellipse(5, hy + 4, cheek, cheek * 0.75, 0, 0, TAU); c.fill();
  if (yav) {
    // a short, unkempt beard along the jaw
    c.beginPath(); c.moveTo(-8.6, hy + 1.5); c.quadraticCurveTo(-8.8, hy + 10.5, 0, hy + 11); c.quadraticCurveTo(8.6, hy + 10.6, 9.2, hy + 1.8);
    c.quadraticCurveTo(7.4, hy + 5.6, 4.6, hy + 5.4); c.quadraticCurveTo(0.8, hy + 4.4, -3, hy + 5.4); c.quadraticCurveTo(-6.6, hy + 5.6, -8.6, hy + 1.5); c.closePath();
    c.fillStyle = YBEARD; c.fill(); c.lineWidth = 1.3; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
  }

  const panic = p.hatless && p.alive;
  const hurt = p.hurtT > 0 || !p.alive;
  // eyes
  if (hurt) {
    c.strokeStyle = INK; c.lineWidth = 1.6; c.lineCap = 'round';
    for (const ex of [1.6, 6.4]) { c.beginPath(); c.moveTo(ex - 1.5, hy - 2.8); c.lineTo(ex + 1.5, hy - 0.6); c.moveTo(ex + 1.5, hy - 2.8); c.lineTo(ex - 1.5, hy - 0.6); c.stroke(); }
  } else {
    const blink = !panic && Math.floor(t * 0.9) % 4 === 0 && (t * 0.9) % 1 < 0.1;
    for (const ex of [2.2, 6.7]) {
      if (blink) { c.strokeStyle = INK; c.lineWidth = 1.5; c.beginPath(); c.moveTo(ex - 1.8, hy - 1.5); c.lineTo(ex + 1.8, hy - 1.5); c.stroke(); continue; }
      ell(c, ex, hy - 1.7, panic ? 2.7 : 2.2, panic ? 3.4 : 2.9); paint(c, '#fff', 1.2);
      c.fillStyle = INK; c.beginPath(); c.arc(ex + (panic ? 0 : 0.7), hy - 1.4, panic ? 0.9 : 1.2, 0, TAU); c.fill();
    }
    // brows
    c.strokeStyle = INK; c.lineWidth = 1.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0.4, hy - (panic ? 7.2 : 5.4)); c.lineTo(3.8, hy - (panic ? 6.3 : 5.9)); c.moveTo(5.2, hy - (panic ? 6.3 : 5.9)); c.lineTo(8.6, hy - (panic ? 7.2 : 5.6)); c.stroke();
  }
  // mouth (on a beard it is the light line of a smile)
  c.strokeStyle = yav ? '#f1d2bd' : INK; c.lineWidth = 1.5; c.lineCap = 'round';
  if (p.eatT > 0) {
    const o = (Math.sin(t * 34) + 1) * 0.5;
    ell(c, 4.6, hy + 4.6, 2.8, 1 + o * 2.2); paint(c, '#8c2b2b', 1.3);
  } else if (panic || !p.alive) {
    ell(c, 4.6, hy + 5, 1.9, 2.6); paint(c, '#8c2b2b', 1.3);
  } else {
    c.beginPath(); c.arc(4.6, hy + 2.6, 3.1, 0.15, Math.PI - 0.25); c.stroke();
  }
  // stubble
  if (!yav) {
    c.fillStyle = 'rgba(60,40,30,.28)';
    for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(1.6 + i * 1.8, hy + 7.4 + (i % 2) * 0.7, 0.45, 0, TAU); c.fill(); }
  }

  if (p.hatless) {
    // hair, standing on end
    c.fillStyle = yav ? YHAIR : '#17171c'; c.strokeStyle = INK; c.lineWidth = 1.2; c.lineJoin = 'round';
    c.beginPath();
    c.moveTo(-8, hy - 4); c.lineTo(-9.5, hy - 12); c.lineTo(-5.5, hy - 8); c.lineTo(-4.2, hy - 15); c.lineTo(-0.8, hy - 9); c.lineTo(2.2, hy - 15.5); c.lineTo(3.4, hy - 8.6); c.lineTo(7.4, hy - 13); c.lineTo(7.6, hy - 5);
    c.quadraticCurveTo(0, hy - 8, -8, hy - 4); c.closePath(); c.fill(); c.stroke();
    // sweat
    c.fillStyle = '#8fd4ff';
    for (let i = 0; i < 2; i++) { const s2 = (t * 3 + i * 0.5) % 1; c.beginPath(); c.ellipse(-10 - i * 3, hy - 4 + s2 * 12, 1.4, 2.1, 0, 0, TAU); c.globalAlpha *= 1 - s2 * 0.6; c.fill(); c.globalAlpha = 1; }
  } else if (yav) {
    // dark hair, brushed back
    c.beginPath(); c.moveTo(-9.2, hy - 1.5); c.quadraticCurveTo(-10.4, hy - 11.5, 0, hy - 10.8); c.quadraticCurveTo(10.4, hy - 11.5, 9.1, hy - 2.8);
    c.quadraticCurveTo(5.4, hy - 6.6, -0.6, hy - 6.4); c.quadraticCurveTo(-6.4, hy - 6.2, -9.2, hy - 1.5); c.closePath();
    c.fillStyle = YHAIR; c.fill(); c.lineWidth = 1.5; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.18)'; c.lineWidth = 1; c.beginPath(); c.moveTo(-5.6, hy - 8.4); c.quadraticCurveTo(-2, hy - 10.2, 2.2, hy - 9.6); c.stroke();
    if (p.gliding) {
      // the star of his rank turns into a propeller
      c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-0.6, hy - 10.5); c.lineTo(-0.6, hy - 15); c.stroke();
      c.save(); c.translate(-0.6, hy - 17); c.rotate(t * 26); star(c, 0, 0, 11, 0, '#4aa3ff'); c.restore();
    }
  } else {
    c.save(); c.translate(-0.6, hy - 7.2); c.rotate(-0.04); drawCapShape(c, 1.12); c.restore();
    if (p.gliding) {
      // the cap turns into a propeller
      c.save(); c.translate(-0.6, hy - 19.5);
      c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, 4); c.lineTo(0, 0); c.stroke();
      c.rotate(t * 30);
      for (const r of [0, Math.PI]) { c.save(); c.rotate(r); c.beginPath(); c.ellipse(8.5, 0, 9, 2.2, 0, 0, TAU); paint(c, '#d83a3a', 1.3); c.restore(); }
      c.restore();
    }
  }
  c.restore();

  // the whirlwind: six kuchebi going round him
  if (p.spinT > 0) {
    const k = 6;
    for (let i = 0; i < k; i++) {
      const a = t * 11 + i * (TAU / k);
      drawKhinkali(c, cx + Math.cos(a) * 38, by - 15 + Math.sin(a) * 15, 12, { t });
    }
  }
}

// ── The creatures ──────────────────────────────────────────────────────────────

interface Look { body: string; belly: string; accent: string; eye: string }
const LOOKS: Look[] = [
  { body: '#7a3f9c', belly: '#9a62bd', accent: '#4f8f3a', eye: '#fff' },       // an eggplant
  { body: '#e8f1ff', belly: '#ffffff', accent: '#6f8fc9', eye: '#fff' },       // a snowball
  { body: '#c9904f', belly: '#e0b176', accent: '#8a5a2a', eye: '#fff' },       // a clay pot
  { body: '#d8a867', belly: '#ecca95', accent: '#a35a3a', eye: '#fff7c8' },    // a worm of dough
  { body: '#4d4a68', belly: '#6c6990', accent: '#b13a3a', eye: '#ffe27a' },    // a dark ladle
];
const look = (e: Enemy) => LOOKS[e.skin % LOOKS.length]!;
const HOP = ['#d9382f', '#9ec7ff', '#f29a3a', '#d9b86a', '#8a6ad0'];

function angryEyes(c: Ctx, y: number, gap: number, r: number, eye: string, look2: number): void {
  for (const s of [-1, 1]) {
    ell(c, s * gap, y, r, r * 1.15); paint(c, eye, 1.5);
    c.fillStyle = INK; c.beginPath(); c.arc(s * gap + look2 * 1.4, y + 0.6, r * 0.5, 0, TAU); c.fill();
  }
  c.strokeStyle = INK; c.lineWidth = 2; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-gap - r * 1.2, y - r * 1.9); c.lineTo(-gap + r * 0.9, y - r * 1.2); c.moveTo(gap + r * 1.2, y - r * 1.9); c.lineTo(gap - r * 0.9, y - r * 1.2); c.stroke();
}

export function drawEnemy(c: Ctx, e: Enemy, t: number, g: Game): void {
  const L = look(e);
  const cx = e.x + e.w / 2, by = e.y + e.h;
  const px = g.player.x + g.player.w / 2;
  const toward = px < cx ? -1 : 1;
  c.save();
  c.translate(cx, by);
  if (e.state === 'dying') {
    const k = Math.min(1, e.dying * 2.5);
    c.globalAlpha = Math.max(0, 1 - e.dying / 1.0);
    c.scale(1 + k * 0.4, Math.max(0.12, 1 - k * 0.9));
  }
  switch (e.kind) {
    case 'walker': {
      const step = Math.sin(t * 9 + e.id) ;
      c.scale(e.dir, 1);
      ell(c, -5, -1, 4.6, 2.6 + Math.max(0, step) * 1.5); paint(c, L.accent, 1.6);
      ell(c, 5, -1, 4.6, 2.6 + Math.max(0, -step) * 1.5); paint(c, L.accent, 1.6);
      ell(c, 0, -12, 12.5, 11.5 + step * 0.5); paint(c, L.body, 2);
      ell(c, 2, -9, 7, 6); c.fillStyle = L.belly; c.globalAlpha *= 0.55; c.fill(); c.globalAlpha = e.state === 'dying' ? c.globalAlpha : 1;
      // the leaf on top
      c.beginPath(); c.moveTo(-5, -22.5); c.quadraticCurveTo(0, -29, 5, -22.5); c.quadraticCurveTo(0, -24.5, -5, -22.5); paint(c, '#4f9f3a', 1.5);
      angryEyes(c, -13, 4.6, 2.4, L.eye, 1);
      c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.arc(2, -6.2, 3.4, Math.PI + 0.3, TAU - 0.3); c.stroke();
      break;
    }
    case 'hopper': {
      const air = !e.onGround;
      const sq = e.state === 'wait' ? 1 - Math.min(0.25, e.t * 0.2) : air ? 1.18 : 1;
      c.scale(toward * (2 - sq), sq);
      ell(c, 0, -11, 11.5, 11); paint(c, HOP[e.skin % HOP.length]!, 2);
      ell(c, -3, -14, 4.5, 2.7, -0.5); c.fillStyle = 'rgba(255,255,255,.45)'; c.fill();
      c.beginPath(); c.moveTo(-5, -21); c.lineTo(0, -26); c.lineTo(5, -21); c.lineTo(2, -22.5); c.lineTo(0, -21); c.lineTo(-2, -22.5); c.closePath(); paint(c, '#3f9b3a', 1.4);
      for (const s of [-1, 1]) { ell(c, s * 5.5, -16.5, 3.6, 4.4); paint(c, '#fff', 1.5); c.fillStyle = INK; c.beginPath(); c.arc(s * 5.5 + 1, -16, 1.6, 0, TAU); c.fill(); }
      c.strokeStyle = INK; c.lineWidth = 1.7; c.beginPath(); c.arc(0, -8.5, 4.5, 0.2, Math.PI - 0.2); c.stroke();
      break;
    }
    case 'flyer': {
      const flap = Math.sin(t * 18 + e.id);
      c.scale(e.dir, 1);
      for (const s of [-1, 1]) {
        c.save(); c.translate(s * 3, -13); c.rotate(s * (0.5 + flap * 0.7) - (s > 0 ? 0 : 0));
        ell(c, s * 8, 0, 10, 4.2); paint(c, L.belly, 1.6); c.restore();
      }
      ell(c, 0, -11, 10.5, 8.5); paint(c, L.body, 2);
      angryEyes(c, -12, 3.6, 2.2, L.eye, 1);
      c.beginPath(); c.moveTo(8, -10); c.lineTo(15, -8); c.lineTo(8, -6); c.closePath(); paint(c, '#f2a42b', 1.4);
      break;
    }
    case 'thief': {
      const flap = Math.sin(t * 20 + e.id);
      const dir = e.state === 'flee' ? (e.homeX < g.player.x ? -1 : 1) : toward;
      c.scale(dir, 1);
      // a trail while it dives
      if (e.state === 'dive') { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(-14 - i * 4, -8 - i * 3); c.lineTo(-26 - i * 5, -8 - i * 3); c.stroke(); } }
      // the sack, if there is something in it
      if (e.loot > 0) {
        c.save(); c.translate(-9, -3);
        ell(c, 0, 4, 8, 8); paint(c, '#a8793d', 1.6);
        c.fillStyle = '#7a5226'; c.beginPath(); c.moveTo(-3, -3); c.lineTo(3, -3); c.lineTo(0, -6); c.closePath(); c.fill();
        c.fillStyle = INK; c.font = 'bold 8px Arial'; c.textAlign = 'center'; c.fillText(String(e.loot), 0, 7);
        c.restore();
      }
      c.save(); c.translate(-4, -13); c.rotate(-0.9 - flap * 0.6); ell(c, -7, 0, 10, 4); paint(c, '#9aa0ad', 1.6); c.restore();
      ell(c, 0, -11, 12, 8.5); paint(c, '#b9bfcb', 2);
      ell(c, 3, -9, 6, 5); c.fillStyle = '#e8ecf4'; c.fill();
      ell(c, 8, -16, 6.5, 6.2); paint(c, '#b9bfcb', 2);
      // the bandit's mask
      c.fillStyle = '#17171c'; c.beginPath(); c.roundRect?.(2, -19.5, 13, 5, 2); if (!c.roundRect) c.rect(2, -19.5, 13, 5); c.fill();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(7, -17, 1.5, 0, TAU); c.arc(12, -17, 1.5, 0, TAU); c.fill();
      c.beginPath(); c.moveTo(14, -15.5); c.lineTo(20, -14); c.lineTo(14, -12.5); c.closePath(); paint(c, '#f2a42b', 1.4);
      c.save(); c.translate(-10, -8); c.rotate(0.3 + flap * 0.1); ell(c, 0, 0, 6, 3); paint(c, '#9aa0ad', 1.4); c.restore();
      break;
    }
    case 'shooter': {
      c.scale(toward, 1);
      const winding = e.shootT < 0.7;
      ell(c, -5, -1, 4.8, 2.6); paint(c, '#3b3b46', 1.6); ell(c, 5, -1, 4.8, 2.6); paint(c, '#3b3b46', 1.6);
      rrect(c, -10, -20, 20, 19, 8); paint(c, '#f4f1e8', 2);
      rrect(c, -7, -13, 14, 12, 4); paint(c, '#c94a3a', 1.4);
      ell(c, 0, -23, 8, 7.5); paint(c, '#f2c79c', 2);
      // the tall hat
      rrect(c, -7, -35, 14, 9, 3); paint(c, '#ffffff', 1.8);
      ell(c, -4, -36.5, 4.2, 3.4); paint(c, '#ffffff', 1.5); ell(c, 4, -36.5, 4.2, 3.4); paint(c, '#ffffff', 1.5); ell(c, 0, -38.5, 4.4, 3.5); paint(c, '#ffffff', 1.5);
      angryEyes(c, -24, 3.3, 1.9, '#fff', 1);
      // the tomato in the hand, held up before it is thrown
      const ty = winding ? -34 : -12;
      c.save(); c.translate(11, ty - 4 - (winding ? Math.sin(t * 20) * 1.5 : 0));
      ell(c, 0, 0, 5, 4.8); paint(c, '#e0392e', 1.6);
      c.beginPath(); c.moveTo(-2.5, -3.5); c.lineTo(0, -6); c.lineTo(2.5, -3.5); c.closePath(); paint(c, '#3f9b3a', 1.2);
      c.restore();
      break;
    }
  }
  c.restore();
}

// ── The bosses ─────────────────────────────────────────────────────────────────

function dizzyStars(c: Ctx, cx: number, y: number, t: number, r = 22): void {
  for (let i = 0; i < 3; i++) {
    const a = t * 4 + i * (TAU / 3);
    star(c, cx + Math.cos(a) * r, y + Math.sin(a) * r * 0.28, 5, a, '#ffe46a');
  }
}

/** A glow behind a boss that can be hurt just now. */
function weakGlow(c: Ctx, cx: number, cy: number, r: number, t: number): void {
  const gr = c.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
  const k = 0.45 + Math.sin(t * 10) * 0.15;
  gr.addColorStop(0, `rgba(255,236,120,${k})`); gr.addColorStop(1, 'rgba(255,236,120,0)');
  c.fillStyle = gr; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill();
}

export function drawBoss(c: Ctx, b: Boss, t: number, g: Game): void {
  const cx = b.x + b.w / 2;
  c.save();
  if (!b.alive) {
    c.globalAlpha = Math.max(0, 1 - Math.max(0, b.dying - 1.6) / 0.9);
    if (c.globalAlpha <= 0) { c.restore(); return; }
    c.translate(cx + Math.sin(b.dying * 60) * Math.min(5, b.dying * 4), 0);
    c.translate(-cx, 0);
  }
  const px = g.player.x + g.player.w / 2;
  const face = px < cx ? -1 : 1;
  switch (b.id) {
    case 'soup': drawSoup(c, b, t); break;
    case 'guardian': drawGuardian(c, b, t); break;
    case 'dough': drawKing(c, b, t, face); break;
    case 'chef': drawChef(c, b, t, face); break;
  }
  c.restore();
}

function drawSoup(c: Ctx, b: Boss, t: number): void {
  const cx = b.x + b.w / 2, surface = b.floorY;
  // bubbles warn where it will come up
  if (b.state === 'telegraph' || b.state === 'sunk') {
    const k = b.state === 'telegraph' ? Math.min(1, b.t / 0.9) : 0;
    for (let i = 0; i < 7; i++) {
      const a = t * 3 + i * 1.3, r = 3 + ((t * 2 + i * 0.37) % 1) * 5 * (0.4 + k);
      c.globalAlpha = k * (1 - ((t * 2 + i * 0.37) % 1) * 0.6);
      ell(c, cx + Math.sin(a) * 26, surface - 2 - ((t * 3 + i) % 1) * 12 * k, r, r); paint(c, 'rgba(255,214,120,.8)', 1.2);
    }
    c.globalAlpha = 1;
    if (b.state === 'sunk' || k === 0) return;
  }
  if (b.state === 'sunk') return;
  c.save();
  c.beginPath(); c.rect(cx - 140, surface - 300, 280, 300 + 6); c.clip();
  if (b.vulnerable) weakGlow(c, cx, b.y + 18, 70, t);
  const bounce = Math.sin(t * 6) * 1.5;
  const y0 = b.y;
  // the body of the thing
  ell(c, cx, y0 + 34 + bounce, 46, 40); paint(c, '#f09a2a', 2.4);
  ell(c, cx - 14, y0 + 18 + bounce, 16, 8, -0.4); c.fillStyle = 'rgba(255,230,160,.6)'; c.fill();
  // bubbles on its head
  for (let i = 0; i < 5; i++) {
    const bx = cx - 28 + i * 14, bphase = (t * 1.4 + i * 0.3) % 1;
    ell(c, bx, y0 + 4 - bphase * 6, 4 - bphase * 2.4, 4 - bphase * 2.4); paint(c, 'rgba(255,225,150,.9)', 1.3);
  }
  // a spoon for a crown
  c.save(); c.translate(cx + 20, y0 - 6); c.rotate(0.45);
  rrect(c, -2.2, -4, 4.4, 26, 2); paint(c, '#d9dde6', 1.6);
  ell(c, 0, -10, 8, 11); paint(c, '#eef1f6', 1.8); c.restore();
  // eyes: one big, one bigger
  ell(c, cx - 14, y0 + 22 + bounce, 11, 12); paint(c, '#fff', 2);
  ell(c, cx + 15, y0 + 20 + bounce, 8, 8.5); paint(c, '#fff', 2);
  c.fillStyle = INK; c.beginPath(); c.arc(cx - 12, y0 + 24 + bounce, 5, 0, TAU); c.arc(cx + 16, y0 + 21 + bounce, 3.6, 0, TAU); c.fill();
  c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.moveTo(cx - 28, y0 + 6 + bounce); c.lineTo(cx - 6, y0 + 13 + bounce); c.moveTo(cx + 26, y0 + 8 + bounce); c.lineTo(cx + 8, y0 + 13 + bounce); c.stroke();
  // a mouth full of noodles
  ell(c, cx, y0 + 44 + bounce, 17, 8 + (b.state === 'risen' ? Math.abs(Math.sin(t * 5)) * 3 : 0)); paint(c, '#7b2b19', 2);
  c.strokeStyle = '#f7e4a6'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(cx - 8, y0 + 42); c.bezierCurveTo(cx - 3, y0 + 52, cx + 3, y0 + 36, cx + 10, y0 + 48); c.stroke();
  if (b.hurtT > 0) { ell(c, cx, y0 + 34, 46, 40); c.fillStyle = 'rgba(255,255,255,.55)'; c.fill(); }
  c.restore();
  // the ring where it breaks the surface
  c.strokeStyle = 'rgba(255,225,150,.9)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, surface + 1, 52, 7, 0, 0, TAU); c.stroke();
  if (b.vulnerable) dizzyStars(c, cx, b.y - 12, t, 30);
}

function drawGuardian(c: Ctx, b: Boss, t: number): void {
  const cx = b.x + b.w / 2, by = b.y + b.h;
  const stun = b.state === 'stun' || b.state === 'quake';
  const angry = b.state === 'telegraph' || b.state === 'charge';
  c.save();
  c.translate(cx, by);
  c.scale(b.dir, 1);
  const shake = b.state === 'telegraph' ? Math.sin(t * 70) * 1.8 : 0;
  c.translate(shake, 0);
  if (b.vulnerable) weakGlow(c, 0, -28, 62, t);
  // dust behind a charge
  if (b.state === 'charge') for (let i = 0; i < 4; i++) { ell(c, -26 - i * 14, -4 - i * 2, 9 - i, 7 - i); c.fillStyle = `rgba(200,190,170,${0.5 - i * 0.1})`; c.fill(); }
  // feet
  for (const s of [-1, 1]) { rrect(c, s * 16 - 9, -9, 18, 9, 3); paint(c, '#6d6f78', 2); }
  // the stone khinkali
  c.beginPath();
  c.moveTo(-12, -48);
  c.bezierCurveTo(-48, -40, -42, -4, 0, -3);
  c.bezierCurveTo(42, -4, 48, -40, 12, -48);
  c.closePath();
  const gr = c.createLinearGradient(-36, 0, 36, 0); gr.addColorStop(0, '#9aa0ad'); gr.addColorStop(1, '#6a707e');
  paint(c, gr, 2.6);
  c.strokeStyle = 'rgba(40,40,50,.45)'; c.lineWidth = 1.4;
  for (let i = -3; i <= 3; i++) { c.beginPath(); c.moveTo(i * 3.5, -46); c.quadraticCurveTo(i * 12, -24, i * 11.5, -8); c.stroke(); }
  c.beginPath(); c.moveTo(-18, -30); c.lineTo(-10, -22); c.lineTo(-16, -14); c.moveTo(22, -34); c.lineTo(15, -26); c.stroke();
  // a helmet with a knob on it, and a spike
  rrect(c, -14, -62, 28, 18, 7); paint(c, '#7d8392', 2.2);
  ell(c, 0, -66, 8, 7); paint(c, '#a6acba', 2);
  c.beginPath(); c.moveTo(-3, -72); c.lineTo(0, -82); c.lineTo(3, -72); c.closePath(); paint(c, '#cfd4de', 1.6);
  // the eyes
  const eye = stun ? '#9aa0ad' : angry ? '#ff3b2f' : '#ffb347';
  if (stun) {
    c.strokeStyle = INK; c.lineWidth = 2.2;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 6 - 3, -57); c.lineTo(s * 6 + 3, -51); c.moveTo(s * 6 + 3, -57); c.lineTo(s * 6 - 3, -51); c.stroke(); }
  } else {
    for (const s of [-1, 1]) { ell(c, s * 6.5, -54, 3.8, 3.8); c.fillStyle = eye; c.shadowColor = eye; c.shadowBlur = angry ? 10 : 4; c.fill(); c.shadowBlur = 0; }
  }
  // a shield with a fork on it
  c.save(); c.translate(-26, -26); rrect(c, -9, -12, 18, 26, 6); paint(c, '#59606e', 2);
  c.strokeStyle = '#d9dde6'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-3, -6); c.lineTo(-3, 6); c.moveTo(3, -6); c.lineTo(3, 6); c.moveTo(0, -6); c.lineTo(0, 8); c.stroke(); c.restore();
  if (angry && b.state === 'telegraph') { c.fillStyle = '#ff3b2f'; c.font = 'bold 22px Arial'; c.textAlign = 'center'; c.strokeStyle = INK; c.lineWidth = 3; c.strokeText('!', 0, -92); c.fillText('!', 0, -92); }
  if (b.hurtT > 0) { ell(c, 0, -26, 44, 28); c.fillStyle = 'rgba(255,255,255,.5)'; c.fill(); }
  c.restore();
  if (stun) dizzyStars(c, cx, b.y - 24, t, 26);
}

function drawKing(c: Ctx, b: Boss, t: number, face: number): void {
  const cx = b.x + b.w / 2, by = b.y + b.h;
  const crouch = b.state === 'hop' ? Math.min(1, b.t / 0.5) : 0;
  const air = b.state === 'air';
  const sq = air ? 1.12 : 1 - crouch * 0.22;
  const dazed = b.state === 'dazed' || b.state === 'tired';
  c.save();
  c.translate(cx, by);
  c.scale((2 - sq) * (air ? 0.9 : 1), sq);
  if (b.vulnerable) weakGlow(c, 0, -34, 62, t);
  // a belly of dough
  ell(c, 0, -30, 42, 32); paint(c, '#f2d7a0', 2.6);
  ell(c, -12, -42, 14, 8, -0.4); c.fillStyle = 'rgba(255,255,255,.4)'; c.fill();
  c.strokeStyle = 'rgba(150,100,50,.5)'; c.lineWidth = 1.4;
  for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 5, -16); c.quadraticCurveTo(i * 15, -10, i * 15, 0); c.stroke(); }
  // small feet and smaller hands
  for (const s of [-1, 1]) { ell(c, s * 20, -2, 11, 5); paint(c, '#a9703a', 2); ell(c, s * 40, -30 + (air ? -10 : 0), 7, 7); paint(c, '#f2d7a0', 2); }
  // the crown
  c.beginPath(); c.moveTo(-18, -57); c.lineTo(-20, -74); c.lineTo(-10, -66); c.lineTo(0, -78); c.lineTo(10, -66); c.lineTo(20, -74); c.lineTo(18, -57); c.closePath(); paint(c, '#ffd23a', 2.2);
  for (const [x, col] of [[-10, '#d83a3a'], [0, '#3a8fd8'], [10, '#3ab05a']] as const) { c.beginPath(); c.arc(x, -62, 2.6, 0, TAU); c.fillStyle = col; c.fill(); c.strokeStyle = INK; c.lineWidth = 1; c.stroke(); }
  // a face under it
  if (dazed) {
    c.strokeStyle = INK; c.lineWidth = 2.4;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 13 - 4, -47); c.lineTo(s * 13 + 4, -39); c.moveTo(s * 13 + 4, -47); c.lineTo(s * 13 - 4, -39); c.stroke(); }
  } else {
    for (const s of [-1, 1]) { ell(c, s * 13, -43, 6.5, 7); paint(c, '#fff', 2); c.fillStyle = INK; c.beginPath(); c.arc(s * 13 + face * 2.4, -42, 3, 0, TAU); c.fill(); }
    c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.moveTo(-22, -55); c.lineTo(-7, -49); c.moveTo(22, -55); c.lineTo(7, -49); c.stroke();
  }
  // the moustache, which is the real king
  c.beginPath();
  c.moveTo(0, -34); c.bezierCurveTo(-8, -40, -26, -34, -30, -26); c.bezierCurveTo(-20, -28, -10, -26, 0, -29);
  c.bezierCurveTo(10, -26, 20, -28, 30, -26); c.bezierCurveTo(26, -34, 8, -40, 0, -34); c.closePath(); paint(c, '#5a3a22', 2);
  ell(c, 0, -22, 9, dazed ? 6 : 4); paint(c, '#8c2b2b', 1.8);
  if (b.hurtT > 0) { ell(c, 0, -30, 42, 32); c.fillStyle = 'rgba(255,255,255,.5)'; c.fill(); }
  c.restore();
  if (dazed) dizzyStars(c, cx, b.y - 22, t, 28);
}

function drawChef(c: Ctx, b: Boss, t: number, face: number): void {
  const cx = b.x + b.w / 2, by = b.y + b.h;
  const tired = b.state === 'tired';
  const diving = b.state === 'dive' || b.state === 'fall';
  const last = b.phase >= 3;
  // a target on the floor where he is going to land
  if (b.state === 'dive') {
    const k = Math.min(1, b.t / 0.95);
    c.save(); c.globalAlpha = 0.35 + k * 0.4; ell(c, b.tx, b.floorY - 2, 16 + k * 30, 5 + k * 5); c.fillStyle = '#d83a3a'; c.fill(); c.restore();
  }
  c.save();
  c.translate(cx, by);
  if (last) {
    const gr = c.createRadialGradient(0, -36, 10, 0, -36, 80);
    gr.addColorStop(0, `rgba(255,214,90,${0.5 + Math.sin(t * 8) * 0.12})`); gr.addColorStop(1, 'rgba(255,214,90,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(0, -36, 80, 0, TAU); c.fill();
  }
  if (b.vulnerable) weakGlow(c, 0, -40, 58, t);
  if (diving) { c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 2.5; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * 12, -90); c.lineTo(i * 12, -150 - Math.abs(i) * 8); c.stroke(); } }
  // a cauldron he floats in (cracked, when he has landed)
  c.beginPath(); c.moveTo(-26, -12); c.quadraticCurveTo(-30, 2, 0, 2); c.quadraticCurveTo(30, 2, 26, -12); c.closePath(); paint(c, '#3c3a46', 2.4);
  ell(c, 0, -12, 27, 5); paint(c, '#55526a', 2);
  if (tired) { c.strokeStyle = INK; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-8, -9); c.lineTo(-3, -2); c.lineTo(-9, 1); c.stroke(); }
  else { // little flames under him
    for (let i = -1; i <= 1; i++) { const f = Math.sin(t * 16 + i * 2) * 3; c.beginPath(); c.moveTo(i * 12 - 4, 2); c.quadraticCurveTo(i * 12, 12 + f, i * 12 + 4, 2); c.closePath(); paint(c, '#ff8a2a', 1.2); }
  }
  // white coat
  rrect(c, -17, -52, 34, 42, 12); paint(c, '#fbfbf6', 2.4);
  c.beginPath(); c.moveTo(-7, -52); c.lineTo(0, -40); c.lineTo(7, -52); c.closePath(); paint(c, '#d83a3a', 1.6);
  for (let i = 0; i < 3; i++) { c.beginPath(); c.arc(0, -36 + i * 8, 1.6, 0, TAU); c.fillStyle = '#c4c4b8'; c.fill(); }
  // the rolling pin
  c.save(); c.translate(face * 22, -36); c.rotate(face * (0.9 + Math.sin(t * 5) * (b.state === 'pins' ? 0.5 : 0.1)));
  rrect(c, -22, -3.4, 44, 6.8, 3); paint(c, '#c58a4f', 1.8); rrect(c, -27, -2, 8, 4, 2); paint(c, '#a56a35', 1.4); rrect(c, 19, -2, 8, 4, 2); paint(c, '#a56a35', 1.4); c.restore();
  ell(c, face * 17, -31, 5.2, 5.2); paint(c, SKIN, 1.8);
  // face
  ell(c, 0, -63, 14, 13.5); paint(c, SKIN, 2.2);
  if (tired) {
    c.strokeStyle = INK; c.lineWidth = 2.2;
    for (const s of [-1, 1]) { c.beginPath(); c.moveTo(s * 6 - 3, -69); c.lineTo(s * 6 + 3, -63); c.moveTo(s * 6 + 3, -69); c.lineTo(s * 6 - 3, -63); c.stroke(); }
  } else {
    for (const s of [-1, 1]) { ell(c, s * 6, -66, 3.6, 4.2); paint(c, '#fff', 1.6); c.fillStyle = INK; c.beginPath(); c.arc(s * 6 + face * 1.3, -65.4, 1.8, 0, TAU); c.fill(); }
    c.strokeStyle = INK; c.lineWidth = 2.6; c.beginPath(); c.moveTo(-12, -74); c.lineTo(-2, -69); c.moveTo(12, -74); c.lineTo(2, -69); c.stroke();
  }
  // the moustache, curled up at both ends
  c.beginPath(); c.moveTo(0, -60); c.bezierCurveTo(-6, -64, -20, -61, -20, -53); c.bezierCurveTo(-14, -58, -7, -57, 0, -58); c.bezierCurveTo(7, -57, 14, -58, 20, -53); c.bezierCurveTo(20, -61, 6, -64, 0, -60); c.closePath(); paint(c, '#2b2b33', 1.8);
  ell(c, 0, -54, 4, tired ? 3.4 : 1.8); paint(c, '#8c2b2b', 1.4);
  // the great hat — and on top of it, a khinkali
  rrect(c, -13, -82, 26, 14, 4); paint(c, '#ffffff', 2);
  for (const [x, r] of [[-11, 9], [0, 11], [11, 9]] as const) { ell(c, x, -88, r, r * 0.85); paint(c, '#ffffff', 2); }
  drawKhinkali(c, 0, -102, 16, { gold: last, t });
  if (b.hurtT > 0) { rrect(c, -17, -52, 34, 42, 12); c.fillStyle = 'rgba(255,255,255,.5)'; c.fill(); ell(c, 0, -63, 14, 13.5); c.fill(); }
  c.restore();
  if (tired) dizzyStars(c, cx, b.y - 8, t, 26);
}
