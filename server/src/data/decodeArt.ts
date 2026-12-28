/** «გაშიფრე»: the small drawing kit the built-in pictures are made with. Every picture is 200×200. */
type A = string;
const n = (v: number) => Math.round(v * 10) / 10;
export const rect = (x: number, y: number, w: number, h: number, fill: A, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
export const circ = (cx: number, cy: number, r: number, fill: A, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
export const oval = (cx: number, cy: number, rx: number, ry: number, fill: A, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
export const path = (d: A, fill: A, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const stroke = (d: A, color: A, w = 3, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const group = (transform: A, ...body: A[]) => `<g transform="${transform}">${body.join('')}</g>`;
export const word = (x: number, y: number, size: number, fill: A, text: A) => `<text x="${x}" y="${y}" font-family="Georgia,serif" font-weight="bold" font-size="${size}" fill="${fill}" text-anchor="middle">${text}</text>`;
export const stars = (count: number, maxY = 200, seed = 7): A => {
  let s = seed, out = '';
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < count; i++) out += circ(n(next() * 196 + 2), n(next() * maxY), n(next() * 1.3 + 0.5), '#fff', `opacity="${n(next() * 0.6 + 0.3)}"`);
  return out;
};
/** A five-pointed star. */
export const star = (cx: number, cy: number, r: number, fill: A) => path(`M${Array.from({ length: 10 }, (_, i) => {
  const a = Math.PI * i / 5 - Math.PI / 2, k = i % 2 ? r * 0.42 : r;
  return `${n(cx + k * Math.cos(a))} ${n(cy + k * Math.sin(a))}`;
}).join(' L')}Z`, fill);
/** The picture: a sky (or wall) from `top` to `bottom`, and what is drawn on it. */
export const pic = (top: A, bottom: A, ...body: A[]) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="400" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>${rect(0, 0, 200, 200, 'url(#g)')}${body.join('')}</svg>`;
