import { useEffect, useId, useMemo, useState, type CSSProperties, type ReactNode } from 'react';

/**
 * მაფიის ღამე — the scenes. The night is layered vector art: a gradient sky, stars, a big moon with a halo and craters, drifting clouds, a far city and a
 * gothic castle on a hill, mist, a lamp post with a fedora figure and a few falling rose petals. Only `transform` and `opacity` ever animate (each moving
 * layer is its own element, so the compositor does the work); everything stops while the page is hidden and under prefers-reduced-motion.
 */

export type SceneTone = 'calm' | 'mafia' | 'police';
type Tone = { sky: string[]; halo: string; moon: string[]; far: string; mid: string; castle: string; near: string; win: string; mist: string; rim: string; tint: string; star: string };
const TONES: Record<SceneTone, Tone> = {
  calm: { sky: ['#04051a', '#0b0f34', '#1c1f5a', '#352f6e'], halo: '#cdd4ff', moon: ['#fffdea', '#f6ecc0', '#cdb978'], far: '#14173f', mid: '#0c0e2b', castle: '#07081c', near: '#04050e', win: '#ffd27a', mist: '#a79fe0', rim: '#8e96e8', tint: 'rgba(0,0,0,0)', star: '#ffffff' },
  mafia: { sky: ['#12030a', '#2a0a18', '#521227', '#74202e'], halo: '#ff9d8c', moon: ['#fff1e2', '#ffc9a8', '#d98370'], far: '#2a0b19', mid: '#1b0610', castle: '#12040a', near: '#090205', win: '#ff7d4a', mist: '#e0707a', rim: '#ff7d8c', tint: 'rgba(130,0,24,.16)', star: '#ffd8d0' },
  police: { sky: ['#030a1e', '#07173a', '#0d2f68', '#1b4e90'], halo: '#bfe0ff', moon: ['#f2f9ff', '#cfe6ff', '#8fb4e0'], far: '#0a1a44', mid: '#06112f', castle: '#040a1e', near: '#02050e', win: '#a8d8ff', mist: '#7aa8e8', rim: '#7ab0ff', tint: 'rgba(0,50,140,.14)', star: '#e0f0ff' },
};

