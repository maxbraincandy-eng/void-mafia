/**
 * ყინულის ბიძგი — the riders and the things on the ice, drawn with paths and nothing else.
 *
 * Nothing is downloaded: every picture is a handful of curves with an ink outline round them, so it is sharp at every
 * size. The four riders are made once each into a small sprite (a canvas) and drawn from it, flipped for the way they face:
 *
 *  - სენსეი in the black Diesel cap, sitting on the roof of a Mercedes with the plate Se-001-ns;
 *  - ყაველა with his medals, sitting on the big blue star of a Consigliere;
 *  - მაზანა the cook, in a tall white hat, sitting in a frying pan;
 *  - თოკო with his pimple and long nose, sitting on a herring.
 *
 * A sprite is drawn facing right, standing on a point (`foot`) which is where it touches the ice; its size is in
 * sprite pixels, and the stage scales it. The ink and the colours are those of the games they come from.
 */

import { drawCapShape, drawMedal } from '../sensei/senseiDraw';
import type { CharId, CrateKind } from './iceCore';

export const INK = '#2a1a14';
const TAU = Math.PI * 2;
type Ctx = CanvasRenderingContext2D;

// ── Little helpers ──────────────────────────────────────────────────────────────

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
  c.strokeStyle = INK; c.lineWidth = w + 3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
}
function limb2(c: Ctx, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, w: number, color: string): void {
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = INK; c.lineWidth = w + 3; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke();
  c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}
