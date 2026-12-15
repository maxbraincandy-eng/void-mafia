/** The "📤 გააზიარე შედეგი" picture: a 1080x1350 canvas with the game, the podium and the date. Pure layout first, drawing after. */
export const SHARE_W = 1080;
export const SHARE_H = 1350;
export const SHARE_MAX_REST = 4;
export const SHARE_NAME_MAX = 14;

export const SHARE_MAX_LINES = 2;
export interface ShareRow { name: string; place: number; score?: number | null; extra?: string; avatar?: string; avatarUrl?: string | null }

export function clipName(name: string, max = SHARE_NAME_MAX): string {
  const chars = Array.from((name ?? '').trim());
  return chars.length > max ? chars.slice(0, max - 1).join('') + '…' : chars.join('');
}

/** Podium order is 2nd, 1st, 3rd; the 1st is the tallest. Rows beyond the top 3 are capped. */
export function shareLayout(rows: ShareRow[]) {
  const sorted = [...rows].sort((a, b) => a.place - b.place);
  const top = sorted.slice(0, 3);
  const slot = (r: ShareRow | undefined, cx: number, h: number) => r ? { row: r, cx, h, top: 900 - h } : null;
  const podium = [slot(top[1], 270, 190), slot(top[0], 540, 280), slot(top[2], 810, 140)].filter(Boolean) as Array<{ row: ShareRow; cx: number; h: number; top: number }>;
  const rest = sorted.slice(3, 3 + SHARE_MAX_REST);
  return { podium, rest, more: Math.max(0, sorted.length - 3 - rest.length) };
}

const MEDAL = ['🥇', '🥈', '🥉'];

function loadImg(url: string): Promise<HTMLImageElement | null> {
  return new Promise(res => {
    const im = new Image(); im.crossOrigin = 'anonymous';
    const t = window.setTimeout(() => res(null), 1500);
    im.onload = () => { window.clearTimeout(t); res(im); };
    im.onerror = () => { window.clearTimeout(t); res(null); };
    im.src = url;
  });
}

async function face(ctx: CanvasRenderingContext2D, r: ShareRow, cx: number, cy: number, rad: number) {
  const img = r.avatarUrl ? await loadImg(r.avatarUrl) : null;
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = '#2a2250'; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
  if (img) { try { ctx.drawImage(img, cx - rad, cy - rad, rad * 2, rad * 2); } catch { /* tainted */ } }
  else { ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `${Math.round(rad)}px sans-serif`; ctx.fillText(r.avatar || Array.from(r.name)[0] || '?', cx, cy + 4); }
  ctx.restore();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
}

export async function renderResultsImage(o: { game: string; accent: string; rows: ShareRow[]; lines?: string[]; date?: Date }): Promise<Blob | null> {
  const c = document.createElement('canvas'); c.width = SHARE_W; c.height = SHARE_H;
  const ctx = c.getContext('2d'); if (!ctx) return null;
  const g = ctx.createLinearGradient(0, 0, 0, SHARE_H); g.addColorStop(0, '#1a1236'); g.addColorStop(1, '#07050f');
  ctx.fillStyle = g; ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  const glow = ctx.createRadialGradient(540, 420, 40, 540, 420, 640); glow.addColorStop(0, o.accent + '55'); glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, SHARE_W, SHARE_H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff'; ctx.font = '900 76px sans-serif'; ctx.fillText(clipName(o.game, 24), 540, 150);
  ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.font = '36px sans-serif';
  const dt = o.date ?? new Date(); const p2 = (n: number) => String(n).padStart(2, '0');
  ctx.fillText(`${p2(dt.getDate())}.${p2(dt.getMonth() + 1)}.${dt.getFullYear()}`, 540, 205);
  const L = shareLayout(o.rows);
  for (const s of L.podium) {
    const p = s.row.place;
    ctx.fillStyle = p === 1 ? '#f5c542' : p === 2 ? '#c0c8d6' : '#c88a55';
    ctx.globalAlpha = 0.9; ctx.fillRect(s.cx - 120, s.top, 240, s.h); ctx.globalAlpha = 1;
    await face(ctx, s.row, s.cx, s.top - 100, p === 1 ? 84 : 68);
    ctx.fillStyle = '#fff'; ctx.font = '900 38px sans-serif'; ctx.fillText(clipName(s.row.name), s.cx, s.top - (p === 1 ? 196 : 176));
    ctx.font = '64px sans-serif'; ctx.fillText(MEDAL[p - 1] ?? String(p), s.cx, s.top + 78);
    if (s.row.score != null) { ctx.fillStyle = '#0b0818'; ctx.font = '900 40px sans-serif'; ctx.fillText(String(s.row.score), s.cx, s.top + s.h - 22); }
  }
  let y = 1030; ctx.textAlign = 'left';
  for (const r of L.rest) {
    ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(140, y - 40, 800, 58);
    ctx.fillStyle = '#fff'; ctx.font = '700 34px sans-serif'; ctx.fillText(`${r.place}. ${clipName(r.name, 18)}`, 160, y);
    if (r.score != null) { ctx.textAlign = 'right'; ctx.fillText(String(r.score), 920, y); ctx.textAlign = 'left'; }
    y += 66;
  }
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = '30px sans-serif';
  const hl = (o.lines ?? []).slice(0, SHARE_MAX_LINES).map(x => clipName(x, 34)).join('  ·  ');
  if (hl) ctx.fillText(hl, 540, 1262);
  ctx.textAlign = 'left';
  if (L.more > 0) { ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = '30px sans-serif'; ctx.fillText(`+${L.more}`, 160, y); }
  ctx.textAlign = 'center'; ctx.fillStyle = o.accent; ctx.font = '900 44px sans-serif'; ctx.fillText('voidmafia.one', 540, SHARE_H - 22);
  return new Promise(res => c.toBlob(b => res(b), 'image/png'));
}

/** navigator.share with the picture; a download where files cannot be shared. */
export async function shareResultsImage(o: { game: string; accent: string; rows: ShareRow[]; lines?: string[]; title: string }): Promise<'shared' | 'downloaded' | 'failed'> {
  const blob = await renderResultsImage(o); if (!blob) return 'failed';
  const file = new File([blob], 'voidmafia-results.png', { type: 'image/png' });
  try {
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: o.title, text: o.title }); return 'shared'; }
  } catch (e) { if ((e as Error)?.name === 'AbortError') return 'shared'; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
