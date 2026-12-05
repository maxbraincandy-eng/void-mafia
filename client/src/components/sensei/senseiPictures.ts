/**
 * სენსეის კუჭები — small pictures for the places that are not the game: the counter, the menu, the
 * tile in the hub. They are drawn with the very same paths as the game and kept as data URLs, so
 * the cap in the corner of a screen is the cap on his head.
 */

import { drawKhinkali, drawCapShape, drawSensei, INK } from './senseiDraw.js';
import { newPlayer } from './senseiEngine.js';

export type PictureKind = 'kuchi' | 'gold' | 'cap' | 'face' | 'duo';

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