function starPath(c: Ctx, x: number, y: number, R: number, r: number, rot = -Math.PI / 2): void {
  c.beginPath();
  for (let i = 0; i < 10; i++) { const a = rot + (i * Math.PI) / 5, rr = i % 2 ? r : R; c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  c.closePath();
}

// ── The sprites ─────────────────────────────────────────────────────────────────

/** What a rider sprite is: the picture, and where on it the ice is and how big the thing is. */
export interface Sprite { canvas: HTMLCanvasElement; w: number; h: number; footX: number; footY: number; /** From the foot to the top of the head, in sprite pixels. */ top: number }

const SW = 220, SH = 210, FX = 110, FY = 188;

/** The faces: the same in every pose, seen from the side and a little from above. */
function face(c: Ctx, o: { skin: string; blush?: boolean; angry?: boolean; mouth?: 'smile' | 'grin' | 'open'; r?: number }): void {
  const r = o.r ?? 21;
  ell(c, 0, 0, r, r * 0.98); paint(c, o.skin, 3);
  ell(c, -r * 0.95, r * 0.1, r * 0.25, r * 0.31); paint(c, o.skin, 2);                       // the ear, behind
  if (o.blush !== false) { c.fillStyle = 'rgba(255,120,120,.42)'; c.beginPath(); c.ellipse(r * 0.45, r * 0.42, r * 0.25, r * 0.19, 0, 0, TAU); c.fill(); }
  for (const ex of [r * 0.22, r * 0.72]) {
    ell(c, ex, -r * 0.1, r * 0.2, r * 0.27); paint(c, '#fff', 1.8);
    c.fillStyle = INK; c.beginPath(); c.arc(ex + r * 0.07, -r * 0.06, r * 0.1, 0, TAU); c.fill();
  }
  c.strokeStyle = INK; c.lineWidth = 2.6; c.lineCap = 'round';
  c.beginPath();
  if (o.angry) { c.moveTo(r * 0.0, -r * 0.62); c.lineTo(r * 0.42, -r * 0.4); c.moveTo(r * 0.5, -r * 0.4); c.lineTo(r * 0.98, -r * 0.62); }
  else { c.moveTo(r * 0.0, -r * 0.5); c.lineTo(r * 0.42, -r * 0.55); c.moveTo(r * 0.5, -r * 0.55); c.lineTo(r * 0.96, -r * 0.5); }
  c.stroke();
  if (o.mouth === 'open') { ell(c, r * 0.5, r * 0.5, r * 0.22, r * 0.2); paint(c, '#8c2b2b', 1.8); }
  else if (o.mouth === 'grin') { c.beginPath(); c.moveTo(r * 0.12, r * 0.38); c.quadraticCurveTo(r * 0.5, r * 0.82, r * 0.92, r * 0.36); c.quadraticCurveTo(r * 0.5, r * 0.5, r * 0.12, r * 0.38); paint(c, '#8c2b2b', 1.8); c.fillStyle = '#fff'; c.fillRect(r * 0.3, r * 0.44, r * 0.45, r * 0.06); }
  else { c.beginPath(); c.arc(r * 0.5, r * 0.18, r * 0.36, 0.2, Math.PI - 0.3); c.stroke(); }
}

/** A hand: a round glove. */
function hand(c: Ctx, x: number, y: number, r: number, skin: string): void { c.beginPath(); c.arc(x, y, r, 0, TAU); paint(c, skin, 2.2); }

// ── სენსეი on his Mercedes ──

function senseiOnMercedes(c: Ctx): void {
  // the car: silver, low, with a cabin; he sits on its roof
  const silver = c.createLinearGradient(0, -62, 0, -4);
  silver.addColorStop(0, '#f1f5f9'); silver.addColorStop(0.5, '#cfd8e2'); silver.addColorStop(1, '#8e9aa9');
  // shadow
  c.fillStyle = 'rgba(10,30,60,.28)'; ell(c, 4, 4, 74, 9); c.fill();
  // lower body
  c.beginPath();
  c.moveTo(-70, -12); c.lineTo(-70, -34); c.quadraticCurveTo(-68, -40, -58, -41); c.lineTo(-30, -43);
  c.lineTo(-20, -62); c.quadraticCurveTo(-18, -66, -12, -66); c.lineTo(22, -66); c.quadraticCurveTo(28, -66, 32, -60); c.lineTo(46, -44);
  c.lineTo(62, -40); c.quadraticCurveTo(72, -38, 72, -28); c.lineTo(72, -12); c.quadraticCurveTo(72, -6, 64, -6); c.lineTo(-62, -6); c.quadraticCurveTo(-70, -6, -70, -12);
  c.closePath(); paint(c, silver, 3);
  // windows
  c.beginPath(); c.moveTo(-26, -46); c.lineTo(-17, -61); c.lineTo(20, -61); c.lineTo(40, -46); c.closePath(); paint(c, '#bfe6ff', 2.2);
  c.strokeStyle = INK; c.lineWidth = 2; c.beginPath(); c.moveTo(6, -61); c.lineTo(6, -46); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 3; c.beginPath(); c.moveTo(-18, -49); c.lineTo(-12, -57); c.stroke();
  // a line along the side, and the door handle
  c.strokeStyle = 'rgba(70,84,100,.7)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-64, -28); c.lineTo(66, -28); c.stroke();
  rrect(c, -4, -36, 11, 4, 2); paint(c, '#9aa6b4', 1.4);
  // lights: the front (right) is yellow, the back red
  ell(c, 66, -34, 4.4, 6.4); paint(c, '#fff3a8', 1.8);
  rrect(c, -73, -36, 6, 11, 2); paint(c, '#d63a3a', 1.6);
  // the grille and the star on the nose
  rrect(c, 62, -26, 10, 14, 3); paint(c, '#59626f', 1.8);
  c.strokeStyle = '#d7dee7'; c.lineWidth = 1.2; for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(63.5, -23 + i * 4); c.lineTo(70.5, -23 + i * 4); c.stroke(); }
  c.save(); c.translate(50, -48);
  c.beginPath(); c.arc(0, 0, 8.2, 0, TAU); paint(c, '#eef2f6', 2);
  c.strokeStyle = '#4f5966'; c.lineWidth = 1.7;
  for (let i = 0; i < 3; i++) { const a = -Math.PI / 2 + i * (TAU / 3); c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 7.4, Math.sin(a) * 7.4); c.stroke(); }
  c.restore();
  // the plate, on the bumper
  rrect(c, 36, -16, 32, 11, 2.4); paint(c, '#ffffff', 1.8);
  c.fillStyle = '#2a63c9'; c.fillRect(37.4, -14.7, 4.2, 8.4);
  c.fillStyle = INK; c.font = 'bold 6.6px "Arial Black", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText('Se-001-ns', 55.4, -10.3);
  // wheels
  for (const wx of [-42, 40]) {
    c.beginPath(); c.arc(wx, -8, 14.5, 0, TAU); paint(c, '#1d1d22', 2.8);
    c.beginPath(); c.arc(wx, -8, 8, 0, TAU); paint(c, '#dfe5ec', 1.8);
    c.strokeStyle = '#8e9aa9'; c.lineWidth = 1.5; for (let i = 0; i < 5; i++) { const a = i * (TAU / 5); c.beginPath(); c.moveTo(wx, -8); c.lineTo(wx + Math.cos(a) * 7, -8 + Math.sin(a) * 7); c.stroke(); }
  }

  // Sensei: sitting on the roof, legs forward over the windshield
  const cx = -4, ry = -66;
  const pants = '#4a5368', shirt = '#2f7aa8', skin = '#f2c79c';
  limb2(c, cx + 6, ry - 2, cx + 38, ry - 6, cx + 46, ry + 22, 13, pants);                  // the leg, to the front and down the screen
  limb2(c, cx - 2, ry - 2, cx + 30, ry + 2, cx + 38, ry + 28, 13, '#414a5e');
  ell(c, cx + 50, ry + 25, 9, 5); paint(c, '#5a3a24', 2);                                    // shoes
  ell(c, cx + 42, ry + 31, 9, 5); paint(c, '#5a3a24', 2);
  rrect(c, cx - 17, ry - 44, 34, 46, 12); paint(c, shirt, 3);                                // the body
  c.beginPath(); c.moveTo(cx - 9, ry - 44); c.lineTo(cx + 9, ry - 44); c.lineTo(cx, ry - 26); c.closePath(); paint(c, '#fdfdf6', 1.8);
  limb2(c, cx - 8, ry - 36, cx - 20, ry - 20, cx - 6, ry - 8, 9, shirt); hand(c, cx - 5, ry - 7, 5.5, skin);   // the arm that holds on
  limb2(c, cx + 10, ry - 36, cx + 28, ry - 46, cx + 36, ry - 62, 9, shirt);                  // the arm with a khinkali
  hand(c, cx + 37, ry - 63, 5.5, skin);
  khinkali(c, cx + 40, ry - 78, 15);
  c.save(); c.translate(cx + 4, ry - 66);
  face(c, { skin, mouth: 'grin' });
  // the stubble
  c.fillStyle = 'rgba(60,40,30,.3)'; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(8 + i * 3.6, 16 + (i % 2) * 1.4, 0.9, 0, TAU); c.fill(); }
  c.save(); c.translate(-1, -17); c.rotate(-0.05); drawCapShape(c, 2.45); c.restore();
  c.restore();
}