function rng(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/** A city skyline as one path (flat, gabled, spired, domed and crenellated roofs) plus the spots for a few lit windows. */
function skyline(seed: number, base: number, x0: number, x1: number, hmin: number, hmax: number, winP: number) {
  const r = rng(seed);
  let x = x0, d = `M${x0} ${base + 40} L${x0} ${base - hmin}`;
  const wins: [number, number][] = [];
  while (x < x1) {
    const w = 14 + r() * 26, h = hmin + r() * (hmax - hmin), y = base - h, t = r();
    d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
    if (t < 0.17) d += ` L${(x + w * 0.42).toFixed(1)} ${y.toFixed(1)} L${(x + w * 0.5).toFixed(1)} ${(y - h * 0.8).toFixed(1)} L${(x + w * 0.58).toFixed(1)} ${y.toFixed(1)} L${(x + w).toFixed(1)} ${y.toFixed(1)}`;
    else if (t < 0.3) d += ` L${(x + w / 2).toFixed(1)} ${(y - 10).toFixed(1)} L${(x + w).toFixed(1)} ${y.toFixed(1)}`;
    else if (t < 0.42) d += ` Q${(x + w / 2).toFixed(1)} ${(y - 22).toFixed(1)} ${(x + w).toFixed(1)} ${y.toFixed(1)}`;
    else if (t < 0.58) { const n = 4; for (let i = 0; i < n; i++) d += ` L${(x + (w * (i + 0.5)) / n).toFixed(1)} ${(y - 4).toFixed(1)} L${(x + (w * (i + 0.5)) / n).toFixed(1)} ${y.toFixed(1)} L${(x + (w * (i + 1)) / n).toFixed(1)} ${y.toFixed(1)}`; }
    else d += ` L${(x + w).toFixed(1)} ${y.toFixed(1)}`;
    if (r() < winP && h > 24) wins.push([x + w * (0.25 + r() * 0.4), y + 8 + r() * (h - 20)]);
    x += w;
  }
  d += ` L${x1} ${base - hmin} L${x1} ${base + 40}Z`;
  return { d, wins };
}

function pines(seed: number, pts: [number, number][], rr = 1) {
  const r = rng(seed);
  let d = '';
  for (const [x, y] of pts) { const h = (22 + r() * 22) * rr, w = h * 0.34; d += `M${x} ${y} L${x - w} ${y} L${x - w * 0.55} ${y - h * 0.38} L${x - w * 0.8} ${y - h * 0.38} L${x - w * 0.3} ${y - h * 0.72} L${x - w * 0.5} ${y - h * 0.72} L${x} ${y - h} L${x + w * 0.5} ${y - h * 0.72} L${x + w * 0.3} ${y - h * 0.72} L${x + w * 0.8} ${y - h * 0.38} L${x + w * 0.55} ${y - h * 0.38} L${x + w} ${y}Z `; }
  return d;
}

/** A cumulus: a lit copy (up and right, towards the moon) under the body, all solid so the group's opacity composites as one. */
function Cloud({ x, y, w, seed, body, lit }: { x: number; y: number; w: number; seed: number; body: string; lit: string }) {
  const r = rng(seed), n = Math.max(3, Math.round(w / 24));
  const puffs = Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1), mid = 1 - Math.abs(t - 0.5) * 1.5;
    const ry = 9 + r() * 10 * mid + 8 * mid, rx = 13 + r() * 9 + 5 * mid;
    return [x + w * (0.1 + 0.8 * t), y + 12 - ry * 0.55, rx, ry] as const;
  });
  return (
    <g>
      <g fill={lit}><ellipse cx={x + w / 2 + 2} cy={y + 8} rx={w / 2} ry="10" />{puffs.map(([cx, cy, rx, ry], i) => <ellipse key={i} cx={cx + 3} cy={cy - 3.4} rx={rx} ry={ry} />)}</g>
      <g fill={body}><ellipse cx={x + w / 2} cy={y + 12} rx={w / 2} ry="9" />{puffs.map(([cx, cy, rx, ry], i) => <ellipse key={i} cx={cx} cy={cy} rx={rx} ry={ry} />)}</g>
    </g>
  );
}

const STARS = (() => { const r = rng(99); return Array.from({ length: 46 }, () => [r() * 390, r() * 430, 0.5 + r() * 1.1, 0.35 + r() * 0.55] as const); })();
const TWINKLE = [
  [[40, 60], [190, 34], [330, 250], [96, 214], [262, 120]],
  [[120, 112], [348, 70], [22, 168], [220, 190], [300, 20]],
  [[70, 30], [160, 160], [372, 150], [246, 70], [12, 262]],
] as const;
const DUR = [3.6, 4.8, 6.2];

const bat = 'M0 0 Q-5 -5 -11 -2 Q-8 0 -9 4 Q-5 1 -2 3 L0 6 L2 3 Q5 1 9 4 Q8 0 11 -2 Q5 -5 0 0Z';

/** Whether the tab is hidden (so every animation can pause). */
function useHidden(): boolean {
  const [h, setH] = useState(() => (typeof document !== 'undefined' ? document.hidden : false));
  useEffect(() => { const f = () => setH(document.hidden); document.addEventListener('visibilitychange', f); return () => document.removeEventListener('visibilitychange', f); }, []);
  return h;
}

const layer: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };
const Svg = ({ children, vb = '0 0 390 844', style }: { children: ReactNode; vb?: string; style?: CSSProperties }) => (
  <svg aria-hidden viewBox={vb} preserveAspectRatio="xMidYMax slice" style={{ ...layer, ...style }}>{children}</svg>
);
/** A layer that slides sideways forever: two copies of one 390-wide tile in a 200% wide box, moved by transform only. */
function Drift({ dur, rev, top, height, children, o = 1 }: { dur: number; rev?: boolean; top: string; height: string; children: ReactNode; o?: number }) {
  return (
    <div className="mfn-anim" style={{ position: 'absolute', left: 0, top, height, width: '200%', opacity: o, animation: `${rev ? 'mfnDriftR' : 'mfnDrift'} ${dur}s linear infinite`, willChange: 'transform' }}>
      <svg aria-hidden viewBox="0 0 780 300" preserveAspectRatio="xMinYMid slice" style={{ width: '100%', height: '100%', display: 'block' }}>{children}</svg>
    </div>
  );
}

