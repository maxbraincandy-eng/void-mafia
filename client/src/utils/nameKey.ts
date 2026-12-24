/**
 * The form names are compared in: capitals (Georgian Mtavruli included), double or missing spaces and invisible
 * characters do not count. Mirrors server/src/services/playerSearch.ts.
 */
const BLANKS = /[\s\u00a0\u00ad\u115f\u1160\u180e\u2000-\u200f\u2028-\u202f\u205f-\u2064\u2800\u3000\u3164\ufeff\uffa0]+/g;

export function nameKey(s: string): string {
  return s.normalize('NFKC')
    .replace(/[\u1c90-\u1cba\u1cbd-\u1cbf]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x1c90 + 0x10d0))
    .toLowerCase()
    .replace(BLANKS, '');
}
