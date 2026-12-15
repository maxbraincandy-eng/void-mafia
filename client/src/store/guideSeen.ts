/** Which games' first-time guide this browser has already seen (localStorage, never throws). */
const KEY = 'vm_guide_seen_v1';

function read(): Record<string, 1> {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export function hasSeenGuide(game: string): boolean { return !!read()[game]; }
export function markGuideSeen(game: string): void {
  try { const v = read(); v[game] = 1; localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private mode */ }
}
