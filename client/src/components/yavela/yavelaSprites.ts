import { SIZE, BAD_LABEL, type Bad, type Good } from './yavelaSchedule';
import { spriteSvg } from './yavelaArt';

/**
 * Everything the arena draws that is not a rectangle: him in three moods, the medals and the cup
 * (SVG → Image), and the two things that must not be touched (drawn on a small canvas of their own,
 * once, because they carry words and the words have to be set in the same font as the rest of the
 * app — an SVG shown as an image cannot borrow the page's fonts).
 */

export interface Sprites {
  figure: HTMLImageElement;
  happy: HTMLImageElement;
  hurt: HTMLImageElement;
  good: Record<Good, HTMLImageElement>;
  bad: Record<Bad, HTMLCanvasElement>;
}

const RATIO = 3;   // hazard canvases are drawn at three times their size: sharp at any scale the arena is shown at

function load(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('sprite did not load'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
}

function round(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** One of the two badges. The words are exactly BAD_LABEL's — the game's one fixed text. */
export function hazardCanvas(kind: Bad, font: string): HTMLCanvasElement {
  const { w, h } = SIZE[kind];
  const c = document.createElement('canvas');
  c.width = w * RATIO;
  c.height = h * RATIO;
  const g = c.getContext('2d')!;
  g.scale(RATIO, RATIO);
  g.textAlign = 'center';
  g.textBaseline = 'middle';

  if (kind === 'danger') {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#4a1119'); bg.addColorStop(1, '#1f070b');
    round(g, 1.5, 1.5, w - 3, h - 3, 13); g.fillStyle = bg; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = '#ff4d5e'; g.stroke();
    // a warning triangle
    g.beginPath(); g.moveTo(w / 2, 6); g.lineTo(w / 2 + 11, 25); g.lineTo(w / 2 - 11, 25); g.closePath();
    g.fillStyle = '#ffd24a'; g.fill(); g.lineJoin = 'round'; g.lineWidth = 2; g.strokeStyle = '#ffd24a'; g.stroke();
    g.fillStyle = '#2a0d12'; g.font = `bold 13px ${font}`; g.fillText('!', w / 2, 18.5);
    g.fillStyle = '#ffd9de'; g.font = `bold 13px ${font}`; g.fillText(BAD_LABEL.danger, w / 2, 37);
  } else {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#15151c'); bg.addColorStop(1, '#050507');
    round(g, 1.5, 1.5, w - 3, h - 3, 13); g.fillStyle = bg; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = '#cfd3dc'; g.stroke();
    const [a, b] = BAD_LABEL.surrender.split(' ');
    g.fillStyle = '#ffffff'; g.font = `bold 13px ${font}`; g.fillText(a!, w / 2, 18);
    // a white flag beside the second word
    const fx = w / 2 - 25, fy = 29;
    g.strokeStyle = '#ffffff'; g.lineWidth = 1.8; g.lineCap = 'round';
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx, fy + 15); g.stroke();
    g.beginPath(); g.moveTo(fx, fy); g.lineTo(fx + 13, fy + 2); g.lineTo(fx + 3, fy + 8); g.closePath(); g.fillStyle = '#ffffff'; g.fill();
    g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.fillText(b!, w / 2 - 6, 38);
  }
  return c;
}

let cache: Promise<Sprites> | null = null;

/** Load everything, once. */
export function loadSprites(): Promise<Sprites> {
  if (!cache) {
    cache = (async () => {
      const [figure, happy, hurt, bronze, silver, gold, cup] = await Promise.all([
        load(spriteSvg('figure')), load(spriteSvg('happy')), load(spriteSvg('hurt')),
        load(spriteSvg('bronze')), load(spriteSvg('silver')), load(spriteSvg('gold')), load(spriteSvg('cup')),
      ]);
      // The page's own font, once it has arrived — the badges are drawn only after.
      try { await (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready; } catch { /* draw with what there is */ }
      const font = getComputedStyle(document.body).fontFamily || 'sans-serif';
      return {
        figure, happy, hurt, good: { bronze, silver, gold, cup },
        bad: { danger: hazardCanvas('danger', font), surrender: hazardCanvas('surrender', font) },
      };
    })().catch(e => { cache = null; throw e; });
  }
  return cache;
}