function khinkali(c: Ctx, x: number, y: number, s: number): void {
  c.save(); c.translate(x, y);
  c.beginPath(); c.moveTo(-s * 0.7, s * 0.45); c.quadraticCurveTo(-s * 0.85, -s * 0.2, -s * 0.2, -s * 0.5); c.lineTo(s * 0.2, -s * 0.5); c.quadraticCurveTo(s * 0.85, -s * 0.2, s * 0.7, s * 0.45); c.quadraticCurveTo(0, s * 0.8, -s * 0.7, s * 0.45); c.closePath();
  paint(c, '#f7e9cf', 2);
  c.strokeStyle = 'rgba(150,110,60,.7)'; c.lineWidth = 1.2; for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(i * s * 0.1, -s * 0.5); c.lineTo(i * s * 0.28, s * 0.0); c.stroke(); }
  ell(c, 0, -s * 0.55, s * 0.14, s * 0.12); paint(c, '#e8d3ad', 1.4);
  c.restore();
}

// ── ყაველა on the blue star ──

function yavelaOnStar(c: Ctx): void {
  c.fillStyle = 'rgba(10,30,60,.28)'; ell(c, 2, 4, 72, 9); c.fill();
  // the star: a slab, seen from above and the front
  const flat = 0.46;
  c.save(); c.translate(0, -24); c.scale(1, flat);
  // the thickness
  c.save(); c.translate(0, 24);
  starPath(c, 0, 0, 74, 33); paint(c, '#1c4fa8', 4);
  c.restore();
  const g = c.createLinearGradient(-60, -60, 60, 60);
  g.addColorStop(0, '#9bd0ff'); g.addColorStop(0.5, '#4aa3ff'); g.addColorStop(1, '#2a6fd6');
  starPath(c, 0, 0, 74, 33); paint(c, g, 4);
  // the facets
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + i * (TAU / 5), a2 = a + TAU / 10;
    c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 74, Math.sin(a) * 74); c.lineTo(Math.cos(a2) * 33, Math.sin(a2) * 33); c.closePath();
    c.fillStyle = i % 2 ? 'rgba(255,255,255,.2)' : 'rgba(10,50,140,.22)'; c.fill();
    c.strokeStyle = 'rgba(20,60,150,.55)'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(a) * 74, Math.sin(a) * 74); c.stroke();
  }
  c.restore();
  // a shine
  c.strokeStyle = 'rgba(255,255,255,.65)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-34, -29); c.quadraticCurveTo(-18, -38, 0, -37); c.stroke();

  // Yavela: sitting at the middle, the legs out to the front
  const cx = -2, ry = -30;
  const suit = '#15171f', skin = '#e3a982';
  limb2(c, cx + 4, ry, cx + 36, ry + 4, cx + 44, ry + 26, 14, '#0f1118');
  limb2(c, cx - 4, ry - 1, cx + 28, ry + 8, cx + 34, ry + 31, 14, '#0f1118');
  ell(c, cx + 49, ry + 29, 9.5, 5); paint(c, '#050507', 2);
  ell(c, cx + 39, ry + 35, 9.5, 5); paint(c, '#050507', 2);
  rrect(c, cx - 18, ry - 46, 36, 48, 13); paint(c, suit, 3);                                  // the suit
  c.beginPath(); c.moveTo(cx - 9, ry - 46); c.lineTo(cx + 9, ry - 46); c.lineTo(cx, ry - 26); c.closePath(); paint(c, '#f4f4f7', 1.8);
  c.beginPath(); c.moveTo(cx - 2.4, ry - 45); c.lineTo(cx + 2.4, ry - 45); c.lineTo(cx + 3.6, ry - 32); c.lineTo(cx, ry - 27); c.lineTo(cx - 3.6, ry - 32); c.closePath(); paint(c, '#a3222f', 1.6);
  c.fillStyle = '#2a2e3d'; c.beginPath(); c.moveTo(cx - 11, ry - 46); c.lineTo(cx - 1, ry - 28); c.lineTo(cx - 16, ry - 33); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(cx + 11, ry - 46); c.lineTo(cx + 1, ry - 28); c.lineTo(cx + 16, ry - 33); c.closePath(); c.fill();
  // the star pin of his rank, and three medals on his chest
  starPath(c, cx - 8, ry - 36, 7.2, 3.2); paint(c, '#4aa3ff', 1.6);
  drawMedal(c, cx + 6, ry - 28, 17, 'bronze'); drawMedal(c, cx + 12, ry - 26, 17, 'silver'); drawMedal(c, cx + 2, ry - 24, 17, 'gold');
  limb2(c, cx - 10, ry - 38, cx - 24, ry - 20, cx - 10, ry - 8, 10, suit); hand(c, cx - 8, ry - 7, 5.8, skin);
  limb2(c, cx + 12, ry - 38, cx + 32, ry - 44, cx + 40, ry - 58, 10, suit); hand(c, cx + 41, ry - 59, 5.8, skin);
  // the cup he is after, in the raised hand
  c.save(); c.translate(cx + 42, ry - 76);
  c.beginPath(); c.moveTo(-8, -9); c.lineTo(8, -9); c.quadraticCurveTo(8, 4, 0, 6); c.quadraticCurveTo(-8, 4, -8, -9); c.closePath(); paint(c, '#ffd24a', 2);
  c.beginPath(); c.moveTo(-1.5, 6); c.lineTo(1.5, 6); c.lineTo(2, 11); c.lineTo(-2, 11); c.closePath(); paint(c, '#e0a100', 1.4);
  rrect(c, -6, 10, 12, 4, 1.5); paint(c, '#b97a00', 1.4);
  c.restore();
  // the head: dark hair brushed back, a short beard
  c.save(); c.translate(cx + 4, ry - 68);
  c.beginPath(); c.moveTo(-17, 8); c.quadraticCurveTo(-18, 26, 0, 27); c.quadraticCurveTo(18, 26, 19, 8); c.quadraticCurveTo(14, 15, 9, 14); c.quadraticCurveTo(0, 11, -10, 14); c.quadraticCurveTo(-14, 15, -17, 8); c.closePath();
  face(c, { skin, mouth: 'smile' });
  c.beginPath(); c.moveTo(-18, 8); c.quadraticCurveTo(-18, 27, 0, 27); c.quadraticCurveTo(18, 27, 19, 9); c.quadraticCurveTo(15, 16, 9, 15); c.quadraticCurveTo(0, 12, -11, 15); c.quadraticCurveTo(-15, 16, -18, 8); c.closePath();
  c.fillStyle = '#3a2a22'; c.fill(); c.lineWidth = 2.4; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
  c.strokeStyle = '#f1d2bd'; c.lineWidth = 2.4; c.lineCap = 'round'; c.beginPath(); c.arc(11, 9, 6.5, 0.25, Math.PI - 0.3); c.stroke();
  c.beginPath(); c.moveTo(-20, 0); c.quadraticCurveTo(-22, -25, 0, -24); c.quadraticCurveTo(22, -25, 20, -3); c.quadraticCurveTo(12, -14, 0, -14); c.quadraticCurveTo(-13, -14, -20, 0); c.closePath();
  c.fillStyle = '#2b1d15'; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.stroke();
  c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-12, -19); c.quadraticCurveTo(-4, -22, 5, -20); c.stroke();
  c.restore();
}