const PETALS = [[8, 13, 0], [22, 17, 5], [37, 12, 9], [51, 16, 2], [66, 14, 11], [79, 18, 7], [91, 12, 4]] as const;

/** The night behind the action sheet. `tone` tints it: calm indigo, the mafia's red, the police's blue. */
export function NightScene({ tone = 'calm' }: { tone?: SceneTone }) {
  const T = TONES[tone];
  const u = useId().replace(/[^a-zA-Z0-9]/g, '');
  const hidden = useHidden();
  const far = useMemo(() => skyline(5, 636, -10, 400, 40, 104, 0.5), []);
  const far2 = useMemo(() => skyline(17, 618, -10, 400, 30, 70, 0.3), []);
  const trees = useMemo(() => pines(3, [[14, 706], [40, 716], [66, 704], [300, 690], [326, 698], [352, 688], [378, 702], [262, 704]]), []);
  const treesB = useMemo(() => pines(8, [[262, 622], [286, 630], [312, 640], [350, 626], [8, 650], [34, 646]], 0.8), []);
  const stripes = (T.mist);
  const clouds: [number, number, number, number][] = [[20, 70, 170, 2], [230, 40, 120, 4], [70, 160, 200, 9], [290, 140, 90, 13], [0, 224, 140, 21]];
  const clouds2: [number, number, number, number][] = [[110, 50, 230, 31], [10, 150, 130, 37], [300, 120, 180, 41]];
  return (
    <div className={`mfn-scene${hidden ? ' mfn-paused' : ''}`} aria-hidden data-testid="mfn-night-scene" data-tone={tone} style={{ position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 0, pointerEvents: 'none', background: T.sky[0] }}>
      <Svg>
        <defs>
          <linearGradient id={u + 'sky'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={T.sky[0]} /><stop offset=".38" stopColor={T.sky[1]} /><stop offset=".68" stopColor={T.sky[2]} /><stop offset="1" stopColor={T.sky[3]} /></linearGradient>
        </defs>
        <rect width="390" height="844" fill={`url(#${u}sky)`} />
        <g fill={T.star}>{STARS.map(([x, y, r, o], i) => <circle key={i} cx={x} cy={y} r={r} opacity={o} />)}</g>
      </Svg>
      {TWINKLE.map((g, k) => (
        <Svg key={k} style={{ animation: `mfnTwinkle ${DUR[k]}s ease-in-out ${k * 1.1}s infinite` }}>
          <g fill={T.star} className="mfn-anim">{g.map(([x, y], i) => <g key={i} transform={`translate(${x} ${y})`}><circle r="1.5" /><path d="M0 -6 L.9 -.9 L6 0 L.9 .9 L0 6 L-.9 .9 L-6 0 L-.9 -.9Z" opacity=".85" /></g>)}</g>
        </Svg>
      ))}
      <Svg>
        <defs>
          <radialGradient id={u + 'h1'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={T.halo} stopOpacity=".5" /><stop offset=".35" stopColor={T.halo} stopOpacity=".2" /><stop offset="1" stopColor={T.halo} stopOpacity="0" /></radialGradient>
          <radialGradient id={u + 'mn'} cx=".38" cy=".34" r=".85"><stop offset="0" stopColor={T.moon[0]} /><stop offset=".62" stopColor={T.moon[1]} /><stop offset="1" stopColor={T.moon[2]} /></radialGradient>
        </defs>
        <g className="mfn-anim" style={{ animation: 'mfnBreathe 8s ease-in-out infinite' }}>
          <circle cx="292" cy="150" r="230" fill={`url(#${u}h1)`} /><circle cx="292" cy="150" r="120" fill={`url(#${u}h1)`} />
        </g>
        <circle cx="292" cy="150" r="50" fill={`url(#${u}mn)`} />
        <g fill={T.moon[2]} opacity=".5"><circle cx="276" cy="136" r="9" /><circle cx="303" cy="168" r="12" /><circle cx="312" cy="134" r="5.6" /><circle cx="282" cy="171" r="4.4" /><circle cx="326" cy="156" r="3.4" /><circle cx="268" cy="158" r="3" /></g>
        <g fill="none" stroke="#fff" strokeWidth="1" opacity=".35"><path d="M268 133 Q276 127 284 131" /><path d="M296 163 Q304 158 311 162" /><path d="M308 131 Q312 129 316 132" /></g>
        <path d="M292 100 A50 50 0 0 0 292 200 A62 50 0 0 1 292 100Z" fill="#fff" opacity=".12" />
        <path d="M258 132 A50 50 0 0 1 320 104" fill="none" stroke="#fff" strokeWidth="1.4" opacity=".5" />
      </Svg>
      <Drift dur={170} top="3%" height="26%" o={0.5}>
        {[0, 390].map(dx => <g key={dx} transform={`translate(${dx} 0)`}>{clouds.map(([x, y, w, sd], i) => <Cloud key={i} x={x} y={y} w={w} seed={sd} body={T.sky[2]} lit={T.halo} />)}</g>)}
      </Drift>
      <Svg>
        <defs>
          <linearGradient id={u + 'fr'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={T.far} /><stop offset="1" stopColor={T.mid} /></linearGradient>
          <radialGradient id={u + 'wg'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={T.win} stopOpacity=".6" /><stop offset="1" stopColor={T.win} stopOpacity="0" /></radialGradient>
        </defs>
        <path d={far2.d} fill={T.far} opacity=".7" />
        <path d={far.d} fill={`url(#${u}fr)`} />
        <path d={far.d} fill="none" stroke={T.rim} strokeWidth=".8" opacity=".22" />
        <g fill={T.win}>{far.wins.map(([x, y], i) => <rect key={i} x={x} y={y} width="2" height="3.4" rx=".8" opacity=".9" className={i % 5 === 0 ? 'mfn-anim' : undefined} style={i % 5 === 0 ? { animation: `mfnTwinkle ${5 + i * 0.3}s ease-in-out infinite` } : undefined} />)}{far2.wins.map(([x, y], i) => <rect key={'b' + i} x={x} y={y} width="1.6" height="2.6" rx=".6" opacity=".55" />)}</g>
      </Svg>
      <Drift dur={110} rev top="19%" height="24%" o={0.7}>
        {[0, 390].map(dx => <g key={dx} transform={`translate(${dx} 0)`}>{clouds2.map(([x, y, w, sd], i) => <Cloud key={i} x={x} y={y} w={w} seed={sd} body={T.sky[1]} lit={T.sky[3]} />)}</g>)}
      </Drift>
      <Svg>
        <path d="M-10 652 Q60 640 120 614 Q180 598 240 614 Q310 636 400 618 V844 H-10Z" fill={T.mid} />
        <path d="M-10 652 Q60 640 120 614 Q180 598 240 614 Q310 636 400 618" fill="none" stroke={T.rim} strokeWidth="1.2" opacity=".3" />
        <path d={treesB} fill={T.castle} />
        <g transform="translate(86 446)">
          <g fill={T.castle} stroke={T.castle} strokeWidth="1" strokeLinejoin="round">
            <rect x="36" y="78" width="112" height="90" />
            <rect x="22" y="46" width="30" height="122" /><path d="M18 46 L37 4 L56 46Z" />
            <rect x="132" y="56" width="30" height="112" /><path d="M128 56 L147 14 L166 56Z" />
            <rect x="74" y="38" width="38" height="52" /><path d="M70 38 L93 -8 L116 38Z" />
            <path d="M93 -8 V-22" strokeWidth="1.6" /><path d="M93 -22 L104 -18 L93 -14Z" />
            <path d="M36 78 h6 v-6 h8 v6 h8 v-6 h8 v6 h8 v-6 h8 v6 h8 v-6 h8 v6 h8 v-6 h8 v6 h8 v-6 h8 v6" />
            <rect x="0" y="120" width="26" height="48" /><path d="M-4 120 L13 90 L30 120Z" />
            <rect x="158" y="100" width="22" height="68" /><path d="M154 100 L169 70 L184 100Z" />
          </g>
          <g fill={T.win}>
            <path d="M33 74 q4 -9 8 0 v9 h-8z" /><path d="M143 84 q4 -9 8 0 v9 h-8z" /><path d="M89 56 q4 -9 8 0 v9 h-8z" opacity=".95" /><path d="M7 128 q3 -7 6 0 v8 h-6z" opacity=".8" /><path d="M165 112 q3 -7 6 0 v8 h-6z" opacity=".7" />
            <rect x="60" y="112" width="5" height="9" rx="2.5" opacity=".7" /><rect x="116" y="104" width="5" height="9" rx="2.5" /><rect x="88" y="130" width="8" height="16" rx="4" opacity=".55" />
          </g>
          <circle cx="93" cy="63" r="30" fill={`url(#${u}wg)`} opacity=".5" />
          <g fill="none" stroke={T.rim} strokeWidth="1.2" opacity=".5" strokeLinecap="round"><path d="M56 46 L56 168 M166 56 L166 168 M116 38 L116 78 M184 100 L184 168 M148 80 L148 168" /><path d="M93 -8 L116 38 M147 14 L166 56 M37 4 L56 46" /></g>
        </g>
        <g>{[[16, 640, 50], [330, 620, 60]].map(([x, y, n], i) => <path key={i} d={`M${x} ${y} h${n} v-1 h-${n}z`} fill="none" />)}</g>
        <path d="M-10 712 Q90 668 190 692 Q280 710 400 676 V844 H-10Z" fill={T.near} />
        <path d={trees} fill={T.near} />
        <path d="M-10 712 Q90 668 190 692 Q280 710 400 676" fill="none" stroke={T.rim} strokeWidth="1" opacity=".22" />
      </Svg>
      <Drift dur={90} top="64%" height="24%" o={0.5}>
        <defs><radialGradient id={u + 'ms'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={stripes} stopOpacity=".5" /><stop offset="1" stopColor={stripes} stopOpacity="0" /></radialGradient></defs>
        {[0, 390].map(dx => <g key={dx} transform={`translate(${dx} 0)`} fill={`url(#${u}ms)`}><ellipse cx="60" cy="170" rx="150" ry="34" /><ellipse cx="260" cy="200" rx="170" ry="30" /><ellipse cx="370" cy="150" rx="90" ry="22" /></g>)}
      </Drift>
      <Svg>
        <defs>
          <radialGradient id={u + 'lg'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={T.win} stopOpacity=".7" /><stop offset=".4" stopColor={T.win} stopOpacity=".22" /><stop offset="1" stopColor={T.win} stopOpacity="0" /></radialGradient>
          <linearGradient id={u + 'cn'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={T.win} stopOpacity=".34" /><stop offset="1" stopColor={T.win} stopOpacity="0" /></linearGradient>
        </defs>
        <path d="M0 800 Q100 776 200 790 T390 784 V844 H0Z" fill="#020208" />
        <g fill="#020208" stroke="#020208" strokeLinejoin="round">
          <path d="M70 800 L70 662" strokeWidth="4.4" /><rect x="62" y="784" width="16" height="16" rx="2" /><rect x="65" y="770" width="10" height="16" rx="2" /><rect x="66.4" y="660" width="7.2" height="6" />
          <path d="M70 668 Q70 650 90 650" fill="none" strokeWidth="3" /><path d="M58 652 L82 652 L78 632 L62 632Z M60 632 L70 620 L80 632Z" />
        </g>
        <path d="M62 636 L78 636 L76 650 L64 650Z" fill={T.win} /><path d="M66 638 v10 M72 638 v10" stroke="#020208" strokeWidth=".8" />
        <circle cx="70" cy="643" r="64" fill={`url(#${u}lg)`} />
        <path d="M64 650 L40 800 L112 800 L76 650Z" fill={`url(#${u}cn)`} />
        <g transform="translate(132 806) scale(1.22) translate(-132 -806)">
          <path d="M104 806 Q104 744 112 722 Q120 712 132 712 Q144 712 152 722 Q162 744 162 806Z" fill="#020208" />
          <path d="M112 726 Q106 748 106 800" fill="none" stroke={T.win} strokeWidth="1.6" opacity=".7" strokeLinecap="round" />
          <path d="M120 716 Q132 722 144 716" fill="none" stroke={T.win} strokeWidth="1" opacity=".35" />
          <path d="M124 722 L132 748 L140 722 L136 716 L128 716Z" fill="#0a0a14" />
          <ellipse cx="132" cy="706" rx="9.4" ry="10.6" fill="#020208" />
          <path d="M111 702 Q111 684 132 683 Q153 684 153 702 L148 701 Q132 706 116 701Z" fill="#020208" />
          <ellipse cx="132" cy="699" rx="29" ry="5.4" fill="#020208" /><path d="M118 692 Q132 697 146 692" fill="none" stroke={T.win} strokeWidth="1.6" opacity=".55" />
          <path d="M104 699 Q108 697 118 698" fill="none" stroke={T.win} strokeWidth="1.2" opacity=".6" strokeLinecap="round" />
          <circle cx="146" cy="712" r="1.6" fill="#ff7a2a" /><path d="M147 709 q4 -6 0 -12 q-3 -5 1 -10" fill="none" stroke="#fff" strokeWidth="1.2" opacity=".28" strokeLinecap="round" />
        </g>
        <g stroke="#020208" strokeWidth="2.4" fill="none" strokeLinecap="round"><path d="M0 806 H390 M12 806 V776 M52 806 V780 M200 806 V780 M244 806 V776 M290 806 V780 M340 806 V776 M384 806 V780" /></g>
        <g fill="#020208"><path d="M12 776 l-3 -6 h6z M52 780 l-3 -6 h6z M200 780 l-3 -6 h6z M244 776 l-3 -6 h6z M290 780 l-3 -6 h6z M340 776 l-3 -6 h6z M384 780 l-3 -6 h6z" /></g>
      </Svg>
      <div className="mfn-anim" style={{ position: 'absolute', left: 0, top: '38%', width: 0, height: 0, animation: 'mfnBat 26s linear infinite', willChange: 'transform' }}><svg width="26" height="14" viewBox="-12 -6 24 14" style={{ position: 'absolute' }}><path d={bat} fill="#050510" /></svg></div>
      <div className="mfn-anim" style={{ position: 'absolute', left: 0, top: '46%', width: 0, height: 0, animation: 'mfnBat 34s linear 9s infinite', willChange: 'transform' }}><svg width="20" height="11" viewBox="-12 -6 24 14" style={{ position: 'absolute' }}><path d={bat} fill="#050510" /></svg></div>
      {PETALS.map(([x, d, delay], i) => (
        <div key={i} className="mfn-anim" style={{ position: 'absolute', left: `${x}%`, top: 0, width: 12, height: 12, animation: `mfnPetal ${d}s linear ${-delay}s infinite`, willChange: 'transform, opacity', opacity: 0 }}>
          <svg width="12" height="12" viewBox="-6 -6 12 12" aria-hidden><path d="M0 -5.4 Q5.6 -2 3 4.2 Q0 6 -3 4.2 Q-5.6 -2 0 -5.4Z" fill="#a31232" /><path d="M0 -4 Q3 -1 1.4 3" fill="none" stroke="#e0485c" strokeWidth=".9" strokeLinecap="round" /></svg>
        </div>
      ))}
      <div style={{ ...layer, background: `radial-gradient(120% 80% at 50% 38%, transparent 40%, rgba(0,0,0,.55) 100%), linear-gradient(180deg, rgba(0,0,0,.35), transparent 22%, transparent 70%, rgba(0,0,0,.4)), ${T.tint}` }} />
    </div>
  );
}

/** Dusk behind the day: a plum-to-amber sky and two rows of rooftops. Static and cheap. */
export function DayScene() {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '');
  const a = useMemo(() => skyline(23, 300, -10, 400, 50, 150, 0.5), []);
  const b = useMemo(() => skyline(41, 290, -10, 400, 40, 100, 0.3), []);
  return (
    <div aria-hidden data-testid="mfn-day-scene" style={{ position: 'absolute', inset: 0, overflow: 'hidden', zIndex: 0, pointerEvents: 'none', background: 'linear-gradient(180deg,#0b0d24 0%,#161739 34%,#2c1f4a 58%,#5a2f55 78%,#8f4a52 100%)' }}>
      <svg viewBox="0 0 390 340" preserveAspectRatio="xMidYMax slice" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, width: '100%', height: '58%' }}>
        <defs>
          <radialGradient id={u + 's'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffb870" stopOpacity=".55" /><stop offset=".45" stopColor="#ff8a5a" stopOpacity=".22" /><stop offset="1" stopColor="#ff8a5a" stopOpacity="0" /></radialGradient>
          <linearGradient id={u + 'a'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1c1636" /><stop offset="1" stopColor="#0c0a1c" /></linearGradient>
        </defs>
        <circle cx="120" cy="250" r="170" fill={`url(#${u}s)`} />
        <path d={b.d} fill="#3a2446" opacity=".9" />
        <path d={a.d} fill={`url(#${u}a)`} />
        <path d={a.d} fill="none" stroke="#ff9a6a" strokeWidth=".8" opacity=".25" />
        <g fill="#ffc86b">{a.wins.map(([x, y], i) => <rect key={i} x={x} y={y} width="2" height="3.4" rx=".8" opacity=".85" />)}{b.wins.map(([x, y], i) => <rect key={'b' + i} x={x} y={y} width="1.6" height="2.6" rx=".6" opacity=".5" />)}</g>
        <g fill="#0c0a1c" opacity=".85"><path d="M60 120 q4 -3 8 0 q4 -3 8 0 q-4 1 -8 4 q-4 -3 -8 -4z" /><path d="M300 90 q3 -2 6 0 q3 -2 6 0 q-3 1 -6 3 q-3 -2 -6 -3z" /></g>
      </svg>
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(10,11,19,.15), rgba(10,11,19,.45))' }} />
    </div>
  );
}

/* ---- the gold frame around the speaker: a border-image from one hand-drawn 96 x 96 tile (corners 32 px, beaded edges) ---- */
const FRAME_SVG = (() => {
  const edge = `<rect x="0" y="0" width="32" height="32" fill="url(#g)"/><rect x="0" y="0" width="32" height="2" fill="#7a4e0a"/><rect x="0" y="29" width="32" height="3" fill="#4a2e06"/><rect x="0" y="27" width="32" height="1.4" fill="#fff3b0" opacity=".7"/><path d="M0 8 H32 M0 24 H32" stroke="#7a4e0a" stroke-width="1" opacity=".8"/><circle cx="16" cy="16" r="5.2" fill="url(#g)" stroke="#5a3a08" stroke-width="1.2"/><circle cx="14.6" cy="14.6" r="1.6" fill="#fff8d0"/><path d="M0 16 L4 12 L8 16 L4 20Z" fill="#7a1a2a" stroke="#5a3a08" stroke-width=".8"/><path d="M32 16 L28 12 L24 16 L28 20Z" fill="#7a1a2a" stroke="#5a3a08" stroke-width=".8"/>`;
  const corner = `<rect x="0" y="0" width="32" height="32" fill="url(#g)"/><path d="M0 0 H32 V3 H3 V32 H0Z" fill="#7a4e0a"/><path d="M29 29 H32 V32 H29Z" fill="#4a2e06"/><path d="M4 4 H28 V6 H6 V28 H4Z" fill="#fff3b0" opacity=".55"/><circle cx="16" cy="16" r="9.4" fill="url(#g)" stroke="#5a3a08" stroke-width="1.6"/><circle cx="16" cy="16" r="5.6" fill="url(#r)" stroke="#5a3a08" stroke-width="1"/><circle cx="14.2" cy="14.2" r="1.8" fill="#fff" opacity=".8"/><path d="M16 5 L18 9 M16 27 L14 23 M5 16 L9 14 M27 16 L23 18 M8 8 L11 11 M24 24 L21 21" stroke="#5a3a08" stroke-width="1.4" stroke-linecap="round"/><path d="M29 4 Q22 6 20 12 M4 29 Q6 22 12 20" fill="none" stroke="#5a3a08" stroke-width="1.2"/>`;
  const rot = (a: number, inner: string, x: number, y: number) => `<g transform="translate(${x} ${y})"><g transform="rotate(${a} 16 16)">${inner}</g></g>`;
  return `<svg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#fff0a8'/><stop offset='.5' stop-color='#e8b923'/><stop offset='1' stop-color='#9a6a10'/></linearGradient><radialGradient id='r' cx='.4' cy='.35' r='.8'><stop offset='0' stop-color='#ff8a9a'/><stop offset='.5' stop-color='#c4263e'/><stop offset='1' stop-color='#5a0a1a'/></radialGradient></defs>`
    + rot(0, corner, 0, 0) + rot(90, corner, 64, 0) + rot(180, corner, 64, 64) + rot(270, corner, 0, 64)
    + rot(0, edge, 32, 0) + rot(90, edge, 64, 32) + rot(180, edge, 32, 64) + rot(270, edge, 0, 32) + `</svg>`;
})();
const FRAME_URL = `url("data:image/svg+xml,${encodeURIComponent(FRAME_SVG)}")`;

/** An ornamental gold frame (jewelled corners, beaded edges) around `children`. */
export function GoldFrame({ children, width = 14, inner = 'linear-gradient(180deg,#171a2e,#0d0f1c)', style, testId }: { children: ReactNode; width?: number; inner?: string; style?: CSSProperties; testId?: string }) {
  return (
    <div data-testid={testId} style={{ borderStyle: 'solid', borderWidth: width, borderImage: `${FRAME_URL} 32 / ${width}px round`, background: inner, boxShadow: '0 8px 26px rgba(0,0,0,.55)', ...style }}>{children}</div>
  );
}

export const SCENE_CSS = `
@keyframes mfnDrift { from { transform: translate3d(0,0,0) } to { transform: translate3d(-50%,0,0) } }
@keyframes mfnDriftR { from { transform: translate3d(-50%,0,0) } to { transform: translate3d(0,0,0) } }
@keyframes mfnTwinkle { 0%,100% { opacity: .15 } 50% { opacity: 1 } }
@keyframes mfnBreathe { 0%,100% { opacity: .78 } 50% { opacity: 1 } }
@keyframes mfnPetal { 0% { transform: translate3d(0,-24px,0) rotate(0deg); opacity: 0 } 8% { opacity: .9 } 50% { transform: translate3d(34px,52vh,0) rotate(200deg); opacity: .85 } 100% { transform: translate3d(-12px,104vh,0) rotate(420deg); opacity: 0 } }
@keyframes mfnBat { 0% { transform: translate3d(-40px,0,0) } 25% { transform: translate3d(25vw,-30px,0) } 50% { transform: translate3d(55vw,10px,0) } 75% { transform: translate3d(85vw,-24px,0) } 100% { transform: translate3d(112vw,6px,0) } }
@keyframes mfnFlip3d { 0% { transform: rotateY(180deg) scale(.9) } 55% { transform: rotateY(-9deg) scale(1.04) } 100% { transform: rotateY(0) scale(1) } }
.mfn-flip-in { animation: mfnFlip3d 1.05s cubic-bezier(.22,.8,.24,1) both }
.mfn-scene.mfn-paused .mfn-anim, .mfn-scene.mfn-paused [style*="animation"] { animation-play-state: paused !important }
@media (prefers-reduced-motion: reduce) {
  .mfn-scene .mfn-anim, .mfn-scene [style*="mfnTwinkle"] { animation: none !important }
  .mfn-flip-in { animation: none !important; transform: none !important }
}
`;
