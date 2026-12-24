/**
 * The picture a story is made of. What the composer shows is what gets posted: a 9:16 frame, the photo fitted or filling
 * it, and the texts on top, all drawn into one JPEG. The layout maths is here, pure, so the preview and the picture agree.
 */
export type StoryFit = 'fit' | 'fill';
export interface StoryText { id: number; text: string; color: string; x: number; y: number } // x, y: the block's centre, 0..1

export const FRAME_W = 720;
export const FRAME_H = 1280;
export const TEXT_SIZE = 0.075;  // of the frame's width
export const TEXT_WIDTH = 0.86;
export const TEXT_LINE = 1.3;
export const TEXT_COLORS = ['#ffffff', '#111111', '#ffd84d', '#ff5fa8', '#4de3ff', '#b69cff'];
export const TEXT_FONT = '"Noto Sans Georgian", "Space Grotesk", system-ui, sans-serif';
const MAX_CHARS = 600_000; // the server takes up to 680 000

/** Where the photo sits in a W×H frame: all of it (fit) or covering it (fill), centred. */
export function photoRect(iw: number, ih: number, W: number, H: number, fit: StoryFit) {
  const scale = (fit === 'fit' ? Math.min : Math.max)(W / iw, H / ih);
  const w = iw * scale, h = ih * scale;
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/** Wrap by words, and inside a word that is wider than the line by letters. */
export function wrapText(text: string, max: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= max) { line = next; continue; }
      if (line) out.push(line);
      line = '';
      for (const ch of word) {
        if (line && measure(line + ch) > max) { out.push(line); line = ''; }
        line += ch;
      }
    }
    out.push(line);
  }
  return out;
}

/** Keep a text block inside the frame (positions and sizes are fractions of it). */
export function clampCentre(v: number, size: number): number {
  const half = Math.min(size, 1) / 2;
  return Math.min(1 - half, Math.max(half, v));
}

let measureCtx: CanvasRenderingContext2D | null = null;
/** The lines of a text, measured at the picture's size — the preview shows exactly these, scaled down. */
export function textLines(text: string): string[] {
  measureCtx ??= document.createElement('canvas').getContext('2d');
  const ctx = measureCtx;
  if (!ctx) return text.split('\n');
  ctx.font = `700 ${FRAME_W * TEXT_SIZE}px ${TEXT_FONT}`;
  return wrapText(text, FRAME_W * TEXT_WIDTH, s => ctx.measureText(s).width);
}

export const shadowFor = (color: string) => (color === '#111111' ? 'rgba(255,255,255,0.85)' : 'rgba(0,0,0,0.75)');

export interface LoadedPhoto { url: string; w: number; h: number; el: HTMLImageElement }

function decode(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => (img.width && img.height ? resolve(img) : reject(new Error('Invalid image.')));
    img.onerror = () => reject(new Error('Cannot read image.'));
    img.src = src;
  });
}

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Cannot process image.');
  return { c, ctx };
}

/** A chosen file, brought down to a size that is comfortable to edit (still sharp when it fills the frame). */
export async function loadPhoto(file: File): Promise<LoadedPhoto> {
  const blobUrl = URL.createObjectURL(file);
  try {
    const img = await decode(blobUrl);
    const k = Math.min(1, 1920 / Math.max(img.width, img.height));
    const { c, ctx } = canvas(Math.round(img.width * k), Math.round(img.height * k));
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', 0.92);
    return { url, w: c.width, h: c.height, el: await decode(url) };
  } finally { URL.revokeObjectURL(blobUrl); }
}

function encode(c: HTMLCanvasElement): string {
  let q = 0.84;
  let data = c.toDataURL('image/jpeg', q);
  while (data.length > MAX_CHARS && q > 0.35) { q -= 0.08; data = c.toDataURL('image/jpeg', q); }
  if (data.length > MAX_CHARS) { // a very busy picture: make it smaller
    const small = canvas(Math.round(c.width * 0.7), Math.round(c.height * 0.7));
    small.ctx.drawImage(c, 0, 0, small.c.width, small.c.height);
    data = small.c.toDataURL('image/jpeg', 0.7);
  }
  if (data.length < 200) throw new Error('Cannot process image.');
  return data;
}

/** The JPEG to post. A fitted photo with no text stays in its own shape; otherwise the 9:16 frame is drawn. */
export async function renderStory(photo: LoadedPhoto, fit: StoryFit, texts: StoryText[]): Promise<string> {
  const written = texts.filter(t => t.text.trim());
  if (fit === 'fit' && written.length === 0) {
    const k = Math.min(1, FRAME_H / Math.max(photo.w, photo.h));
    const { c, ctx } = canvas(Math.round(photo.w * k), Math.round(photo.h * k));
    ctx.drawImage(photo.el, 0, 0, c.width, c.height);
    return encode(c);
  }
  try { await document.fonts?.load(`700 40px "Noto Sans Georgian"`, 'ა'); } catch { /* the system font */ }
  const { c, ctx } = canvas(FRAME_W, FRAME_H);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, FRAME_W, FRAME_H);
  const r = photoRect(photo.w, photo.h, FRAME_W, FRAME_H, fit);
  ctx.drawImage(photo.el, r.x, r.y, r.w, r.h);
  const size = FRAME_W * TEXT_SIZE, line = size * TEXT_LINE;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const t of written) {
    const lines = textLines(t.text.trim());
    ctx.font = `700 ${size}px ${TEXT_FONT}`;
    ctx.fillStyle = t.color;
    ctx.shadowColor = shadowFor(t.color);
    ctx.shadowBlur = size * 0.22;
    ctx.shadowOffsetY = size * 0.04;
    const top = t.y * FRAME_H - (lines.length * line) / 2;
    lines.forEach((l, i) => ctx.fillText(l, t.x * FRAME_W, top + line * (i + 0.5)));
  }
  return encode(c);
}