// ── მაზანა in her pan ──

function mazanaInPan(c: Ctx): void {
  c.fillStyle = 'rgba(10,30,60,.28)'; ell(c, 8, 4, 78, 10); c.fill();
  // the handle, behind, to the left, with a hole to hang it by
  c.save(); c.translate(-44, -26); c.rotate(-0.12);
  rrect(c, -62, -6, 66, 13, 6); paint(c, '#2b2d34', 2.6);
  rrect(c, -62, -6, 26, 13, 6); paint(c, '#8a5a2a', 2.6);
  ell(c, -49, 0.5, 3.4, 2.6); paint(c, '#121316', 1.2);
  c.restore();
  // the pan: a deep dark dish
  c.beginPath(); c.ellipse(4, -22, 64, 27, 0, 0, TAU); paint(c, '#2b2d34', 3.4);
  c.beginPath(); c.ellipse(4, -26, 64, 25, 0, Math.PI * 0.02, Math.PI * 0.98); c.lineTo(-60, -22); c.closePath();
  c.fillStyle = '#3b3e48'; c.fill();
  c.beginPath(); c.ellipse(4, -30, 59, 21, 0, 0, TAU); paint(c, '#16171b', 2.6);
  c.beginPath(); c.ellipse(4, -29, 51, 16.5, 0, 0, TAU); c.fillStyle = '#26282f'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.34)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.arc(4, -26, 62, Math.PI * 0.64, Math.PI * 0.9); c.stroke();
  // an egg in it, for luck
  ell(c, 36, -26, 15, 7); paint(c, '#fdfdf6', 1.8); ell(c, 36, -27, 5, 3.4); paint(c, '#ffc938', 1.2);

  // Mazana: sitting in the pan, in her white coat and red apron
  const cx = 2, ry = -26;
  const coat = '#f4f1e8', apron = '#c94a3a', skin = '#e9b896';
  limb2(c, cx + 6, ry - 2, cx + 32, ry - 4, cx + 36, ry + 14, 13, '#dfd9c9');
  ell(c, cx + 41, ry + 17, 9, 5); paint(c, '#5a3a24', 2);
  rrect(c, cx - 19, ry - 50, 38, 52, 14); paint(c, coat, 3);
  rrect(c, cx - 12, ry - 38, 24, 40, 8); paint(c, apron, 2.2);
  c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(cx - 6, ry - 30); c.lineTo(cx + 6, ry - 30); c.stroke();
  for (const bx of [-8, 8]) { c.beginPath(); c.arc(cx + bx, ry - 48, 2.2, 0, TAU); paint(c, '#fff', 1.2); }
  limb2(c, cx - 12, ry - 42, cx - 28, ry - 24, cx - 18, ry - 10, 10, coat); hand(c, cx - 17, ry - 9, 5.8, skin);
  limb2(c, cx + 12, ry - 42, cx + 34, ry - 50, cx + 40, ry - 66, 10, coat); hand(c, cx + 41, ry - 67, 5.8, skin);
  // a tomato in the raised hand, ready to throw
  c.save(); c.translate(cx + 42, ry - 80);
  c.beginPath(); c.arc(0, 0, 11.5, 0, TAU); paint(c, '#e0392e', 2.2);
  c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(-4, -4, 3.2, 2, -0.6, 0, TAU); c.fill();
  c.beginPath(); c.moveTo(0, -10); c.lineTo(-6, -14); c.lineTo(-2, -9); c.lineTo(0, -15); c.lineTo(2, -9); c.lineTo(6, -14); c.closePath(); paint(c, '#4f9a3a', 1.6);
  c.restore();
  c.save(); c.translate(cx + 2, ry - 72);
  face(c, { skin, angry: true, mouth: 'open' });
  // the tall white hat: three puffs on a band
  c.beginPath(); c.moveTo(-17, -12); c.quadraticCurveTo(-30, -24, -22, -38); c.quadraticCurveTo(-18, -54, -3, -48); c.quadraticCurveTo(6, -62, 16, -48); c.quadraticCurveTo(32, -50, 28, -32); c.quadraticCurveTo(34, -20, 18, -12); c.closePath();
  paint(c, '#fdfdf6', 3);
  c.strokeStyle = 'rgba(160,160,150,.7)'; c.lineWidth = 1.8; c.beginPath(); c.moveTo(-8, -14); c.quadraticCurveTo(-9, -32, -6, -44); c.moveTo(6, -14); c.quadraticCurveTo(8, -30, 6, -46); c.stroke();
  rrect(c, -19, -17, 40, 9, 3); paint(c, '#ececdf', 2.4);
  c.restore();
}

