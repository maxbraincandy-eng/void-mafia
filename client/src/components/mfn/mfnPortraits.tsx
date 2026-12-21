import type { ReactElement } from 'react';
import type { MfnRole } from '@/types/mfn';

/**
 * მაფიის ღამე — the role portraits. Every portrait is drawn here from layered vector shapes (no raster): a backdrop with rays and a glow,
 * the figure with face planes, rim light, ink contours and folds. Coordinates are in a 168 x 206 window; the figure's head sits at (84, 81).
 * All gradients carry the card's unique prefix `u`, so any number of cards can share a page.
 */

export const K = { ink: '#150e09', ink2: '#2a1c12', paper: '#f4e7c3', gold: '#e8b923', shade: '#6d3a1d' };
type Pp = { u: string; c: string };
const f = (u: string, n: string) => `url(#${u}${n})`;
const ln = { strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** Gradients shared by all portraits. */
export function PortraitDefs({ u, c }: Pp) {
  const g = (id: string, stops: [number, string][], o: { x2?: number; y2?: number } = {}) => (
    <linearGradient id={u + id} x1="0" y1="0" x2={o.x2 ?? 1} y2={o.y2 ?? 1}>{stops.map(([a, b], i) => <stop key={i} offset={a} stopColor={b} />)}</linearGradient>
  );
  return (
    <defs>
      {g('sk', [[0, '#f6dab2'], [0.5, '#e0b283'], [1, '#b87f4f']])}
      {g('skf', [[0, '#fde6cd'], [0.5, '#f1c7a0'], [1, '#cd9468']])}
      {g('skd', [[0, '#dcaa77'], [0.5, '#bd8452'], [1, '#8c5833']])}
      {g('su', [[0, '#505060'], [0.45, '#25252f'], [1, '#0c0c12']])}
      {g('su2', [[0, '#40404e'], [1, '#14141c']])}
      {g('wh', [[0, '#fffbf0'], [1, '#d8ccae']], { x2: 0, y2: 1 })}
      {g('au', [[0, '#fff3b0'], [0.5, '#e8b923'], [1, '#8a5a0a']])}
      {g('hat', [[0, '#4a4a58'], [0.5, '#22222b'], [1, '#0a0a0f']])}
      {g('steel', [[0, '#f4f8fc'], [0.5, '#9fb0c2'], [1, '#4a5a6c']])}
      {g('hair', [[0, '#5a3a22'], [1, '#1c0f07']])}
      {g('bs', [[0, 'rgba(8,4,2,.7)'], [1, 'rgba(8,4,2,0)']], { x2: 0, y2: 1 })}
      <radialGradient id={u + 'bg'} cx=".5" cy=".42" r=".75"><stop offset="0" stopColor="#f3dfae" /><stop offset=".55" stopColor="#d9bb82" /><stop offset="1" stopColor="#a5804a" /></radialGradient>
      <radialGradient id={u + 'gl'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={c} stopOpacity=".55" /><stop offset=".6" stopColor={c} stopOpacity=".16" /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>
      <radialGradient id={u + 'vg'} cx=".5" cy=".46" r=".72"><stop offset=".62" stopColor="#3a1f08" stopOpacity="0" /><stop offset="1" stopColor="#2a1404" stopOpacity=".5" /></radialGradient>
    </defs>
  );
}

/** Backdrop of the window: warm paper, a glow in the role's colour and fine rays. */
export function Backdrop({ u, c }: Pp) {
  const rays = Array.from({ length: 14 }, (_, i) => {
    const a = (i / 14) * Math.PI * 2 + 0.1, b = a + 0.17;
    return <path key={i} d={`M84 92 L${(84 + Math.cos(a) * 240).toFixed(1)} ${(92 + Math.sin(a) * 240).toFixed(1)} L${(84 + Math.cos(b) * 240).toFixed(1)} ${(92 + Math.sin(b) * 240).toFixed(1)}Z`} />;
  });
  return (
    <g>
      <rect width="168" height="206" fill={f(u, 'bg')} />
      <g fill="#fff6dc" opacity=".2">{rays}</g>
      <circle cx="84" cy="88" r="84" fill={f(u, 'gl')} />
      <path d="M0 176 Q40 164 84 170 T168 166 V206 H0Z" fill="#3a2410" opacity=".16" />
    </g>
  );
}

function Neck({ u, skin = 'sk' }: { u: string; skin?: string }) {
  return (
    <g>
      <path d="M69 100 Q69 128 62 150 L106 150 Q99 128 99 100Z" fill={f(u, skin)} stroke={K.ink} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M69 104 Q84 128 99 108 L99 122 Q84 142 69 122Z" fill="#4a2410" opacity=".5" />
    </g>
  );
}

/** Jacket, shirt, lapels, tie — shared by the suited roles. */
function Suit({ u, tie, body = 'su', skin = 'sk', bow = false }: { u: string; tie?: string; body?: string; skin?: string; bow?: string | boolean }) {
  return (
    <g>
      <path d="M2 208 L2 178 Q4 158 38 150 L66 142 L102 142 L130 150 Q164 158 166 178 L166 208Z" fill={f(u, body)} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M4 180 Q6 160 38 152 L52 148" fill="none" stroke="#ffd9a0" strokeWidth="1.8" opacity=".55" {...ln} />
      <path d="M164 180 Q162 160 130 152" fill="none" stroke="#9fb4ff" strokeWidth="1.4" opacity=".28" {...ln} />
      <Neck u={u} skin={skin} />
      <path d="M62 142 L84 192 L106 142 L100 134 Q84 146 68 134Z" fill={f(u, 'wh')} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M66 132 L82 150 L68 156 L56 142Z M102 132 L86 150 L100 156 L112 142Z" fill={f(u, 'wh')} stroke={K.ink} strokeWidth="1.3" strokeLinejoin="round" />
      {tie && !bow && (
        <g>
          <path d="M78 156 L90 156 L95 202 L84 210 L73 202Z" fill={tie} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M79 150 L89 150 L92 160 L84 165 L76 160Z" fill={tie} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
          <path d="M82 168 L80 198 M86 168 L88 198" stroke="#fff" strokeWidth="1" opacity=".22" fill="none" />
          <path d="M77.5 153 L82 152 L84 160" stroke="#fff" strokeWidth="1.2" opacity=".4" fill="none" {...ln} />
        </g>
      )}
      {bow && <BowTie color={typeof bow === 'string' ? bow : '#e0384f'} />}
      <path d="M62 142 L42 152 Q38 170 48 190 L60 206 L84 192 L70 168Z" fill={f(u, 'su2')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M106 142 L126 152 Q130 170 120 190 L108 206 L84 192 L98 168Z" fill={f(u, 'su2')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M62 144 L46 154 M105 144 L122 154 M58 166 L52 186 M110 166 L116 186" stroke="#fff" strokeWidth="1" opacity=".22" fill="none" {...ln} />
      <path d="M26 206 Q28 186 38 170 M142 206 Q140 186 130 170 M16 196 Q18 184 26 174" stroke="#000" strokeWidth="1.6" opacity=".45" fill="none" {...ln} />
    </g>
  );
}

function BowTie({ color, dots = false }: { color: string; dots?: boolean }) {
  return (
    <g stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round">
      <path d="M84 152 L64 142 Q60 152 64 164 Z" fill={color} />
      <path d="M84 152 L104 142 Q108 152 104 164 Z" fill={color} />
      <path d="M68 146 Q72 152 68 160 M100 146 Q96 152 100 160" fill="none" stroke="#000" opacity=".35" />
      {dots && <g fill="#fff" stroke="none" opacity=".75"><circle cx="70" cy="150" r="1.2" /><circle cx="68" cy="157" r="1.2" /><circle cx="98" cy="150" r="1.2" /><circle cx="100" cy="157" r="1.2" /></g>}
      <rect x="79" y="147" width="10" height="11" rx="3.5" fill={color} />
      <path d="M81 149 L81 156" stroke="#fff" opacity=".4" fill="none" />
    </g>
  );
}

type Eyes = 'open' | 'half' | 'closed' | 'none';
type Mouth = 'neutral' | 'smile' | 'smirk' | 'grim' | 'lips' | 'shush';

/** The face: ears, head plane, shadow side, hatching, eyes, nose, mouth. */
function Face({ u, skin = 'sk', eyes = 'open', mouth = 'neutral', brow = '#2a170b', lashes = false, lip = '#a24d3f', age = 0, freckles = false, browW = 3.2 }: {
  browW?: number; u: string; skin?: string; eyes?: Eyes; mouth?: Mouth; brow?: string; lashes?: boolean; lip?: string; age?: number; freckles?: boolean;
}) {
  const sh = skin === 'skf' ? '#9a5238' : K.shade;
  const eye = (cx: number, flip: number) => {
    const x = (d: number) => cx + d * flip;
    if (eyes === 'none') return null;
    if (eyes === 'closed') return (
      <g fill="none" stroke={K.ink} strokeWidth="1.7" {...ln}>
        <path d={`M${x(-7)} 74 Q${cx} 80.5 ${x(7)} 74`} />
        {lashes && <path d={`M${x(-7)} 74 l${-2 * flip} 2 M${x(-4.5)} 77 l${-1.6 * flip} 2.4 M${x(7)} 74 l${2.2 * flip} -1.6`} strokeWidth="1.2" />}
        <path d={`M${x(-6)} 77.5 Q${cx} 82 ${x(6)} 77.5`} stroke={sh} strokeWidth=".8" opacity=".5" />
      </g>
    );
    const lid = eyes === 'half';
    return (
      <g>
        <path d={`M${x(-7.5)} 75 Q${cx} 69 ${x(7.5)} 75 Q${cx} 79.6 ${x(-7.5)} 75Z`} fill="#fbf3e2" stroke={K.ink} strokeWidth="1.1" />
        <circle cx={cx + 0.6 * flip} cy="74.6" r="3.3" fill="#3a2414" />
        <circle cx={cx + 0.6 * flip} cy="74.6" r="1.5" fill="#050302" />
        <circle cx={cx + 1.6 * flip} cy="73.4" r=".9" fill="#fff" />
        <path d={`M${x(-8)} 75 Q${cx} ${lid ? 71.6 : 68.4} ${x(8)} 75`} fill="none" stroke={K.ink} strokeWidth="1.9" {...ln} />
        {lid && <path d={`M${x(-7.5)} 75 Q${cx} 70.2 ${x(7.5)} 75 L${x(7.5)} 72 Q${cx} 66.8 ${x(-7.5)} 72Z`} fill={f(u, skin)} opacity=".92" />}
        {lashes && <path d={`M${x(-8)} 75 l${-2.2 * flip} -1.4 M${x(8)} 75 l${2.6 * flip} -2.2 M${x(5)} 71.6 l${1.6 * flip} -2.4`} stroke={K.ink} strokeWidth="1.2" {...ln} />}
      </g>
    );
  };
  return (
    <g>
      <path d="M59 76 Q50 74 50.5 86 Q51.5 98 61 98Z" fill={f(u, skin)} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M109 76 Q118 74 117.5 86 Q116.5 98 107 98Z" fill={f(u, skin)} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M54.5 80 Q56 88 60 92 M113.5 80 Q112 88 108 92" stroke={sh} strokeWidth="1" fill="none" opacity=".7" {...ln} />
      <path d="M58 70 C58 50 68 41 84 41 C100 41 110 50 110 70 C110 82 108 94 102 105 C97 114 91 121 84 121 C77 121 71 114 66 105 C60 94 58 82 58 70Z" fill={f(u, skin)} stroke={K.ink} strokeWidth="1.9" strokeLinejoin="round" />
      <path d="M110 70 C110 82 108 94 102 105 C97 114 91 121 84 121 C92 113 97 101 98 88 C99 76 98 60 93 46 C104 48 110 57 110 70Z" fill={sh} opacity=".36" />
      <path d="M62 62 C63 54 68 48 74 45 C68 52 66 60 66 70 C66 80 67 90 70 98 C63 90 61 76 62 62Z" fill="#fff4dc" opacity=".3" />
      <ellipse cx="70" cy="92" rx="6.5" ry="9" fill="#fff0d0" opacity=".16" />
      <path d="M100 88 l4 3 M98 95 l5 3 M95 101 l5 2" stroke={K.ink} strokeWidth=".7" opacity=".13" fill="none" {...ln} />
      {eyes !== 'none' && <g stroke="none"><path d="M66 69 Q73 64 81 68" stroke={brow} strokeWidth={browW} fill="none" {...ln} /><path d="M87 68 Q95 64 102 69" stroke={brow} strokeWidth={browW} fill="none" {...ln} /></g>}
      {eye(74, 1)}{eye(94, -1)}
      <path d="M83 76 Q81 88 79.5 92 Q84 97 90.5 93.5" fill="none" stroke={sh} strokeWidth="1.7" opacity=".85" {...ln} />
      <path d="M81 78 L80.5 90" stroke="#fff4dc" strokeWidth="2" opacity=".35" {...ln} />
      <ellipse cx="82" cy="95" rx="1.5" ry=".9" fill={K.ink} opacity=".55" /><ellipse cx="89" cy="95" rx="1.5" ry=".9" fill={K.ink} opacity=".55" />
      {freckles && <g fill="#9a5a30" opacity=".6"><circle cx="70" cy="86" r=".8" /><circle cx="74" cy="88" r=".8" /><circle cx="68" cy="89" r=".7" /><circle cx="96" cy="86" r=".8" /><circle cx="100" cy="88" r=".8" /><circle cx="93" cy="89" r=".7" /></g>}
      {age > 0 && <g fill="none" stroke={sh} strokeWidth="1" opacity=".32" {...ln}><path d="M72 98 Q70.6 103 73 108 M96 98 Q97.4 103 95 108" /><path d="M64 78 Q62 83 63.4 88 M104 78 Q106 83 104.6 88" /></g>}
      {mouth === 'neutral' && <g {...ln} fill="none"><path d="M76 107 Q84 109.6 92 107" stroke="#4a2218" strokeWidth="1.7" /><path d="M79 111 Q84 113.4 89 111" stroke="#b46a55" strokeWidth="1.6" opacity=".7" /></g>}
      {mouth === 'grim' && <g {...ln} fill="none"><path d="M75.5 108.4 Q84 106 92.5 108.4" stroke="#3a1a12" strokeWidth="1.9" /><path d="M79 112 Q84 114 89 112" stroke="#9c5a46" strokeWidth="1.4" opacity=".6" /><path d="M72 104 Q72 108 75 110 M96 104 Q96 108 93 110" stroke={sh} strokeWidth="1" opacity=".6" /></g>}
      {mouth === 'smile' && <g {...ln}><path d="M74 105 Q84 114.5 94 105 Q84 108.4 74 105Z" fill="#f7eedc" stroke="#4a2218" strokeWidth="1.3" /><path d="M74 105 Q84 108.4 94 105" fill="none" stroke="#4a2218" strokeWidth="1.5" /><path d="M72.5 103.5 Q73 105 74.5 106 M95.5 103.5 Q95 105 93.5 106" fill="none" stroke={sh} strokeWidth="1" opacity=".6" /></g>}
      {mouth === 'smirk' && <g {...ln} fill="none"><path d="M76 108 Q84 109.6 92 105" stroke="#4a2218" strokeWidth="1.8" /><path d="M92 105 Q94 104 94.6 102.6" stroke={sh} strokeWidth="1.1" opacity=".7" /><path d="M80 112 Q85 113.4 89 111" stroke="#b46a55" strokeWidth="1.5" opacity=".6" /></g>}
      {mouth === 'lips' && <g {...ln}><path d="M75 106.5 Q80 102.6 84 104.6 Q88 102.6 93 106.5 Q84 110.4 75 106.5Z" fill={lip} stroke="#5a1a22" strokeWidth="1.1" /><path d="M75.4 107 Q84 117 92.6 107 Q84 110.6 75.4 107Z" fill={lip} stroke="#5a1a22" strokeWidth="1.1" /><path d="M79 110.6 Q84 113 88 110.4" stroke="#fff" strokeWidth="1.3" opacity=".5" fill="none" /></g>}
      {mouth === 'shush' && <g {...ln}><path d="M76 107.4 Q80 104.4 84 106 Q88 104.4 92 107.4 Q84 110 76 107.4Z" fill={lip} stroke="#5a1a22" strokeWidth="1.1" /><path d="M76.6 107.8 Q84 115 91.4 107.8 Q84 110.6 76.6 107.8Z" fill={lip} stroke="#5a1a22" strokeWidth="1.1" /></g>}
      <path d="M72 116 Q84 124 96 116" fill="none" stroke="#3a1c0c" strokeWidth="1" opacity=".25" />
    </g>
  );
}

/** A felt fedora with a band; `shadow` casts the brim's shadow over the eyes. */
function Fedora({ u, band, pin }: { u: string; band: string; pin?: boolean }) {
  return (
    <g>
      <path d="M56 70 C54 40 62 24 80 22 Q84 27 88 22 C106 24 114 40 112 70Z" fill={f(u, 'bs')} opacity="0" />
      <path d="M56 64 Q84 84 112 64 L112 86 Q84 98 56 86Z" fill={f(u, 'bs')} />
      <g transform="translate(0 -7)">
      <path d="M55 62 C53 36 62 20 79 17 Q84 22 89 17 C106 20 115 36 113 62Z" fill={f(u, 'hat')} stroke={K.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M74 19 Q80 32 73 48 M94 19 Q88 32 95 48" fill="none" stroke="#000" strokeWidth="1.8" opacity=".55" {...ln} />
      <path d="M62 44 Q64 30 74 22" fill="none" stroke="#fff" strokeWidth="2" opacity=".28" {...ln} />
      <path d="M28 66 Q30 55 54 56 Q84 63 114 56 Q138 55 140 66 Q141 77 116 74 Q84 80 52 74 Q27 77 28 66Z" fill={f(u, 'hat')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M30 64 Q34 58 54 58 M138 64 Q134 58 114 58" fill="none" stroke="#fff" strokeWidth="1.6" opacity=".3" {...ln} />
      <path d="M52 74 Q84 82 116 74 Q84 78 52 74Z" fill="#000" opacity=".45" />
      <path d="M55 56 Q84 66 113 56 L113.4 64 Q84 75 54.6 64Z" fill={band} stroke={K.ink} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M58 58 Q84 67 110 58" fill="none" stroke="#fff" strokeWidth="1" opacity=".35" {...ln} />
      {pin && <g><path d="M96 59 L104 52 L108 60Z" fill="#fff" stroke={K.ink} strokeWidth="1" opacity=".9" strokeLinejoin="round" /><circle cx="95" cy="63" r="2.6" fill={f(u, 'au')} stroke={K.ink} strokeWidth=".8" /></g>}
      </g>
    </g>
  );
}

const Plaid = ({ u }: { u: string }) => (
  <pattern id={u + 'pl'} width="15" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(8)">
    <rect width="15" height="15" fill="#2f8a52" />
    <rect width="15" height="5" fill="#1d5e38" opacity=".75" /><rect width="5" height="15" fill="#1d5e38" opacity=".75" />
    <rect y="9" width="15" height="1.4" fill="#f4e7c3" opacity=".8" /><rect x="9" width="1.4" height="15" fill="#f4e7c3" opacity=".8" />
    <rect y="12" width="15" height=".8" fill="#e0b84a" opacity=".7" /><rect x="12" width=".8" height="15" fill="#e0b84a" opacity=".7" />
  </pattern>
);

function curls(seed: number, cx: number, cy: number, n: number, r0: number, a0: number, a1: number, rr: [number, number]) {
  let s = seed;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  return Array.from({ length: n }, (_, i) => {
    const a = a0 + ((a1 - a0) * i) / (n - 1) + (rnd() - 0.5) * 0.12;
    const r = r0 + (rnd() - 0.5) * 5, rad = rr[0] + rnd() * (rr[1] - rr[0]);
    return [cx + Math.cos(a) * r * 1.02, cy + Math.sin(a) * r * 1.12, rad] as const;
  });
}

/* ------------------------------------------------------------------ the roles ------------------------------------------------------------------ */

function Citizen({ u }: Pp) {
  const outer = curls(7, 84, 70, 17, 34, Math.PI * 0.86, Math.PI * 2.14, [8, 12]);
  const inner = curls(11, 84, 66, 11, 22, Math.PI * 1.02, Math.PI * 1.98, [6, 9]);
  return (
    <g>
      <defs><Plaid u={u} /></defs>
      <path d="M2 208 L2 180 Q4 160 36 152 L66 144 L102 144 L132 152 Q164 160 166 180 L166 208Z" fill={f(u, 'pl')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M2 208 L2 180 Q4 160 36 152 L66 144 L102 144 L132 152 Q164 160 166 180 L166 208Z" fill={f(u, 'su')} opacity=".28" />
      <path d="M4 182 Q6 162 36 154" fill="none" stroke="#fff3c0" strokeWidth="1.8" opacity=".5" {...ln} />
      <Neck u={u} />
      <path d="M66 142 L84 176 L102 142 L96 136 Q84 148 72 136Z" fill="#efe4c8" stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M64 134 L82 154 L66 166 L48 150 L52 138Z" fill={f(u, 'pl')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M104 134 L86 154 L102 166 L120 150 L116 138Z" fill={f(u, 'pl')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M64 134 L82 154 L66 166 L48 150Z" fill="#000" opacity=".18" /><path d="M54 142 L66 160" stroke="#fff" strokeWidth="1" opacity=".3" {...ln} />
      <path d="M84 156 L84 206" stroke={K.ink} strokeWidth="1.4" opacity=".7" />
      <g fill="#f4e7c3" stroke={K.ink} strokeWidth="1"><circle cx="84" cy="172" r="2.6" /><circle cx="84" cy="186" r="2.6" /><circle cx="84" cy="200" r="2.6" /></g>
      <path d="M26 206 Q30 186 40 172 M142 206 Q138 186 128 172 M60 206 Q62 190 66 176 M108 206 Q106 190 102 176" fill="none" stroke="#000" strokeWidth="1.5" opacity=".35" {...ln} />
      <g>{outer.slice(0, 5).map(([x, y, r], i) => <circle key={'b' + i} cx={x} cy={y} r={r} fill="#241208" />)}</g>
      <Face u={u} mouth="smile" freckles brow="#3a2010" />
      <g stroke={K.ink} strokeWidth="1.2">{outer.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} fill={f(u, 'hair')} />)}{inner.map(([x, y, r], i) => <circle key={'i' + i} cx={x} cy={y - 1} r={r} fill={f(u, 'hair')} />)}</g>
      <path d="M63 70 Q62 54 74 48 Q82 54 92 48 Q104 54 105 70 Q100 56 92 56 Q84 62 76 56 Q68 58 63 70Z" fill="#2a1409" stroke={K.ink} strokeWidth="1" />
      <g fill="none" stroke="#c89060" strokeWidth="1.6" opacity=".55" {...ln}>{outer.filter((_, i) => i % 2 === 0).map(([x, y, r], i) => <path key={i} d={`M${(x - r * 0.5).toFixed(1)} ${(y - r * 0.3).toFixed(1)} Q${x.toFixed(1)} ${(y - r * 0.9).toFixed(1)} ${(x + r * 0.45).toFixed(1)} ${(y - r * 0.5).toFixed(1)}`} />)}</g>
      <path d="M60 76 Q58 90 60 98 L63 84Z M108 76 Q110 90 108 98 L105 84Z" fill="#2a1409" />
    </g>
  );
}

function Mafia({ u, c }: Pp) {
  return (
    <g>
      <Suit u={u} tie={c} />
      <Face u={u} mouth="grim" eyes="half" age={1} />
      <path d="M96 66 L100 80 L98 90" fill="none" stroke="#e8c8b8" strokeWidth="1.6" opacity=".55" {...ln} />
      <path d="M95 66 L99 80 L97 90" fill="none" stroke="#7a2a1a" strokeWidth=".9" opacity=".7" {...ln} />
      <path d="M72 100 Q84 104 96 100 L96 108 Q84 114 72 108Z" fill="#2a1409" opacity=".1" />
      <Fedora u={u} band={c} />
      <g transform="translate(90 107.4) rotate(16)"><rect x="-2" y="0" width="20" height="3.6" rx="1.8" fill="#f4e7c3" stroke={K.ink} strokeWidth=".8" /><circle cx="18.4" cy="1.8" r="2" fill="#ff7a2a" /><path d="M20 0 C24 -6 18 -10 22 -16" stroke="#fff" strokeWidth="1.4" opacity=".5" fill="none" strokeLinecap="round" /></g>
    </g>
  );
}

function Don({ u, c }: Pp) {
  return (
    <g>
      <Suit u={u} bow={c} />
      <path d="M66 156 L84 200 L102 156 L96 168 L84 188 L72 168Z" fill="#5a0e1c" stroke={K.ink} strokeWidth="1.3" strokeLinejoin="round" opacity=".95" />
      <path d="M70 150 L84 192 L98 150" fill="none" stroke={K.ink} strokeWidth=".8" opacity=".5" />
      <BowTie color={c} dots />
      <g fill={f(u, 'au')} stroke={K.ink} strokeWidth=".8"><circle cx="84" cy="176" r="2.2" /><circle cx="84" cy="190" r="2.2" /></g>
      <path d="M64 178 Q70 190 84 188" fill="none" stroke={f(u, 'au')} strokeWidth="1.6" {...ln} /><circle cx="64" cy="177" r="2" fill={f(u, 'au')} />
      <g><path d="M100 168 L114 164 L116 174 L102 178Z" fill="#f4e7c3" stroke={K.ink} strokeWidth="1.2" /><path d="M104 170 L112 168" stroke="#c0a070" strokeWidth="1.4" /></g>
      <g transform="translate(106 156)">
        <path d="M0 0 Q-4 -9 3 -11 Q8 -14 11 -8 Q16 -6 12 0 Q8 4 4 2Z" fill="#e0384f" stroke={K.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M3 -6 Q7 -9 10 -4 M2 -2 Q6 -4 8 0" fill="none" stroke="#7a0a1c" strokeWidth="1" {...ln} /><path d="M2 3 L-3 12" stroke="#2a6a3a" strokeWidth="2" {...ln} />
      </g>
      <Face u={u} mouth="grim" eyes="half" age={2} skin="sk" />
      <path d="M70 102 Q77 98 84 101 Q91 98 98 102 Q92 106 84 104 Q76 106 70 102Z" fill="#3a2a22" stroke={K.ink} strokeWidth="1" strokeLinejoin="round" />
      <path d="M60 100 Q62 112 72 120 Q84 126 96 120 Q106 112 108 100 Q104 116 84 122 Q64 116 60 100Z" fill="#6d3a1d" opacity=".25" />
      <Fedora u={u} band={f(u, 'au')} pin />
      <path d="M100 49 Q112 33 126 31 Q122 39 112 45 Q120 39 130 41 Q120 49 108 51Z" fill="#fff" stroke={K.ink} strokeWidth="1" opacity=".95" strokeLinejoin="round" />
      <g>
        <g transform="translate(94 108) rotate(-8)"><rect x="0" y="0" width="30" height="5.6" rx="2.6" fill="#7a4a20" stroke={K.ink} strokeWidth="1.1" /><rect x="8" y="0" width="4" height="5.6" fill={f(u, 'au')} stroke={K.ink} strokeWidth=".6" /><rect x="26" y="0" width="4" height="5.6" rx="2" fill="#ff8a2a" stroke={K.ink} strokeWidth=".6" /><path d="M2 1.4 L26 1.4" stroke="#c88a50" strokeWidth="1" opacity=".7" /></g>
        <path d="M124 104 C132 96 118 90 126 82 C134 76 124 68 130 60 C136 52 130 46 136 40" fill="none" stroke="#f4e7c3" strokeWidth="3.4" opacity=".55" {...ln} />
        <path d="M126 106 C136 98 124 92 132 86 C138 80 130 74 136 68" fill="none" stroke="#fff" strokeWidth="1.4" opacity=".75" {...ln} />
      </g>
    </g>
  );
}

function Police({ u, c }: Pp) {
  return (
    <g>
      <defs>
        <linearGradient id={u + 'un'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3b5a96" /><stop offset=".5" stopColor="#1c2f58" /><stop offset="1" stopColor="#0a1228" /></linearGradient>
        <linearGradient id={u + 'ca'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3a5088" /><stop offset=".55" stopColor="#1a2850" /><stop offset="1" stopColor="#0a1024" /></linearGradient>
      </defs>
      <path d="M2 208 L2 180 Q4 160 36 152 L66 144 L102 144 L132 152 Q164 160 166 180 L166 208Z" fill={f(u, 'un')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M4 182 Q6 162 36 154" fill="none" stroke="#bcd0ff" strokeWidth="1.8" opacity=".5" {...ln} />
      <Neck u={u} />
      <path d="M66 142 L84 184 L102 142 L96 136 Q84 148 72 136Z" fill={f(u, 'wh')} stroke={K.ink} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M80 152 L88 152 L90 200 L84 204 L78 200Z" fill="#0c0f1c" stroke={K.ink} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M62 140 L40 152 L52 190 L84 204 L72 166Z" fill={f(u, 'ca')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M106 140 L128 152 L116 190 L84 204 L96 166Z" fill={f(u, 'ca')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M62 138 L44 150 M106 138 L124 150" stroke={c} strokeWidth="2.2" opacity=".85" {...ln} />
      <g fill={f(u, 'au')} stroke={K.ink} strokeWidth=".9"><circle cx="64" cy="170" r="2.6" /><circle cx="62" cy="184" r="2.6" /><circle cx="104" cy="170" r="2.6" /><circle cx="106" cy="184" r="2.6" /></g>
      <path d="M12 164 L34 156 L40 166 L16 176Z M156 164 L134 156 L128 166 L152 176Z" fill="#131c3a" stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M16 168 L36 160 M152 168 L132 160" stroke={f(u, 'au')} strokeWidth="2" {...ln} />
      <g transform="translate(112 170)"><path d="M0 0 L7 -2 L9 6 L2 8Z" fill="#cfd8e8" stroke={K.ink} strokeWidth="1.1" strokeLinejoin="round" /><path d="M0 0 L7 -2" stroke="#fff" strokeWidth="1" opacity=".7" /></g>
      <path d="M44 186 L60 190 L62 200 L44 198Z" fill="#cfd8e8" stroke={K.ink} strokeWidth="1" opacity="0" />
      <Face u={u} mouth="neutral" age={1} brow="#3a2410" />
      <path d="M71 102 Q77 97 84 100.6 Q91 97 97 102 Q91 108 84 104.6 Q77 108 71 102Z" fill="#4a3220" stroke={K.ink} strokeWidth="1" strokeLinejoin="round" />
      <path d="M56 70 Q84 92 112 70 L112 84 Q84 98 56 84Z" fill={f(u, 'bs')} opacity=".75" />
      <path d="M52 60 C46 40 62 22 84 22 C106 22 122 40 116 60Z" fill={f(u, 'ca')} stroke={K.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M58 44 Q66 28 84 26" fill="none" stroke="#fff" strokeWidth="2" opacity=".3" {...ln} />
      <path d="M50 52 Q84 64 118 52 L119 62 Q84 74 49 62Z" fill="#0c1430" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M50 56 Q84 68 118 56" fill="none" stroke={f(u, 'au')} strokeWidth="2.2" {...ln} />
      <path d="M54 66 Q84 80 114 66 Q124 74 100 80 Q84 84 68 80 Q44 74 54 66Z" fill="#06070e" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M62 70 Q84 80 106 70" fill="none" stroke="#fff" strokeWidth="1.4" opacity=".4" {...ln} />
      <g transform="translate(84 42)">
        <path d="M0 -14 L11 -9 L11 3 Q11 11 0 16 Q-11 11 -11 3 L-11 -9Z" fill={f(u, 'au')} stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M0 -9 L2.2 -3 L8 -3 L3.4 1 L5 7 L0 3.6 L-5 7 L-3.4 1 L-8 -3 L-2.2 -3Z" fill="#fff3b0" stroke="#7a5008" strokeWidth=".9" strokeLinejoin="round" />
      </g>
      <g transform="translate(126 156)"><path d="M0 0 L9 0 L9 12 L4.5 17 L0 12Z" fill="none" /></g>
      <g transform="translate(40 182)"><path d="M0 -9 L8 -5 L8 3 Q8 9 0 12 Q-8 9 -8 3 L-8 -5Z" fill={f(u, 'au')} stroke={K.ink} strokeWidth="1.3" strokeLinejoin="round" /><path d="M0 -5 L1.7 -1 L6 -1 L2.6 2 L3.8 6 L0 3.6 L-3.8 6 L-2.6 2 L-6 -1 L-1.7 -1Z" fill="#fff3b0" /></g>
    </g>
  );
}

function Doctor({ u, c }: Pp) {
  return (
    <g>
      <defs><linearGradient id={u + 'co'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset=".6" stopColor="#dbe4e2" /><stop offset="1" stopColor="#9fb0ad" /></linearGradient></defs>
      <path d="M2 208 L2 180 Q4 160 36 152 L66 144 L102 144 L132 152 Q164 160 166 180 L166 208Z" fill={f(u, 'co')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M4 182 Q6 162 36 154" fill="none" stroke="#fff" strokeWidth="2" opacity=".9" {...ln} />
      <path d="M44 150 Q40 175 46 206 M124 150 Q128 175 122 206 M20 206 Q24 186 34 172 M148 206 Q144 186 134 172" fill="none" stroke="#7f8f8c" strokeWidth="1.5" opacity=".6" {...ln} />
      <Neck u={u} skin="skf" />
      <path d="M64 142 L84 186 L104 142 L98 134 Q84 150 70 134Z" fill={c} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M64 142 L84 186 L104 142 L100 144 L84 178 L68 144Z" fill="#000" opacity=".16" />
      <path d="M62 140 L42 150 L48 184 L64 206 L84 188 L72 166Z" fill={f(u, 'co')} stroke={K.ink} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M106 140 L126 150 L120 184 L104 206 L84 188 L96 166Z" fill={f(u, 'co')} stroke={K.ink} strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M68 158 Q60 176 62 186" fill="none" stroke="#bcc8c6" strokeWidth="1" />
      <path d="M62 128 Q56 168 76 188 Q84 194 92 188 Q112 168 106 128" fill="none" stroke="#2a3a40" strokeWidth="3.4" {...ln} />
      <path d="M62 128 Q56 168 76 188 Q84 194 92 188 Q112 168 106 128" fill="none" stroke="#6a8088" strokeWidth="1.2" opacity=".8" {...ln} />
      <circle cx="84" cy="192" r="7" fill={f(u, 'steel')} stroke={K.ink} strokeWidth="1.6" /><circle cx="84" cy="192" r="3.6" fill="#8a9aa8" stroke={K.ink} strokeWidth="1" />
      <g fill={f(u, 'steel')} stroke={K.ink} strokeWidth="1"><circle cx="62" cy="126" r="2.6" /><circle cx="106" cy="126" r="2.6" /></g>
      <g transform="translate(122 168)"><rect x="0" y="0" width="24" height="26" rx="3" fill="#dfe8e6" stroke={K.ink} strokeWidth="1.4" /><rect x="5" y="-8" width="3" height="13" rx="1.4" fill="#e0384f" stroke={K.ink} strokeWidth=".8" /><rect x="11" y="-6" width="3" height="11" rx="1.4" fill="#2a3aa0" stroke={K.ink} strokeWidth=".8" /></g>
      <path d="M56 58 Q50 76 54 98 Q58 84 60 70Z M112 58 Q118 76 114 98 Q110 84 108 70Z" fill="#4a2a18" stroke={K.ink} strokeWidth="1.2" />
      <Face u={u} skin="skf" mouth="smile" lashes brow="#4a2a18" lip="#b8504a" browW={2} />
      <path d="M60 66 Q62 50 76 44 Q70 54 68 68 Q66 76 66 84 Q60 78 60 66Z" fill={f(u, 'hair')} stroke={K.ink} strokeWidth="1" />
      <path d="M108 66 Q106 50 92 44 Q98 54 100 68 Q102 76 102 84 Q108 78 108 66Z" fill={f(u, 'hair')} stroke={K.ink} strokeWidth="1" />
      <path d="M56 56 L61 28 Q84 20 107 28 L112 56 Q84 49 56 56Z" fill="#fffdf6" stroke={K.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M56 56 Q84 49 112 56 L112 61 Q84 54 56 61Z" fill="#e8e2d2" stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M66 34 Q84 28 102 34" fill="none" stroke="#d8d0bc" strokeWidth="1.4" {...ln} />
      <path d="M70 32 L68 50" stroke="#e2dccb" strokeWidth="1.2" {...ln} />
      <g transform="translate(84 41)"><rect x="-3.6" y="-9" width="7.2" height="18" rx="1.4" fill="#e0384f" stroke={K.ink} strokeWidth="1" /><rect x="-9" y="-3.6" width="18" height="7.2" rx="1.4" fill="#e0384f" stroke={K.ink} strokeWidth="1" /><path d="M-2 -8 L-2 8 M-8 -2 L8 -2" stroke="#ff9a8a" strokeWidth="1" opacity=".7" /></g>
    </g>
  );
}

function Spy({ u, c }: Pp) {
  return (
    <g>
      <path d="M2 208 L2 176 Q6 156 38 148 L66 140 L102 140 L130 148 Q162 156 166 176 L166 208Z" fill={f(u, 'su')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M62 138 L36 142 Q30 150 40 160 L62 156Z M106 138 L132 142 Q138 150 128 160 L106 156Z" fill="#101018" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" opacity="0" />
      <Suit u={u} tie={c} />
      <path d="M62 142 L38 134 Q30 148 42 158 L62 152Z M106 142 L130 134 Q138 148 126 158 L106 152Z" fill="#14141c" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M42 138 L58 142 M126 138 L110 142" stroke="#fff" strokeWidth="1" opacity=".3" {...ln} />
      <path d="M52 100 Q42 112 52 126 Q58 138 70 140" fill="none" stroke="#1c1c24" strokeWidth="2.4" {...ln} />
      <path d="M52 104 q-7 4 -3 9 q6 3 5 8 q-6 3 -2 8 q5 3 8 8" fill="none" stroke="#2a2a36" strokeWidth="1.8" {...ln} />
      <Face u={u} mouth="smirk" eyes="none" skin="sk" />
      <path d="M64 70 Q70 64 80 66 L82 76 Q74 72 66 76Z" fill="#fff" opacity="0" />
      <g>
        <path d="M60 71 Q60 66 66 66 L81 67 Q84 68 87 67 L102 66 Q108 66 108 71 L107 79 Q105 86 96 85 Q89 84 87 77 Q84 74 81 77 Q79 84 72 85 Q63 86 61 79Z" fill="#090a10" stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M62 70 Q70 68 80 69 L78 74 Q70 72 63 74Z" fill="#8aa0d0" opacity=".5" /><path d="M89 69 Q98 68 106 70 L105 73 Q97 71 90 73Z" fill="#8aa0d0" opacity=".4" />
        <path d="M63 77 L72 70 M70 82 L79 73 M92 77 L100 70 M97 82 L105 74" stroke="#fff" strokeWidth="1.3" opacity=".4" {...ln} />
        <path d="M58 70 L52 68 M110 70 L116 68" stroke={K.ink} strokeWidth="2" {...ln} />
      </g>
      <path d="M58 70 C57 50 67 38 84 38 C101 38 111 50 110 70 C110 62 104 52 98 50 C94 46 76 46 70 50 C64 52 58 62 58 70Z" fill="#0b0705" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M62 56 Q66 42 84 40 Q100 40 106 54 Q94 44 80 46 Q68 48 62 56Z" fill="#1a110c" />
      <path d="M70 46 Q84 38 98 46 M66 54 Q72 46 84 44 M74 52 Q86 44 100 52" fill="none" stroke="#9aa6c0" strokeWidth="1.1" opacity=".55" {...ln} />
      <path d="M76 42 Q84 40 92 44" fill="none" stroke="#fff" strokeWidth="1.8" opacity=".5" {...ln} />
      <path d="M62 54 Q60 62 60 70 L58 64Z" fill="#0b0705" />
    </g>
  );
}

function Serial({ u, c }: Pp) {
  return (
    <g>
      <defs>
        <linearGradient id={u + 'cl'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4a3a62" /><stop offset=".45" stopColor="#1e1630" /><stop offset="1" stopColor="#07050c" /></linearGradient>
        <radialGradient id={u + 'ey'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff" /><stop offset=".3" stopColor={c} /><stop offset="1" stopColor={c} stopOpacity="0" /></radialGradient>
        <radialGradient id={u + 'vd'} cx=".5" cy=".4" r=".6"><stop offset="0" stopColor="#1a1020" /><stop offset="1" stopColor="#030206" /></radialGradient>
      </defs>
      <path d="M2 208 L10 150 Q20 110 30 74 Q40 22 84 14 Q128 22 138 74 Q148 110 158 150 L166 208Z" fill={f(u, 'cl')} stroke={K.ink} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M30 76 Q38 26 84 17" fill="none" stroke="#c9b6ff" strokeWidth="2" opacity=".5" {...ln} /><path d="M14 150 Q22 112 30 80" fill="none" stroke="#c9b6ff" strokeWidth="1.4" opacity=".35" {...ln} />
      <path d="M52 62 Q56 34 84 30 Q112 34 116 62 Q122 90 112 114 Q100 132 84 134 Q68 132 56 114 Q46 90 52 62Z" fill={f(u, 'vd')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M58 100 Q60 116 70 124 Q84 132 98 124 Q108 116 110 100 Q96 108 84 108 Q72 108 58 100Z" fill={f(u, 'skd')} opacity=".5" />
      <path d="M54 96 Q84 124 114 96 L118 134 Q84 156 50 134Z" fill="#0c0814" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M58 104 Q84 128 110 104 M54 116 Q84 140 114 116" fill="none" stroke="#3a2a56" strokeWidth="1.3" opacity=".8" {...ln} />
      <path d="M64 84 Q74 80 80 85 Q72 87 64 84Z M104 84 Q94 80 88 85 Q96 87 104 84Z" fill="#05030a" />
      <circle cx="71" cy="85" r="10" fill={f(u, 'ey')} opacity=".55" /><circle cx="97" cy="85" r="10" fill={f(u, 'ey')} opacity=".55" />
      <path d="M64 85 Q71 80 78 85 Q71 88.4 64 85Z M90 85 Q97 80 104 85 Q97 88.4 90 85Z" fill={c} stroke="#fff" strokeWidth=".6" />
      <circle cx="71" cy="85" r="1.8" fill="#12041a" /><circle cx="97" cy="85" r="1.8" fill="#12041a" />
      <path d="M62 74 Q71 68 80 74 M88 74 Q97 68 106 74" fill="none" stroke="#05030a" strokeWidth="3" {...ln} />
      <path d="M36 150 Q30 176 34 206 M132 150 Q138 176 134 206 M64 150 Q58 176 60 206 M104 150 Q110 176 108 206" fill="none" stroke="#000" strokeWidth="1.8" opacity=".6" {...ln} />
      <path d="M44 156 Q40 176 42 196 M122 156 Q126 176 124 196" fill="none" stroke="#b9a4ff" strokeWidth="1" opacity=".3" {...ln} />
      <g>
        <path d="M110 190 Q104 176 112 170 L132 170 Q142 178 136 192 L128 206 L112 206Z" fill="#241a3a" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M114 174 Q122 169 133 173 M112 182 Q108 188 112 196" fill="none" stroke="#c9b6ff" strokeWidth="1.2" opacity=".7" {...ln} />
        <path d="M116 176 Q121 172 128 175 M118 184 L130 184 M118 190 L131 190" fill="none" stroke="#0a0614" strokeWidth="1" opacity=".7" {...ln} />
        <g transform="rotate(-4 121 150)">
          <path d="M121 78 L127 100 L127 150 L115 150 L115 100Z" fill={f(u, 'steel')} stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M121 82 L121 148" stroke="#6a7a8c" strokeWidth="1.2" /><path d="M118 104 L118 146" stroke="#fff" strokeWidth="1.4" opacity=".85" {...ln} />
          <rect x="108" y="150" width="26" height="6" rx="2.6" fill={f(u, 'au')} stroke={K.ink} strokeWidth="1.4" />
          <rect x="116" y="156" width="10" height="22" rx="3" fill="#2a1a12" stroke={K.ink} strokeWidth="1.4" />
          <path d="M117 160 L125 164 M117 166 L125 170 M117 172 L125 176" stroke="#9a7a50" strokeWidth="1" opacity=".8" />
          <path d="M121 100 L121 112 Q122 118 121 120" stroke="#b0102a" strokeWidth="2.2" opacity=".8" {...ln} /><circle cx="121" cy="122" r="2" fill="#b0102a" />
        </g>
        <g transform="translate(121 78)" fill="#fff"><path d="M0 -12 L1.8 -2 L12 0 L1.8 2 L0 12 L-1.8 2 L-12 0 L-1.8 -2Z" opacity=".95" /><path d="M0 -6 L.8 -.8 L6 0 L.8 .8 L0 6 L-.8 .8 L-6 0 L-.8 -.8Z" fill={c} /></g>
      </g>
    </g>
  );
}

function Bulletproof({ u, c }: Pp) {
  return (
    <g>
      <defs>
        <pattern id={u + 'qt'} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="9" height="9" fill="none" /><path d="M0 0 H9 M0 0 V9" stroke="#000" strokeWidth=".9" opacity=".35" /><path d="M0.9 0.9 H9 M0.9 0.9 V9" stroke="#fff" strokeWidth=".6" opacity=".25" /></pattern>
        <linearGradient id={u + 'vs'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#b8c6d6" /><stop offset=".5" stopColor="#6f8298" /><stop offset="1" stopColor="#2f3d4e" /></linearGradient>
      </defs>
      <path d="M2 208 L2 178 Q4 158 36 150 L66 142 L102 142 L132 150 Q164 158 166 178 L166 208Z" fill={f(u, 'wh')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <Neck u={u} skin="skd" />
      <path d="M66 134 L84 154 L102 134 L110 142 L84 164 L58 142Z" fill={f(u, 'wh')} stroke={K.ink} strokeWidth="1.4" strokeLinejoin="round" />
      <BowTie color="#b3122c" />
      <path d="M22 206 L18 172 Q22 156 48 150 L60 146 L70 170 L72 206Z" fill={f(u, 'vs')} stroke={K.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M146 206 L150 172 Q146 156 120 150 L108 146 L98 170 L96 206Z" fill={f(u, 'vs')} stroke={K.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M22 206 L18 172 Q22 156 48 150 L60 146 L70 170 L72 206Z M146 206 L150 172 Q146 156 120 150 L108 146 L98 170 L96 206Z" fill={f(u, 'qt')} />
      <path d="M60 146 L70 170 M108 146 L98 170" stroke={K.ink} strokeWidth="1.4" {...ln} />
      <path d="M20 176 Q24 158 48 152" fill="none" stroke="#fff" strokeWidth="1.8" opacity=".6" {...ln} />
      <path d="M2 178 Q6 158 36 150 L48 150 Q24 158 20 176 L12 206 L2 206Z" fill="#202a38" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" opacity=".92" />
      <path d="M166 178 Q162 158 132 150 L120 150 Q144 158 148 176 L156 206 L166 206Z" fill="#202a38" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" opacity=".92" />
      <g fill={f(u, 'steel')} stroke={K.ink} strokeWidth="1"><rect x="26" y="182" width="14" height="10" rx="2" /><rect x="128" y="182" width="14" height="10" rx="2" /></g>
      <g stroke={K.ink} strokeWidth="1"><circle cx="40" cy="168" r="4.4" fill="#d8dee8" /><circle cx="128" cy="168" r="4.4" fill="#d8dee8" /></g>
      <path d="M72 206 L72 168 M96 206 L96 168" stroke={K.ink} strokeWidth="1.6" opacity=".7" />
      <g>
        <circle cx="34" cy="196" r="6" fill="#26303c" stroke={K.ink} strokeWidth="1.2" /><path d="M34 190 L34 202 M28 196 L40 196 M30 192 L38 200 M38 192 L30 200" stroke="#9aa8b8" strokeWidth=".8" opacity=".8" />
        <path d="M130 172 l-5 -9 l9 -2 l2 7Z" fill="#c98a3a" stroke={K.ink} strokeWidth="1.1" strokeLinejoin="round" /><path d="M126 160 l-3 -5 M134 160 l1 -6 M122 166 l-5 -2" stroke="#ffd447" strokeWidth="1.4" {...ln} />
      </g>
      <path d="M58 104 Q60 118 70 124 Q84 130 98 124 Q108 118 110 104 Q98 112 84 112 Q70 112 58 104Z" fill="#3a2410" opacity=".28" />
      <Face u={u} skin="skd" mouth="grim" brow="#1a0f08" />
      <g fill="#2a1a10" opacity=".35"><circle cx="72" cy="112" r=".9" /><circle cx="78" cy="116" r=".9" /><circle cx="84" cy="118" r=".9" /><circle cx="90" cy="116" r=".9" /><circle cx="96" cy="112" r=".9" /><circle cx="68" cy="106" r=".9" /><circle cx="100" cy="106" r=".9" /><circle cx="76" cy="111" r=".9" /><circle cx="92" cy="111" r=".9" /></g>
      <path d="M58 70 C57 48 66 38 84 38 C102 38 111 48 110 70 C108 56 100 48 84 47 C68 48 60 56 58 70Z" fill="#14100c" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M66 50 Q76 42 90 44 M72 54 Q84 48 98 52" fill="none" stroke="#6a5a4a" strokeWidth="1.2" opacity=".6" {...ln} />
      <path d="M58 70 L56 80 M110 70 L112 80" stroke="#14100c" strokeWidth="3" {...ln} />
    </g>
  );
}

function Cult({ u, c, cultist = false }: Pp & { cultist?: boolean }) {
  return (
    <g>
      <defs>
        <linearGradient id={u + 'rbc'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#2c4a58" /><stop offset=".5" stopColor="#101c28" /><stop offset="1" stopColor="#04080e" /></linearGradient>
        <radialGradient id={u + 'hv'} cx=".5" cy=".45" r=".6"><stop offset="0" stopColor="#0a1218" /><stop offset="1" stopColor="#010204" /></radialGradient>
      </defs>
      <g fill="none" stroke={c} strokeWidth="1.1" opacity=".5"><circle cx="84" cy="88" r="76" strokeDasharray="2 5" /><circle cx="84" cy="88" r="66" opacity=".7" /><path d="M84 22 L140 118 L28 118Z" opacity=".5" /></g>
      <path d="M84 4 C68 22 52 48 44 92 Q38 120 30 150 L2 208 L166 208 L138 150 Q130 120 124 92 C116 48 100 22 84 4Z" fill={f(u, 'rbc')} stroke={K.ink} strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M84 8 C70 24 56 48 48 90" fill="none" stroke="#9ae8f4" strokeWidth="2" opacity=".5" {...ln} />
      <path d="M52 60 Q60 32 84 24 Q108 32 116 60 Q122 92 112 116 Q100 136 84 138 Q68 136 56 116 Q46 92 52 60Z" fill={f(u, 'hv')} stroke={K.ink} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M58 70 Q84 44 110 70" fill="none" stroke="#1c2c38" strokeWidth="1.4" opacity=".7" {...ln} />
      <circle cx="84" cy="88" r="26" fill={f(u, 'gl')} opacity=".6" />
      <g transform="translate(84 58)">
        <path d="M0 -13 L13 9 L-13 9Z" fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M-7 3 Q0 -4 7 3 Q0 10 -7 3Z" fill="#06121a" stroke={c} strokeWidth="1.4" /><circle cx="0" cy="3" r="2.6" fill={c} /><circle cx="0.8" cy="2.2" r=".8" fill="#fff" />
        <path d="M0 -17 L0 -22 M-13 -6 L-17 -10 M13 -6 L17 -10" stroke={c} strokeWidth="1.4" opacity=".8" {...ln} />
      </g>
      <circle cx="71" cy="94" r="9" fill={f(u, 'gl')} /><circle cx="97" cy="94" r="9" fill={f(u, 'gl')} />
      <path d="M64 94 Q71 89 78 94 Q71 97.4 64 94Z M90 94 Q97 89 104 94 Q97 97.4 90 94Z" fill={c} stroke="#fff" strokeWidth=".6" /><circle cx="71" cy="94" r="1.5" fill="#03121a" /><circle cx="97" cy="94" r="1.5" fill="#03121a" />
      <path d="M62 86 Q71 82 80 87 M88 87 Q97 82 106 86" fill="none" stroke="#000" strokeWidth="2.4" {...ln} />
      <path d="M76 116 Q84 120 92 116" fill="none" stroke="#2a4a58" strokeWidth="1.4" opacity=".7" {...ln} />
      <path d="M44 150 Q38 176 40 206 M124 150 Q130 176 128 206 M70 142 Q66 176 68 206 M98 142 Q102 176 100 206" fill="none" stroke="#000" strokeWidth="2" opacity=".6" {...ln} />
      <path d="M50 160 Q46 180 48 200 M118 160 Q122 180 120 200" fill="none" stroke="#9ae8f4" strokeWidth="1" opacity=".3" {...ln} />
      <path d="M62 140 Q84 156 106 140" fill="none" stroke={c} strokeWidth="2.4" {...ln} />
      <g transform="translate(84 168)"><circle r="12" fill="#0a1218" stroke={f(u, 'au')} strokeWidth="2.2" /><path d="M0 -8 L7 5 L-7 5Z" fill="none" stroke={c} strokeWidth="1.8" strokeLinejoin="round" /><circle cy="1" r="2" fill={c} /></g>
      {!cultist && <g transform="translate(84 10)" fill={c}><path d="M0 -4 L1.6 -1 L5 -.6 L2.6 1.8 L3.2 5 L0 3.4 L-3.2 5 L-2.6 1.8 L-5 -.6 L-1.6 -1Z" opacity=".9" /></g>}
      <g><path d="M22 206 Q22 190 28 180 Q34 192 34 206Z" fill="#ffd9a0" opacity="0" /></g>
      {[[20, 186], [148, 192]].map(([x, y], i) => <g key={i}><rect x={x - 3} y={y} width="6" height="18" fill="#e8dcc0" stroke={K.ink} strokeWidth="1" /><path d={`M${x} ${y - 9} Q${x + 5} ${y - 3} ${x} ${y} Q${x - 5} ${y - 3} ${x} ${y - 9}Z`} fill="#ffb347" stroke="#7a3a08" strokeWidth=".8" /><circle cx={x} cy={y - 3} r="9" fill="#ffb347" opacity=".18" /></g>)}
    </g>
  );
}

function Lady({ u, c }: Pp) {
  return (
    <g>
      <defs><linearGradient id={u + 'lh'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#6a3a2a" /><stop offset=".45" stopColor="#2c140e" /><stop offset="1" stopColor="#0e0604" /></linearGradient></defs>
      <path d="M44 66 C38 28 62 12 84 12 C106 12 130 28 124 66 C132 108 126 160 140 208 L28 208 C42 160 36 108 44 66Z" fill={f(u, 'lh')} stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M40 120 Q36 160 34 208 M128 120 Q132 160 134 208" fill="none" stroke="#000" strokeWidth="2" opacity=".5" {...ln} />
      <path d="M2 208 L6 180 Q10 160 40 152 L66 146 L102 146 L128 152 Q158 160 162 180 L166 208Z" fill="#17101c" stroke={K.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <path d="M8 182 Q12 164 40 156" fill="none" stroke="#ffb3d6" strokeWidth="1.6" opacity=".5" {...ln} />
      <Neck u={u} skin="skf" />
      <path d="M62 146 Q84 172 106 146 L112 152 Q84 188 56 152Z" fill="#17101c" stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M60 144 Q62 158 84 166 Q106 158 108 144 Q84 160 60 144Z" fill={f(u, 'skf')} opacity=".0" />
      <g fill="#fff8ee" stroke="#a8967a" strokeWidth=".7">{Array.from({ length: 11 }, (_, i) => { const t = i / 10; const x = 66 + t * 36, y = 142 + Math.sin(t * Math.PI) * 18; return <circle key={i} cx={x} cy={y} r="2.3" />; })}</g>
      <path d="M62 150 L48 178 L40 206 M106 150 L120 178 L128 206" fill="none" stroke="#3a2a48" strokeWidth="1.4" opacity=".8" {...ln} />
      <path d="M58 56 Q56 82 62 104 Q56 88 54 74Z M110 56 Q112 82 106 104 Q112 88 114 74Z" fill="#2c140e" />
      <Face u={u} skin="skf" eyes="closed" mouth="shush" lashes brow="#2c140e" lip="#c0123a" browW={2} />
      <circle cx="98" cy="98" r="1.2" fill="#2a1409" />
      <g>
        <path d="M60 94 L58 106" stroke="#d9a21f" strokeWidth="1.2" {...ln} /><circle cx="58" cy="109" r="3.2" fill={f(u, 'au')} stroke={K.ink} strokeWidth=".8" />
        <path d="M108 94 L110 106" stroke="#d9a21f" strokeWidth="1.2" {...ln} /><circle cx="110" cy="109" r="3.2" fill={f(u, 'au')} stroke={K.ink} strokeWidth=".8" />
      </g>
      <path d="M58 58 C58 38 74 28 90 32 C106 36 112 48 110 62 C106 46 96 40 86 42 C74 44 66 50 62 66Z" fill={f(u, 'lh')} stroke={K.ink} strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M70 40 Q84 32 100 40 M66 50 Q76 42 90 42" fill="none" stroke="#c07a60" strokeWidth="1.3" opacity=".6" {...ln} />
      <path d="M44 90 Q42 130 46 170 M124 90 Q126 130 122 170 M52 120 Q50 160 54 196 M116 120 Q118 160 114 196" fill="none" stroke="#a8604a" strokeWidth="1.2" opacity=".45" {...ln} />
      <g transform="translate(106 50)">
        <path d="M0 0 Q-8 -8 -2 -13 Q4 -17 9 -11 Q15 -8 11 -1 Q7 5 1 3Z" fill={c} stroke={K.ink} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M2 -5 Q6 -9 9 -4 M-1 -8 Q3 -10 6 -7" fill="none" stroke="#a02a64" strokeWidth="1" {...ln} /><path d="M10 2 Q16 6 18 12 Q10 10 8 3Z M-4 3 Q-10 8 -9 13 Q-2 9 0 3Z" fill="#2a6a3a" stroke={K.ink} strokeWidth=".9" strokeLinejoin="round" />
      </g>
      <g>
        <path d="M80 128 Q76 136 80 152 L96 158 Q108 152 108 140 Q108 130 100 126Z" fill={f(u, 'skf')} stroke={K.ink} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M80 103 Q80 99 84 99 Q87.6 99 87.6 103 L88 128 L80 128Z" fill={f(u, 'skf')} stroke={K.ink} strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M82 105 L82.4 126" stroke="#fff" strokeWidth="1.4" opacity=".5" {...ln} />
        <path d="M84 101 Q85.6 99.6 86.6 101 L86.4 105 Q85 106 84 105Z" fill="#c0123a" opacity=".85" />
        <path d="M88 126 Q96 124 100 126 M88 134 Q98 132 106 136 M90 142 Q98 142 104 146" fill="none" stroke="#9a5a3a" strokeWidth="1.1" opacity=".7" {...ln} />
        <path d="M96 156 L100 206 L74 206 Q76 176 80 150Z" fill="#17101c" stroke={K.ink} strokeWidth="1.6" opacity="0" />
      </g>
    </g>
  );
}

export function Portrait({ role, u, c }: { role: MfnRole } & Pp): ReactElement {
  const p = { u, c };
  switch (role) {
    case 'citizen': return <Citizen {...p} />;
    case 'mafia': return <Mafia {...p} />;
    case 'don': return <Don {...p} />;
    case 'police': return <Police {...p} />;
    case 'doctor': return <Doctor {...p} />;
    case 'spy': return <Spy {...p} />;
    case 'serial': return <Serial {...p} />;
    case 'bulletproof': return <Bulletproof {...p} />;
    case 'cult': return <Cult {...p} />;
    case 'cultist': return <Cult {...p} cultist />;
    case 'lady': return <Lady {...p} />;
    default: return <Citizen {...p} />;
  }
}

/** The "unknown" bust: a dark shape with a question mark. */
export function Unknown({ u }: { u: string }) {
  return (
    <g>
      <path d="M2 208 L2 178 Q4 158 38 150 L66 142 L102 142 L130 150 Q164 158 166 178 L166 208Z" fill="#2a1c12" stroke={K.ink} strokeWidth="2" strokeLinejoin="round" />
      <path d="M69 100 Q69 128 62 150 L106 150 Q99 128 99 100Z" fill="#2a1c12" />
      <path d="M58 70 C58 50 68 41 84 41 C100 41 110 50 110 70 C110 82 108 94 102 105 C97 114 91 121 84 121 C77 121 71 114 66 105 C60 94 58 82 58 70Z" fill="#2a1c12" stroke={K.ink} strokeWidth="1.6" />
      <path d="M62 62 C63 54 68 48 74 45 C68 52 66 60 66 70" fill="none" stroke="#7a5a3a" strokeWidth="1.6" opacity=".6" {...ln} />
      <text x="84" y="104" textAnchor="middle" fontSize="64" fontWeight="900" fill="#f4e7c3" stroke={K.ink} strokeWidth="1.6" style={{ fontFamily: 'Georgia, serif' }} opacity=".92">?</text>
      <rect width="0" height="0" fill={f(u, 'au')} />
    </g>
  );
}
