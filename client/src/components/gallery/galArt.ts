import type { Stroke } from '@/types/gal';

/** The drawing board: 1000 across and 750 down (as on the server). */
export const BOARD_W = 1000;
export const BOARD_H = 750;
export const PALETTE = ['#1b1b22', '#7d8591', '#e5384f', '#ff8a1f', '#ffd21f', '#35c759', '#18b8a6', '#2f7dff', '#8a4dff', '#ff5fb2', '#8a5a34', '#ffffff'] as const;
export const COLOR_NAMES = ['შავი', 'ნაცრისფერი', 'წითელი', 'ნარინჯისფერი', 'ყვითელი', 'მწვანე', 'ზურმუხტისფერი', 'ლურჯი', 'იისფერი', 'ვარდისფერი', 'ყავისფერი', 'საშლელი'] as const;
/** Pen widths, in board units. */
export const WIDTHS = [5, 11, 22, 42] as const;
export const PAPER = '#fffdf6';

/** Draw strokes on a context whose size is `w` across (the board is scaled to it). */
export function drawStrokes(c: CanvasRenderingContext2D, strokes: readonly Stroke[], w: number): void {
  const k = w / BOARD_W;
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const s of strokes) {
    const col = PALETTE[s.c] ?? PALETTE[0]!;
    c.strokeStyle = col; c.fillStyle = col; c.lineWidth = (WIDTHS[s.w] ?? WIDTHS[1]!) * k;
    const p = s.p;
    if (p.length === 2 || (p.length === 4 && p[0] === p[2] && p[1] === p[3])) {
      c.beginPath(); c.arc(p[0]! * k, p[1]! * k, c.lineWidth / 2, 0, Math.PI * 2); c.fill();
      continue;
    }
    c.beginPath(); c.moveTo(p[0]! * k, p[1]! * k);
    // smoothed through the midpoints, so that a quick finger does not leave corners
    for (let i = 2; i + 1 < p.length; i += 2) {
      const mx = (p[i - 2]! + p[i]!) / 2 * k, my = (p[i - 1]! + p[i + 1]!) / 2 * k;
      c.quadraticCurveTo(p[i - 2]! * k, p[i - 1]! * k, mx, my);
    }
    c.lineTo(p[p.length - 2]! * k, p[p.length - 1]! * k);
    c.stroke();
  }
}
