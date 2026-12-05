/**
 * სენსეის კუჭები — small pictures for the places that are not the game: the counter, the menu, the
 * tile in the hub. They are drawn with the very same paths as the game and kept as data URLs, so
 * the cap in the corner of a screen is the cap on his head.
 */

import { drawKhinkali, drawCapShape, drawSensei, drawMedal, drawCup, INK } from './senseiDraw.js';
import { newPlayer } from './senseiEngine.js';

export type PictureKind = 'kuchi' | 'gold' | 'cap' | 'face' | 'duo' | 'medal' | 'cup' | 'star' | 'yface' | 'pair';

const cache = new Map<string, string>();

/** A square picture `px` CSS pixels wide, drawn for a screen twice as sharp. */
export function picture(kind: PictureKind, px: number): string {
  const key = `${kind}:${px}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  if (typeof document === 'undefined') return '';
  const cv = document.createElement('canvas');
  const k = 2;
  cv.width = cv.height = Math.round(px * k);
  const c = cv.getContext('2d');
  if (!c) return '';
  c.scale(cv.width / 100, cv.height / 100);
  switch (kind) {
    case 'kuchi': drawKhinkali(c, 50, 54, 78); break;
    case 'gold': drawKhinkali(c, 50, 54, 78, { gold: true, t: 1 }); break;
    case 'cap': c.translate(46, 62); drawCapShape(c, 3.4); break;
    case 'medal': drawMedal(c, 50, 58, 74, 'gold'); break;
    case 'cup': drawCup(c, 50, 52, 78); break;
    case 'star': {
      c.translate(50, 52);
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 19 : 42; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); c.fillStyle = '#4aa3ff'; c.fill(); c.lineWidth = 5; c.strokeStyle = INK; c.lineJoin = 'round'; c.stroke();
      c.beginPath();
      for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, r = i % 2 ? 8 : 18; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.closePath(); c.fillStyle = '#d8ecff'; c.fill();
      break;
    }
    case 'yface': {
      const p = newPlayer(0, 0);
      p.onGround = true;
      c.save(); c.translate(48, 118); c.scale(2.3, 2.3);
      p.x = -p.w / 2; p.y = -p.h;
      drawSensei(c, p, 0.4, 'yavela');
      c.restore();
      break;
    }
    case 'pair': {
      // the two of them side by side: Sensei with his kuchi, Yavela with his medal
      const a = newPlayer(0, 0), b = newPlayer(0, 0);
      a.onGround = b.onGround = true;
      c.save(); c.translate(30, 92); c.scale(1.7, 1.7); a.x = -a.w / 2; a.y = -a.h; drawSensei(c, a, 0.4, 'sensei'); c.restore();
      c.save(); c.translate(72, 92); c.scale(1.7, 1.7); b.x = -b.w / 2; b.y = -b.h; b.facing = -1; drawSensei(c, b, 0.4, 'yavela'); c.restore();
      break;
    }
    case 'face': case 'duo': {
      const p = newPlayer(0, 0);
      p.onGround = true;
      c.save();
      // the whole cap must fit: it stands about forty-four units above his feet
      if (kind === 'face') { c.translate(48, 118); c.scale(2.3, 2.3); } else { c.translate(34, 94); c.scale(2, 2); }
      p.x = -p.w / 2; p.y = -p.h;
      drawSensei(c, p, 0.4);
      c.restore();
      if (kind === 'duo') { drawKhinkali(c, 76, 76, 34, { t: 0.5 }); }
      break;
    }
  }
  void INK;
  const url = cv.toDataURL('image/png');
  cache.set(key, url);
  return url;
}
