/**
 * ყაველას თავგადასავალი — the pictures, as SVG text.
 *
 * Text, not components, because the same pictures are wanted in two places that cannot share a
 * component: inline in the menus, and as images drawn onto the canvas of the arena (an SVG becomes
 * an Image through a data URL). They are all drawn here once, and nothing in them is user input.
 *
 * HIM: thirty-five, a short unkempt beard, dark suit, white shirt, a tie — and pinned to the lapel
 * the blue star that is his rank, Consigliere. Medals hang on the other side of his chest; he is
 * very fond of them.
 */

import type { Good } from './yavelaSchedule';

export type Mood = 'idle' | 'happy' | 'hurt' | 'cheer';

/**
 * A five-pointed star as a polygon, `rho` being how deep the notches go (0.38 is the sharp
 * pentagram, 0.5 the plump, friendly one he wears). The 36° steps are written out so there is no
 * Math.sin in a drawing that has to look the same everywhere.
 */
function starPoints(cx: number, cy: number, R: number, rho = 0.5): string {
  const o: ReadonlyArray<readonly [number, number]> = [[0, -1], [0.9511, -0.309], [0.5878, 0.809], [-0.5878, 0.809], [-0.9511, -0.309]];
  const i: ReadonlyArray<readonly [number, number]> = [[0.5878, -0.809], [0.9511, 0.309], [0, 1], [-0.9511, 0.309], [-0.5878, -0.809]];
  const pts: string[] = [];
  for (let k = 0; k < 5; k++) {
    pts.push(`${(cx + o[k]![0] * R).toFixed(2)},${(cy + o[k]![1] * R).toFixed(2)}`);
    pts.push(`${(cx + i[k]![0] * R * rho).toFixed(2)},${(cy + i[k]![1] * R * rho).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** `t` of the way from one colour to another, both #rrggbb. */
function mix(from: string, to: string, t: number): string {
  const n = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  const c = (i: number) => Math.round(n(from, i) + (n(to, i) - n(from, i)) * t).toString(16).padStart(2, '0');
  return `#${c(0)}${c(1)}${c(2)}`;
}

/**
 * The rank star. Faceted: a lighter heart, darker edges, two small glints — the look of the one
 * beside his name, in whatever colour a rank is.
 */
export function starSvg(color = '#3d8bff', size = 64): string {
  const id = `ys${color.replace('#', '')}`;
  const light = mix(color, '#ffffff', 0.78), dark = mix(color, '#000000', 0.62);
  const outer = starPoints(32, 33, 27);
  const heart = starPoints(32, 33, 14, 0.62);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">
<defs>
<linearGradient id="${id}a" x1="12" y1="6" x2="52" y2="58" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${light}"/><stop offset=".28" stop-color="${color}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
<linearGradient id="${id}b" x1="20" y1="14" x2="44" y2="52" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffffff" stop-opacity=".85"/><stop offset=".5" stop-color="${color}" stop-opacity=".25"/><stop offset="1" stop-color="${dark}" stop-opacity=".1"/></linearGradient>
</defs>
<polygon points="${outer}" fill="url(#${id}a)" stroke="url(#${id}a)" stroke-width="5" stroke-linejoin="round"/>
<polygon points="${heart}" fill="url(#${id}b)"/>
<path d="M32 8 L32 33 M57 25 L32 33 M48 52 L32 33 M16 52 L32 33 M7 25 L32 33" stroke="#ffffff" stroke-opacity=".28" stroke-width="1.4" stroke-linecap="round"/>
<path d="M54 9 l1.6 4.4 4.4 1.6 -4.4 1.6 -1.6 4.4 -1.6 -4.4 -4.4 -1.6 4.4 -1.6z" fill="${light}" opacity=".95"/>
<path d="M9 50 l1.1 3 3 1.1 -3 1.1 -1.1 3 -1.1 -3 -3 -1.1 3 -1.1z" fill="${light}" opacity=".8"/>
</svg>`;
}

const METAL: Record<'bronze' | 'silver' | 'gold', { hi: string; mid: string; lo: string; rim: string; ribbon: string }> = {
  bronze: { hi: '#f0b27a', mid: '#cd7f32', lo: '#7a4318', rim: '#a8641f', ribbon: '#d63a4b' },
  silver: { hi: '#ffffff', mid: '#c4ccd8', lo: '#7d8999', rim: '#9aa5b4', ribbon: '#3d8bff' },
  gold: { hi: '#fff3b0', mid: '#ffd24a', lo: '#b97a00', rim: '#e0a100', ribbon: '#d63a4b' },
};

/** A medal on its ribbon. 48 × 48. */
export function medalSvg(kind: 'bronze' | 'silver' | 'gold', size = 48): string {
  const m = METAL[kind];
  const id = `ym${kind}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 48 48" aria-hidden="true">
<defs><radialGradient id="${id}" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="${m.hi}"/><stop offset=".55" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.lo}"/></radialGradient></defs>
<path d="M13 1 L24 22 L19 24 L8 3 Z" fill="${m.ribbon}"/><path d="M35 1 L24 22 L29 24 L40 3 Z" fill="${m.ribbon}"/>
<path d="M13 1 L18 1 L26 20 L24 22 Z" fill="#ffffff" opacity=".35"/>
<circle cx="24" cy="31" r="15.5" fill="url(#${id})" stroke="${m.rim}" stroke-width="1.6"/>
<circle cx="24" cy="31" r="11" fill="none" stroke="${m.hi}" stroke-opacity=".7" stroke-width="1.4"/>
<polygon points="${starPoints(24, 31.6, 8, 0.45)}" fill="${m.lo}" fill-opacity=".72" stroke="${m.lo}" stroke-opacity=".72" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M14 24 Q18 17 26 16" stroke="#ffffff" stroke-opacity=".6" stroke-width="2" stroke-linecap="round" fill="none"/>
</svg>`;
}

/** The cup — the thing that matters. 52 × 56. */
export function cupSvg(size = 52): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${Math.round(size * 56 / 52)}" viewBox="0 0 52 56" aria-hidden="true">
<defs><linearGradient id="ycup" x1="8" y1="4" x2="44" y2="40" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff3b0"/><stop offset=".5" stop-color="#ffd24a"/><stop offset="1" stop-color="#b97a00"/></linearGradient></defs>
<path d="M12 11 Q2 11 4 21 Q6 30 15 30" fill="none" stroke="#e0a100" stroke-width="3.2" stroke-linecap="round"/>
<path d="M40 11 Q50 11 48 21 Q46 30 37 30" fill="none" stroke="#e0a100" stroke-width="3.2" stroke-linecap="round"/>
<path d="M11 5 H41 V21 Q41 36 26 38 Q11 36 11 21 Z" fill="url(#ycup)" stroke="#e0a100" stroke-width="1.6" stroke-linejoin="round"/>
<rect x="22.5" y="37" width="7" height="8" fill="#e0a100"/>
<rect x="14" y="44" width="24" height="5.5" rx="2" fill="url(#ycup)" stroke="#e0a100" stroke-width="1.4"/>
<rect x="10" y="49" width="32" height="5" rx="2" fill="#b97a00"/>
<polygon points="${starPoints(26, 21.5, 7.5, 0.45)}" fill="#b97a00" fill-opacity=".7" stroke="#b97a00" stroke-opacity=".7" stroke-width="1.2" stroke-linejoin="round"/>
<path d="M16 9 Q15.5 22 22 31" stroke="#ffffff" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round" fill="none"/>
</svg>`;
}

/**
 * Yavela. 120 × 170. The mood changes the face, and the arms go up for a cheer.
 */
export function figureSvg(mood: Mood = 'idle', opts: { star?: string } = {}): string {
  const star = opts.star ?? '#3d8bff';
  const happy = mood === 'happy' || mood === 'cheer';
  const hurt = mood === 'hurt';
  const skin = hurt ? '#e8a090' : '#e3a982';
  const eyes = happy
    ? `<path d="M48 35 Q52 30 56 35" fill="none" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/><path d="M64 35 Q68 30 72 35" fill="none" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/>`
    : hurt
      ? `<path d="M48 31 l8 7 M56 31 l-8 7" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/><path d="M64 31 l8 7 M72 31 l-8 7" stroke="#2b1d15" stroke-width="2.4" stroke-linecap="round"/>`
      : `<ellipse cx="52" cy="34" rx="3.2" ry="2.8" fill="#fff"/><ellipse cx="68" cy="34" rx="3.2" ry="2.8" fill="#fff"/><circle cx="52.6" cy="34.4" r="1.8" fill="#2b1d15"/><circle cx="68.6" cy="34.4" r="1.8" fill="#2b1d15"/>`;
  const brows = hurt
    ? `<path d="M46 26 L57 29 M74 26 L63 29" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/>`
    : `<path d="M46 28 Q52 24.5 57 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/><path d="M63 28 Q68 24.5 74 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/>`;
  const mouth = happy
    ? `<path d="M52 52 Q60 62 68 52 Q60 55 52 52 Z" fill="#7a2a22" stroke="#7a3b2a" stroke-width="1.2" stroke-linejoin="round"/><path d="M54 53.4 Q60 56 66 53.4" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round"/>`
    : hurt
      ? `<ellipse cx="60" cy="54" rx="5" ry="4.4" fill="#7a2a22"/>`
      : `<path d="M52.5 52 Q60 57.5 67.5 51.5" fill="none" stroke="#7a3b2a" stroke-width="2.2" stroke-linecap="round"/>`;
  const armsDown = `
<path d="M33 72 Q20 88 22 112 L33 113 Q33 94 43 80 Z" fill="#15171f"/><path d="M87 72 Q100 88 98 112 L87 113 Q87 94 77 80 Z" fill="#15171f"/>
<circle cx="27.5" cy="116" r="6.5" fill="${skin}"/><circle cx="92.5" cy="116" r="6.5" fill="${skin}"/>`;
  const armsUp = `
<path d="M33 72 Q16 66 12 40 L23 37 Q26 58 43 70 Z" fill="#15171f"/><path d="M87 72 Q104 66 108 40 L97 37 Q94 58 77 70 Z" fill="#15171f"/>
<circle cx="17.5" cy="33" r="6.5" fill="${skin}"/><circle cx="102.5" cy="33" r="6.5" fill="${skin}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 170" aria-hidden="true">
<ellipse cx="60" cy="165" rx="34" ry="4.6" fill="#000" opacity=".35"/>
<path d="M40 118 L38 156 L55 156 L58 118 Z" fill="#0f1118"/><path d="M62 118 L65 156 L82 156 L80 118 Z" fill="#0f1118"/>
<path d="M33 156 Q34 150 40 150 L56 150 L57 160 L33 161 Z" fill="#050507"/><path d="M63 160 L64 150 L80 150 Q86 150 87 156 L87 161 Z" fill="#050507"/>
${mood === 'cheer' ? armsUp : armsDown}
<path d="M32 74 Q31 63 45 61 L75 61 Q89 63 88 74 L84 122 L36 122 Z" fill="#15171f"/>
<path d="M46 61 L60 96 L74 61 Z" fill="#f4f4f7"/>
<path d="M46 61 L56 98 L40 80 Z" fill="#242836"/><path d="M74 61 L64 98 L80 80 Z" fill="#242836"/>
<path d="M57 63 L63 63 L65 95 L60 102 L55 95 Z" fill="#8c1d2c"/><path d="M56.5 63 h7 l-1 5 h-5z" fill="#6e1420"/>
<path d="M60 122 V104" stroke="#2c3040" stroke-width="1.4"/><circle cx="60" cy="110" r="1.4" fill="#4a5068"/><circle cx="60" cy="117" r="1.4" fill="#4a5068"/>
<g transform="translate(30 71)">${starInline(star, 26)}</g>
<g transform="translate(72 79)">
<path d="M3 0 L6 13 M13 0 L10 13" stroke="#d63a4b" stroke-width="2" stroke-linecap="round"/>
<circle cx="8" cy="16" r="5" fill="#ffd24a" stroke="#e0a100" stroke-width="1"/>
<path d="M14 3 L16 14" stroke="#3d8bff" stroke-width="1.8" stroke-linecap="round"/><circle cx="17" cy="17" r="4" fill="#c4ccd8" stroke="#9aa5b4" stroke-width="1"/>
<path d="M-4 5 L-3 16" stroke="#d63a4b" stroke-width="1.8" stroke-linecap="round"/><circle cx="-3" cy="19" r="3.6" fill="#cd7f32" stroke="#a8641f" stroke-width="1"/>
</g>
<rect x="52" y="52" width="16" height="12" rx="4" fill="${hurt ? '#d89080' : '#cf9670'}"/>
<ellipse cx="38.5" cy="38" rx="4.4" ry="5.4" fill="${skin}"/><ellipse cx="81.5" cy="38" rx="4.4" ry="5.4" fill="${skin}"/>
<circle cx="60" cy="36" r="22.5" fill="${skin}"/>
<path d="M37.5 33 Q35 12 60 10.5 Q85 12 82.5 33 Q80 24 72 21.5 Q60 18.5 48 21.5 Q40 24 37.5 33 Z" fill="#2b1d15"/>
<path d="M40 22 Q44 17 49 16.5" stroke="#4b3426" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".8"/>
<path d="M60 38 Q56.5 45 60 46.5 Q63.5 45 60 38" fill="#c98f66"/>
${eyes}${brows}
<path d="M38.5 40 Q39 60 60 62 Q81 60 81.5 40 Q77 50 70 49.6 Q60 53.4 50 49.6 Q43 50 38.5 40 Z" fill="#3a2a22"/>
<path d="M49 47 Q60 41.5 71 47 Q65 51 60 50 Q55 51 49 47 Z" fill="#33241c"/>
<g fill="#4b382d" opacity=".75"><circle cx="45" cy="45" r=".9"/><circle cx="48" cy="48.5" r=".9"/><circle cx="44" cy="50" r=".9"/><circle cx="75" cy="45" r=".9"/><circle cx="72" cy="48.5" r=".9"/><circle cx="76" cy="50" r=".9"/><circle cx="50" cy="56" r=".9"/><circle cx="70" cy="56" r=".9"/><circle cx="60" cy="59" r=".9"/></g>
${mouth}
${hurt ? '<g fill="#ffd24a"><path d="M24 16 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2z"/><path d="M96 10 l1.6 4 4 1.6 -4 1.6 -1.6 4 -1.6 -4 -4 -1.6 4 -1.6z"/></g>' : ''}
</svg>`;
}

/** The star without its own <svg>, to sit on his lapel. */
function starInline(color: string, size: number): string {
  const inner = starSvg(color, size).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  const k = size / 64;
  return `<g transform="scale(${k.toFixed(4)})">${inner}</g>`;
}

/** His head and the star, for the tile in the games hub. */
export function iconSvg(size = 34): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="28 4 70 70" aria-hidden="true">
<circle cx="60" cy="36" r="22.5" fill="#e3a982"/>
<ellipse cx="38.5" cy="38" rx="4.4" ry="5.4" fill="#e3a982"/><ellipse cx="81.5" cy="38" rx="4.4" ry="5.4" fill="#e3a982"/>
<path d="M37.5 33 Q35 12 60 10.5 Q85 12 82.5 33 Q80 24 72 21.5 Q60 18.5 48 21.5 Q40 24 37.5 33 Z" fill="#2b1d15"/>
<path d="M60 38 Q56.5 45 60 46.5 Q63.5 45 60 38" fill="#c98f66"/>
<ellipse cx="52" cy="34" rx="3.2" ry="2.8" fill="#fff"/><ellipse cx="68" cy="34" rx="3.2" ry="2.8" fill="#fff"/><circle cx="52.6" cy="34.4" r="1.8" fill="#2b1d15"/><circle cx="68.6" cy="34.4" r="1.8" fill="#2b1d15"/>
<path d="M46 28 Q52 24.5 57 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/><path d="M63 28 Q68 24.5 74 28" fill="none" stroke="#2b1d15" stroke-width="3" stroke-linecap="round"/>
<path d="M38.5 40 Q39 60 60 62 Q81 60 81.5 40 Q77 50 70 49.6 Q60 53.4 50 49.6 Q43 50 38.5 40 Z" fill="#3a2a22"/>
<path d="M49 47 Q60 41.5 71 47 Q65 51 60 50 Q55 51 49 47 Z" fill="#33241c"/>
<path d="M52.5 52 Q60 57.5 67.5 51.5" fill="none" stroke="#7a3b2a" stroke-width="2.2" stroke-linecap="round"/>
<g transform="translate(66 44)">${starInline('#3d8bff', 34)}</g>
</svg>`;
}

/** What the arena needs as images, by name. */
export function spriteSvg(name: 'figure' | 'happy' | 'hurt' | Good): string {
  switch (name) {
    case 'figure': return figureSvg('idle');
    case 'happy': return figureSvg('happy');
    case 'hurt': return figureSvg('hurt');
    case 'cup': return cupSvg(52);
    default: return medalSvg(name, 48);
  }
}
