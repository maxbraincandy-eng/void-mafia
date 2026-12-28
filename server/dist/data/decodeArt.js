const n = (v) => Math.round(v * 10) / 10;
export const rect = (x, y, w, h, fill, rx = 0, extra = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
export const circ = (cx, cy, r, fill, extra = '') => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
export const oval = (cx, cy, rx, ry, fill, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
export const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
export const stroke = (d, color, w = 3, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
export const group = (transform, ...body) => `<g transform="${transform}">${body.join('')}</g>`;
export const word = (x, y, size, fill, text) => `<text x="${x}" y="${y}" font-family="Georgia,serif" font-weight="bold" font-size="${size}" fill="${fill}" text-anchor="middle">${text}</text>`;
export const stars = (count, maxY = 200, seed = 7) => {
    let s = seed, out = '';
    const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < count; i++)
        out += circ(n(next() * 196 + 2), n(next() * maxY), n(next() * 1.3 + 0.5), '#fff', `opacity="${n(next() * 0.6 + 0.3)}"`);
    return out;
};
/** A five-pointed star. */
export const star = (cx, cy, r, fill) => path(`M${Array.from({ length: 10 }, (_, i) => {
    const a = Math.PI * i / 5 - Math.PI / 2, k = i % 2 ? r * 0.42 : r;
    return `${n(cx + k * Math.cos(a))} ${n(cy + k * Math.sin(a))}`;
}).join(' L')}Z`, fill);
/** The picture: a sky (or wall) from `top` to `bottom`, and what is drawn on it. */
export const pic = (top, bottom, ...body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="400" height="400"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs>${rect(0, 0, 200, 200, 'url(#g)')}${body.join('')}</svg>`;
//# sourceMappingURL=decodeArt.js.map