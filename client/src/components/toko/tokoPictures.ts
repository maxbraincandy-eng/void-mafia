/**
 * თოკო და ქაშაყუნები — small pictures for the places that are not the pond: the lives, the book, the tile
 * in the hub. They are drawn with the very same paths as the game and kept as data URLs.
 */

import { drawFish, drawJunk, drawToko, poseFor } from './tokoDraw.js';
import { createGame } from './tokoEngine.js';
import type { FishId, JunkId } from './tokoTypes.js';

export type PictureKind = FishId | JunkId | 'life' | 'lifeOff' | 'face';

const cache = new Map<string, string>();

/** A picture `px` CSS pixels wide, drawn for a screen twice as sharp. */
export function picture(kind: PictureKind, px: number, h?: number): string {
  const height = h ?? px;
  const key = `${kind}:${px}x${height}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas');
  const k = 2;
  cv.width = Math.round(px * k); cv.height = Math.round(height * k);
  const c = cv.getContext('2d');
  if (!c) return '';
  c.scale(cv.width / 100, cv.height / (100 * height / px));
  const fish = ['small', 'common', 'shiny', 'stingy', 'sleepy', 'old', 'golden'];
  if (kind === 'life' || kind === 'lifeOff') {
    if (kind === 'lifeOff') c.globalAlpha = 0.28;
    drawFish(c, 'common', 50, 50 * height / px, 1, 1.5, 0.4, 'swim');
  } else if (fish.includes(kind)) {
    drawFish(c, kind as FishId, 50, 50 * height / px, 1, kind === 'old' ? 1.25 : kind === 'small' ? 1.9 : 1.55, 0.6, 'swim');
  } else if (kind === 'face') {
    // his head, with the pimple, and a herring that has come to look
    const g = createGame(1);
    const p = poseFor(g, 0.5, false);
    p.eyes = 'happy'; p.mouth = 0.7; p.rodA = 1.2; p.handF = [4, -20]; p.handB = [-4, -20];
    c.save();
    const s = 4.1;
    c.translate(44 - 1.4 * s, 52 + 86.5 * s);
    drawToko(c, 0, 0, s * 100, p, 0.5);
    c.restore();
    drawFish(c, 'common', 70, 86, 1, 0.78, 0.5, 'swim');
  } else {
    drawJunk(c, kind as JunkId, 50, 50 * height / px, 2.4);
  }
  const url = cv.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