// ── თოკო on a herring ──

function tokoOnHerring(c: Ctx): void {
  c.fillStyle = 'rgba(10,30,60,.28)'; ell(c, 0, 4, 74, 9); c.fill();
  // the herring: long, silver, a dark back, a forked tail on the left, the head on the right
  c.save(); c.translate(0, -24);
  const body = c.createLinearGradient(0, -24, 0, 24);
  body.addColorStop(0, '#3a6f8f'); body.addColorStop(0.32, '#7aa6bd'); body.addColorStop(0.55, '#dfe9ef'); body.addColorStop(1, '#fbfdfe');
  c.beginPath(); c.moveTo(-84, -4); c.lineTo(-100, -26); c.quadraticCurveTo(-92, -2, -100, 24); c.lineTo(-84, 6);
  c.quadraticCurveTo(-70, 18, -40, 24); c.quadraticCurveTo(10, 30, 56, 18); c.quadraticCurveTo(80, 10, 84, -2); c.quadraticCurveTo(76, -14, 54, -22); c.quadraticCurveTo(0, -34, -50, -22); c.quadraticCurveTo(-76, -14, -84, -4); c.closePath();
  paint(c, body, 3.2);
  // the scales
  c.strokeStyle = 'rgba(40,80,110,.28)'; c.lineWidth = 1.4;
  for (let row = 0; row < 3; row++) for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(-56 + i * 15 + (row % 2) * 7, -8 + row * 10, 6.5, Math.PI * 0.1, Math.PI * 0.9); c.stroke(); }
  // the fins: a small one under, a ridge on the back
  c.beginPath(); c.moveTo(-20, 22); c.lineTo(-8, 38); c.lineTo(10, 24); c.closePath(); paint(c, '#b6c9d6', 2.2);
  c.beginPath(); c.moveTo(-34, -24); c.lineTo(-20, -40); c.lineTo(-2, -28); c.closePath(); paint(c, '#4a7d99', 2.2);
  // the gill, the mouth, the eye
  c.strokeStyle = 'rgba(40,80,110,.7)'; c.lineWidth = 2.4; c.beginPath(); c.arc(44, 2, 20, -Math.PI * 0.55, Math.PI * 0.55); c.stroke();
  c.strokeStyle = INK; c.lineWidth = 2.4; c.beginPath(); c.moveTo(84, 0); c.quadraticCurveTo(76, 6, 66, 5); c.stroke();
  ell(c, 62, -8, 8.6, 8.6); paint(c, '#fff', 2.2); c.fillStyle = INK; c.beginPath(); c.arc(64, -7.4, 4.4, 0, TAU); c.fill();
  c.fillStyle = '#fff'; c.beginPath(); c.arc(65.4, -9, 1.4, 0, TAU); c.fill();
  c.restore();
  // a shine along the back
  c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-50, -44); c.quadraticCurveTo(0, -56, 48, -42); c.stroke();

  // Toko: on the back of it, the legs hanging down the side
  const cx = -8, ry = -50;
  const skin = '#f0c4a0', shirt = '#58b0a4', pants = '#475a88';
  limb2(c, cx + 4, ry, cx + 26, ry + 8, cx + 24, ry + 30, 12, pants);
  limb2(c, cx - 4, ry + 1, cx + 18, ry + 12, cx + 14, ry + 33, 12, '#3d4d77');
  ell(c, cx + 30, ry + 33, 9, 5); paint(c, '#e8e8ee', 2);
  ell(c, cx + 20, ry + 37, 9, 5); paint(c, '#e8e8ee', 2);
  rrect(c, cx - 17, ry - 42, 34, 46, 12); paint(c, shirt, 3);
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3; c.beginPath(); c.moveTo(cx - 14, ry - 24); c.lineTo(cx + 14, ry - 24); c.moveTo(cx - 14, ry - 14); c.lineTo(cx + 14, ry - 14); c.stroke();
  limb2(c, cx - 10, ry - 34, cx - 26, ry - 18, cx - 12, ry - 4, 9, shirt); hand(c, cx - 11, ry - 3, 5.4, skin);
  limb2(c, cx + 11, ry - 34, cx + 30, ry - 40, cx + 40, ry - 54, 9, shirt); hand(c, cx + 41, ry - 55, 5.4, skin);
  c.save(); c.translate(cx + 2, ry - 62);
  face(c, { skin, mouth: 'grin', r: 20 });
  // the long nose
  c.beginPath(); c.moveTo(18, -4); c.quadraticCurveTo(36, 2, 32, 11); c.quadraticCurveTo(26, 12, 17, 9); c.closePath(); paint(c, skin, 2.4);
  // the pimple, and a few more freckles of the same kind
  c.beginPath(); c.arc(9, 8, 3.6, 0, TAU); paint(c, '#e0392e', 1.6);
  c.fillStyle = 'rgba(190,90,80,.55)'; c.beginPath(); c.arc(0, 12, 1.6, 0, TAU); c.fill(); c.beginPath(); c.arc(-6, 6, 1.4, 0, TAU); c.fill();
  // the dark hair, in a mop
  c.beginPath(); c.moveTo(-21, -2); c.quadraticCurveTo(-26, -24, -4, -24); c.quadraticCurveTo(14, -30, 22, -14); c.quadraticCurveTo(14, -16, 6, -14); c.quadraticCurveTo(-8, -18, -21, -2); c.closePath();
  c.fillStyle = '#2a1c14'; c.fill(); c.lineWidth = 2.6; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
  c.restore();
}

