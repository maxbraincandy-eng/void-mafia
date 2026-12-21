import type { VorMark } from '@/types/alias';

/** How a team looks at the table: its name (with the Georgian endings ალიასი needs), its colours. */
export interface TeamLook { name: string; gen: string; erg: string; color: string; bg: string; border: string }

/** 2 → "2", 0.5 → "½", 2.5 → "2½", -1 → "−1". Half points exist: a word guessed in part is worth half. */
export function fmtPts(n: number): string {
  const whole = Math.trunc(Math.abs(n)), half = Math.abs(n) % 1 >= 0.5;
  const body = half ? (whole ? `${whole}½` : '½') : String(whole);
  return n < 0 ? `−${body}` : body;
}

/** A turn's change in score, signed: "+2½", "−1", "0". */
export const fmtDelta = (n: number): string => (n > 0 ? `+${fmtPts(n)}` : n < 0 ? fmtPts(n) : '0');

const NEXT: Record<VorMark, VorMark> = { ok: 'half', half: 'skip', skip: 'ok' };
/** One tap on a word in the review: ✓ → ½ → ✗ → ✓ (the server does the same; this is for the label and tests). */
export const nextMark = (m: VorMark): VorMark => NEXT[m];