// ── The cache ───────────────────────────────────────────────────────────────────

const sprites = new Map<string, Sprite>();
const DRAW: Record<CharId, (c: Ctx) => void> = { sensei: senseiOnMercedes, yavela: yavelaOnStar, mazana: mazanaInPan, toko: tokoOnHerring };
/** How high each rider stands above the ice, from the foot to the top of the head (hat, cap or hair), in sprite pixels. */
const TOPS: Record<CharId, number> = { sensei: 138, yavela: 126, mazana: 156, toko: 130 };

/** The rider as a sprite, made on first use. `scale` is the pixel ratio of the screen: the sprite is made sharp for it. */
export function riderSprite(char: CharId, scale = 2): Sprite {
  const key = `${char}:${scale}`;
  const cached = sprites.get(key);
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(SW * scale); canvas.height = Math.round(SH * scale);
  const c = canvas.getContext('2d')!;
  c.scale(scale, scale);
  c.translate(FX, FY);
  DRAW[char](c);
  const s: Sprite = { canvas, w: SW, h: SH, footX: FX, footY: FY, top: TOPS[char] };
  sprites.set(key, s);
  return s;
}

/** Drop what was made (a new screen density, or the game closing). */
export function clearSprites(): void { sprites.clear(); }

// ── The things on the ice ───────────────────────────────────────────────────────

export const CRATE_COLOR: Record<CrateKind, { lid: string; side: string; glow: string; name: string }> = {
  grow: { lid: '#5fd16b', side: '#2f9c4a', glow: '#b6ffbf', name: 'გაზრდა' },
  shrink: { lid: '#b968e0', side: '#7c3aa8', glow: '#e8c0ff', name: 'დაპატარავება' },
  bomb: { lid: '#4b4f5c', side: '#23262e', glow: '#ff8a5c', name: 'ბომბი' },
  rocket: { lid: '#ff7a3d', side: '#c4501e', glow: '#ffd0a8', name: 'რაკეტა' },
  turbo: { lid: '#ffd24a', side: '#c9971a', glow: '#fff1a8', name: 'ტურბო' },
  shield: { lid: '#4aa3ff', side: '#2a6fd6', glow: '#c0e0ff', name: 'ფარი' },
  energy: { lid: '#ff6fa3', side: '#c9356f', glow: '#ffc0d8', name: 'ენერგია' },
  repair: { lid: '#79e3e0', side: '#2fa8a6', glow: '#d0fffd', name: 'ყინულის შეკეთება' },
};

/** The icon on a crate's lid: white, simple, readable when small. */
function crateIcon(c: Ctx, kind: CrateKind, s: number, t: number): void {
  c.save(); c.lineCap = 'round'; c.lineJoin = 'round'; c.fillStyle = '#fff'; c.strokeStyle = '#fff';
  switch (kind) {
    case 'grow': c.lineWidth = s * 0.14; c.beginPath(); c.moveTo(0, s * 0.3); c.lineTo(0, -s * 0.3); c.moveTo(-s * 0.26, -s * 0.05); c.lineTo(0, -s * 0.32); c.lineTo(s * 0.26, -s * 0.05); c.stroke(); break;
    case 'shrink': c.lineWidth = s * 0.14; c.beginPath(); c.moveTo(0, -s * 0.3); c.lineTo(0, s * 0.3); c.moveTo(-s * 0.26, s * 0.05); c.lineTo(0, s * 0.32); c.lineTo(s * 0.26, s * 0.05); c.stroke(); break;
    case 'bomb': {
      c.fillStyle = '#15161b'; c.beginPath(); c.arc(0, s * 0.06, s * 0.27, 0, TAU); c.fill(); c.lineWidth = s * 0.05; c.strokeStyle = '#fff'; c.stroke();
      c.strokeStyle = '#ffd24a'; c.lineWidth = s * 0.06; c.beginPath(); c.moveTo(s * 0.12, -s * 0.16); c.quadraticCurveTo(s * 0.26, -s * 0.34, s * 0.12, -s * 0.38); c.stroke();
      c.fillStyle = Math.floor(t * 8) % 2 ? '#ff5d3a' : '#ffd24a'; c.beginPath(); c.arc(s * 0.12, -s * 0.4, s * 0.07, 0, TAU); c.fill(); break;
    }
    case 'rocket': c.save(); c.rotate(-0.7); c.beginPath(); c.ellipse(0, 0, s * 0.13, s * 0.3, 0, 0, TAU); c.fill(); c.beginPath(); c.moveTo(-s * 0.13, s * 0.1); c.lineTo(-s * 0.26, s * 0.3); c.lineTo(-s * 0.05, s * 0.2); c.closePath(); c.fill(); c.beginPath(); c.moveTo(s * 0.13, s * 0.1); c.lineTo(s * 0.26, s * 0.3); c.lineTo(s * 0.05, s * 0.2); c.closePath(); c.fill(); c.restore(); break;
    case 'turbo': c.beginPath(); c.moveTo(s * 0.1, -s * 0.34); c.lineTo(-s * 0.2, s * 0.04); c.lineTo(-s * 0.02, s * 0.04); c.lineTo(-s * 0.1, s * 0.34); c.lineTo(s * 0.22, -s * 0.06); c.lineTo(s * 0.03, -s * 0.06); c.closePath(); c.fill(); break;
    case 'shield': c.beginPath(); c.moveTo(0, -s * 0.34); c.lineTo(s * 0.28, -s * 0.2); c.quadraticCurveTo(s * 0.28, s * 0.18, 0, s * 0.34); c.quadraticCurveTo(-s * 0.28, s * 0.18, -s * 0.28, -s * 0.2); c.closePath(); c.fill(); break;
    case 'energy': c.lineWidth = s * 0.1; c.beginPath(); c.moveTo(0, s * 0.32); c.bezierCurveTo(-s * 0.46, 0, -s * 0.3, -s * 0.34, 0, -s * 0.12); c.bezierCurveTo(s * 0.3, -s * 0.34, s * 0.46, 0, 0, s * 0.32); c.fill(); break;
    case 'repair': c.lineWidth = s * 0.1; for (const [bx, by] of [[-s * 0.16, s * 0.12], [s * 0.16, s * 0.12], [0, -s * 0.16]] as const) { rrect(c, bx - s * 0.14, by - s * 0.14, s * 0.28, s * 0.28, s * 0.05); c.fill(); } break;
  }
  c.restore();
}

/** A crate seen from above and the front: a lid with its icon, two sides, a glow in the air round it. */
export function drawCrate(c: Ctx, kind: CrateKind, x: number, y: number, s: number, t: number, alpha = 1): void {
  const col = CRATE_COLOR[kind];
  c.save(); c.translate(x, y); c.globalAlpha = alpha;
  // the glow, pulsing
  const pulse = 0.55 + Math.sin(t * 5) * 0.2;
  const g = c.createRadialGradient(0, -s * 0.4, s * 0.1, 0, -s * 0.4, s * 1.2);
  g.addColorStop(0, col.glow); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.globalAlpha = alpha * pulse * 0.5; c.fillStyle = g; c.beginPath(); c.arc(0, -s * 0.4, s * 1.2, 0, TAU); c.fill(); c.globalAlpha = alpha;
  const w = s * 0.5, h = s * 0.42, d = s * 0.4;
  // the sides
  c.beginPath(); c.moveTo(-w, -d); c.lineTo(-w, 0); c.lineTo(w, 0); c.lineTo(w, -d); c.closePath(); paint(c, col.side, 2.4);
  c.strokeStyle = 'rgba(0,0,0,.25)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-w * 0.34, -d); c.lineTo(-w * 0.34, 0); c.moveTo(w * 0.34, -d); c.lineTo(w * 0.34, 0); c.stroke();
  // the lid
  c.beginPath(); c.moveTo(-w, -d); c.lineTo(-w * 0.82, -d - h); c.lineTo(w * 0.82, -d - h); c.lineTo(w, -d); c.closePath(); paint(c, col.lid, 2.4);
  c.save(); c.translate(0, -d - h * 0.5); c.scale(1, 0.62); crateIcon(c, kind, s * 0.62, t); c.restore();
  c.restore();
}

/** A bomb held over somebody's head: black, with a fuse that burns down and a flash that quickens. */
export function drawBomb(c: Ctx, x: number, y: number, s: number, left: number, t: number): void {
  c.save(); c.translate(x, y);
  const hurry = left < 2 ? 14 : 6;
  const flash = Math.floor(t * hurry) % 2 === 0;
  const k = 1 + (left < 2 ? Math.sin(t * 30) * 0.06 : 0);
  c.scale(k, k);
  c.beginPath(); c.arc(0, 0, s * 0.5, 0, TAU); paint(c, flash && left < 3 ? '#8a1f1f' : '#23252d', 2.6);
  c.fillStyle = 'rgba(255,255,255,.4)'; c.beginPath(); c.ellipse(-s * 0.17, -s * 0.18, s * 0.12, s * 0.07, -0.6, 0, TAU); c.fill();
  c.strokeStyle = INK; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(s * 0.18, -s * 0.44); c.quadraticCurveTo(s * 0.4, -s * 0.7, s * 0.2, -s * 0.84); c.stroke();
  c.fillStyle = flash ? '#ffd24a' : '#ff5d3a'; c.beginPath(); c.arc(s * 0.2, -s * 0.86, s * 0.12, 0, TAU); c.fill();
  c.fillStyle = '#fff'; c.font = `900 ${Math.round(s * 0.52)}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 3; c.strokeStyle = INK; c.strokeText(String(Math.max(1, Math.ceil(left))), 0, s * 0.03); c.fillText(String(Math.max(1, Math.ceil(left))), 0, s * 0.03);
  c.restore();
}

/** A rocket in flight, pointing along `angle`, with a flame behind it. */
export function drawRocket(c: Ctx, x: number, y: number, angle: number, s: number, t: number): void {
  c.save(); c.translate(x, y); c.rotate(angle);
  const f = 0.8 + Math.sin(t * 40) * 0.25;
  c.beginPath(); c.moveTo(-s * 0.5, 0); c.quadraticCurveTo(-s * (0.9 + f * 0.6), s * 0.14, -s * (1.3 + f), 0); c.quadraticCurveTo(-s * (0.9 + f * 0.6), -s * 0.14, -s * 0.5, 0); c.closePath();
  c.fillStyle = '#ffb02e'; c.fill();
  c.beginPath(); c.moveTo(-s * 0.5, 0); c.quadraticCurveTo(-s * 0.8, s * 0.07, -s * (0.9 + f * 0.4), 0); c.quadraticCurveTo(-s * 0.8, -s * 0.07, -s * 0.5, 0); c.closePath(); c.fillStyle = '#fff3a8'; c.fill();
  // fins
  c.beginPath(); c.moveTo(-s * 0.3, -s * 0.16); c.lineTo(-s * 0.58, -s * 0.34); c.lineTo(-s * 0.5, -s * 0.05); c.closePath(); paint(c, '#d63a3a', 1.8);
  c.beginPath(); c.moveTo(-s * 0.3, s * 0.16); c.lineTo(-s * 0.58, s * 0.34); c.lineTo(-s * 0.5, s * 0.05); c.closePath(); paint(c, '#d63a3a', 1.8);
  // the body and the nose
  c.beginPath(); c.moveTo(-s * 0.5, -s * 0.14); c.lineTo(s * 0.18, -s * 0.14); c.quadraticCurveTo(s * 0.62, -s * 0.1, s * 0.62, 0); c.quadraticCurveTo(s * 0.62, s * 0.1, s * 0.18, s * 0.14); c.lineTo(-s * 0.5, s * 0.14); c.closePath(); paint(c, '#f4f6fa', 2.2);
  c.beginPath(); c.moveTo(s * 0.2, -s * 0.13); c.quadraticCurveTo(s * 0.62, -s * 0.1, s * 0.62, 0); c.quadraticCurveTo(s * 0.62, s * 0.1, s * 0.2, s * 0.13); c.closePath(); paint(c, '#d63a3a', 1.8);
  c.beginPath(); c.arc(-s * 0.1, 0, s * 0.07, 0, TAU); paint(c, '#7cc4ff', 1.4);
  c.restore();
}

/** One block of the edge: a cube of ice, whole. `h` is how tall it stands. */
export function drawBlock(c: Ctx, x: number, y: number, w: number, h: number, shade: number): void {
  c.save(); c.translate(x, y);
  const top = h * 0.34;
  // the face toward us
  const g = c.createLinearGradient(0, -h, 0, 0);
  g.addColorStop(0, `hsl(196 ${70 + shade * 10}% ${84 - shade * 6}%)`); g.addColorStop(1, `hsl(204 ${68 + shade * 10}% ${62 - shade * 6}%)`);
  c.beginPath(); c.moveTo(-w / 2, -h + top * 0.1); c.lineTo(w / 2, -h + top * 0.1); c.lineTo(w / 2, 0); c.lineTo(-w / 2, 0); c.closePath(); paint(c, g, 2);
  // the top
  c.beginPath(); c.moveTo(-w / 2, -h + top * 0.1); c.lineTo(-w / 2 + w * 0.08, -h - top * 0.5); c.lineTo(w / 2 - w * 0.08, -h - top * 0.5); c.lineTo(w / 2, -h + top * 0.1); c.closePath(); paint(c, '#eaf8ff', 2);
  // cracks and a glint
  c.strokeStyle = 'rgba(255,255,255,.75)'; c.lineWidth = 1.6; c.lineCap = 'round'; c.beginPath(); c.moveTo(-w * 0.28, -h * 0.82); c.lineTo(-w * 0.28, -h * 0.5); c.moveTo(-w * 0.16, -h * 0.82); c.lineTo(-w * 0.16, -h * 0.66); c.stroke();
  c.strokeStyle = 'rgba(70,130,180,.5)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(w * 0.12, -h * 0.8); c.lineTo(w * 0.04, -h * 0.5); c.lineTo(w * 0.18, -h * 0.28); c.stroke();
  c.restore();
}

/** A shard of ice (from a block that broke). */
export function drawShard(c: Ctx, x: number, y: number, s: number, rot: number, alpha: number): void {
  c.save(); c.translate(x, y); c.rotate(rot); c.globalAlpha = alpha;
  c.beginPath(); c.moveTo(-s, s * 0.3); c.lineTo(-s * 0.2, -s); c.lineTo(s, -s * 0.1); c.lineTo(s * 0.3, s * 0.8); c.closePath(); paint(c, '#d8f3ff', 1.4);
  c.restore();
}

/** A flailing glove at the edge, for somebody hanging on. */
export function drawGlove(c: Ctx, x: number, y: number, s: number, rot: number): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  c.beginPath(); c.arc(0, 0, s * 0.5, 0, TAU); paint(c, '#fff', 2.2);
  c.beginPath(); c.arc(-s * 0.4, -s * 0.28, s * 0.22, 0, TAU); paint(c, '#fff', 1.8);
  c.restore();
}

/** Little stars going round a head: for somebody who has been hit. */
export function drawDizzy(c: Ctx, x: number, y: number, s: number, t: number): void {
  c.save(); c.translate(x, y);
  for (let i = 0; i < 3; i++) {
    const a = t * 7 + (i * TAU) / 3;
    starPath(c, Math.cos(a) * s, Math.sin(a) * s * 0.34, s * 0.28, s * 0.12, a); paint(c, '#ffd24a', 1.4);
  }
  c.restore();
}
