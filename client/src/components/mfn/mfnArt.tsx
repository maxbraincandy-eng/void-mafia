import { useId, type CSSProperties } from 'react';
import type { MfnRole } from '@/types/mfn';
import { ROLE } from './mfnStrings';
import { Portrait, PortraitDefs, Backdrop, Unknown, K } from './mfnPortraits';

export { MfnIcon, RoleIcon } from './mfnIcons';

/**
 * მაფიის ღამე — the role cards. An aged parchment card (paper fibre + grain from SVG filters rasterised once as tiles, stains, foxing, a ragged edge
 * mask, an embossed double border) with an arched window holding the portrait and a ribbon with the role's name. `RoleArt` is the portrait alone.
 */

export type CardRole = MfnRole | 'back' | 'unknown';

const uri = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
/** Paper tiles: fractal grain and horizontal fibres. Rasterised once by the browser and tiled, so they cost nothing per card. */
const GRAIN = uri(`<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .36  0 0 0 0 .22  0 0 0 0 .08  0 0 0 .62 -.16'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`);
const FIBRE = uri(`<svg xmlns='http://www.w3.org/2000/svg' width='260' height='260'><filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.012 .42' numOctaves='2' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .45  0 0 0 0 .3  0 0 0 0 .12  0 0 0 .9 -.34'/></filter><rect width='100%' height='100%' filter='url(#f)'/></svg>`);
const BLOTCH = uri(`<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='b' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.012' numOctaves='3' seed='11' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .32  0 0 0 0 .1  0 0 0 1.5 -.55'/></filter><rect width='100%' height='100%' filter='url(#b)'/></svg>`);

/** A ragged card outline (200 x 272) with a couple of worn corners; seeded so it is the same everywhere. */
function ragged(): string {
  let s = 20240901;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const W = 200, H = 272, R = 11;
  const pts: string[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, amp: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.round(len / 7);
    for (let i = 1; i < n; i++) { const t = i / n, j = (rnd() - 0.5) * 2 * amp; pts.push(`L${(x0 + (x1 - x0) * t + nx * j).toFixed(1)} ${(y0 + (y1 - y0) * t + ny * j).toFixed(1)}`); }
  };
  const d: string[] = [`M${R + 1} 1.4`];
  edge(R + 1, 1.4, W - R, 1.2, 0, 1, 0.7); d.push(...pts.splice(0), `Q${W - 1} 1 ${W - 1.4} ${R + 1}`);
  edge(W - 1.4, R + 1, W - 1.2, H - R - 14, 1, 0, 0.7); d.push(...pts.splice(0));
  // worn bottom-right corner: a small bite
  d.push(`L${W - 1.6} ${H - 36} L${W - 5} ${H - 30} L${W - 3} ${H - 24} L${W - 8} ${H - 19} L${W - 6.5} ${H - 13} L${W - 12} ${H - 9} L${W - 18} ${H - 3.4} L${W - 26} ${H - 4.4}`);
  edge(W - 26, H - 4.4, R + 14, H - 1.4, 0, -1, 0.8); d.push(...pts.splice(0), `Q1.4 ${H - 1} 1.4 ${H - R - 1}`);
  edge(1.4, H - R - 1, 1.2, R + 22, -1, 0, 0.7); d.push(...pts.splice(0));
  // worn top-left corner
  d.push(`L2.4 ${R + 14} L5.2 ${R + 9} L3.6 ${R + 4} L8 ${R + 2.4} L10 2.6 L${R + 1} 1.4Z`);
  return d.join(' ');
}
const EDGE = ragged();
const MASK = uri(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 272' preserveAspectRatio='none'><path d='${EDGE}' fill='#000'/></svg>`);

const SPECKS: [number, number, number][] = [[24, 40, 1.1], [172, 30, 1.4], [158, 76, .9], [30, 120, 1.2], [176, 150, 1.0], [20, 190, 1.5], [182, 206, 1.1], [60, 252, 1.3], [140, 250, 1.0], [100, 8, 1.0], [10, 70, 1.3], [190, 110, .9], [44, 12, .8], [128, 262, 1.2], [8, 240, 1.0], [186, 256, .9]];
const WIN = 'M16 226 V64 Q16 18 62 18 H138 Q184 18 184 64 V226Z';

type CardProps = { role: CardRole; size?: number; dim?: boolean; mark?: string; style?: CSSProperties; rotate?: number; shadow?: boolean };

/** The role card on its own (no wrapper shadow handling for flips). `size` is the width in px. */
export function RoleCard({ role, size = 96, dim = false, mark, style, rotate = 0, shadow = true }: CardProps) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '') + '_';
  const h = Math.round(size * 1.36);
  const real = role !== 'back' && role !== 'unknown';
  const m = real ? ROLE[role] : null;
  const c = m ? m.color : '#e8b923';
  const rich = size >= 64;
  const name = role === 'back' ? '' : role === 'unknown' ? '?' : m!.name;
  const long = name.length > 9;
  const fs = long ? size * 0.086 : name.length > 6 ? size * 0.112 : size * 0.128;
  return (
    <div data-testid={`mfn-card-${role}`} title={name || undefined} style={{
      width: size, height: h, position: 'relative', flexShrink: 0, transform: rotate ? `rotate(${rotate}deg)` : undefined,
      filter: [shadow ? `drop-shadow(0 ${Math.max(1, size * 0.02)}px ${Math.max(2, size * 0.045)}px rgba(0,0,0,.55))` : '', dim ? 'grayscale(.75) brightness(.7)' : ''].filter(Boolean).join(' ') || undefined, ...style,
    }}>
      <div style={{
        position: 'absolute', inset: 0, WebkitMaskImage: MASK, maskImage: MASK, WebkitMaskSize: '100% 100%', maskSize: '100% 100%',
        backgroundColor: '#e8d29c',
        backgroundImage: role === 'back' ? 'none' : `${rich ? `${BLOTCH}, ` : ''}${FIBRE}, ${GRAIN}, radial-gradient(130% 100% at 30% 8%, #fbf0cf 0%, #efdba8 48%, #d8bd84 100%)`,
      }}>
        <svg viewBox="0 0 200 272" width="100%" height="100%" aria-hidden style={{ display: 'block', position: 'absolute', inset: 0 }}>
          <defs>
            <clipPath id={u + 'w'}><path d={WIN} /></clipPath>
            <linearGradient id={u + 'rb'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={c} /><stop offset="1" stopColor="#000" stopOpacity=".55" /></linearGradient>
            <linearGradient id={u + 'rt'} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#000" stopOpacity=".5" /><stop offset=".5" stopColor="#000" stopOpacity=".2" /><stop offset="1" stopColor="#000" stopOpacity=".5" /></linearGradient>
            <radialGradient id={u + 'st'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#8a5a1c" stopOpacity=".34" /><stop offset=".6" stopColor="#8a5a1c" stopOpacity=".14" /><stop offset="1" stopColor="#8a5a1c" stopOpacity="0" /></radialGradient>
            <linearGradient id={u + 'bk'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#34205e" /><stop offset=".55" stopColor="#1a1040" /><stop offset="1" stopColor="#0a0620" /></linearGradient>
            <linearGradient id={u + 'au'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b0" /><stop offset=".5" stopColor="#e8b923" /><stop offset="1" stopColor="#8a5a0a" /></linearGradient>
            <pattern id={u + 'lt'} width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0 H20 M0 0 V20" stroke="#e8b923" strokeWidth=".8" opacity=".38" /><circle cx="10" cy="10" r="1.6" fill="#e8b923" opacity=".5" /></pattern>
            <PortraitDefs u={u} c={c} />
          </defs>
          {role === 'back' ? <CardBack u={u} /> : (
            <>
              {rich && (
                <g>
                  <ellipse cx="156" cy="46" rx="44" ry="30" fill={f(u, 'st')} /><ellipse cx="34" cy="232" rx="40" ry="26" fill={f(u, 'st')} />
                  <circle cx="44" cy="244" r="14" fill="none" stroke="#7a4a14" strokeWidth="2.4" opacity=".16" /><circle cx="44.6" cy="244.4" r="12.6" fill="none" stroke="#7a4a14" strokeWidth=".9" opacity=".2" />
                  <path d="M0 136 L200 130" stroke="#7a5a2a" strokeWidth=".9" opacity=".12" /><path d="M100 0 L96 272" stroke="#fff" strokeWidth="1.2" opacity=".08" />
                </g>
              )}
              <path d={EDGE} fill="none" stroke="#6b4416" strokeWidth="18" opacity=".14" /><path d={EDGE} fill="none" stroke="#6b4416" strokeWidth="9" opacity=".2" /><path d={EDGE} fill="none" stroke="#5a3a10" strokeWidth="3.4" opacity=".4" />
              {rich && <g fill="#8a4a10" opacity=".4">{SPECKS.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={r} />)}</g>}
              <rect x="7.5" y="7.5" width="185" height="257" rx="9" fill="none" stroke="#4a2e0e" strokeWidth="2.2" />
              <rect x="8.9" y="8.9" width="182.2" height="254.2" rx="8" fill="none" stroke="#fff6d8" strokeWidth="1" opacity=".75" />
              <rect x="12" y="12" width="176" height="248" rx="6" fill="none" stroke="#b8892a" strokeWidth="1.1" />
              <rect x="13.2" y="13.2" width="173.6" height="245.6" rx="5" fill="none" stroke="#fff" strokeWidth=".6" opacity=".5" />
              {rich && [[14, 14, 1, 1], [186, 14, -1, 1], [14, 258, 1, -1], [186, 258, -1, -1]].map(([x, y, sx, sy], i) => (
                <path key={i} transform={`translate(${x} ${y}) scale(${sx} ${sy})`} d="M0 8 Q0 0 8 0 M2.4 11 Q2.4 2.4 11 2.4 M1 1 L5 5" fill="none" stroke="#9a6a1a" strokeWidth="1.2" strokeLinecap="round" />
              ))}
              <g clipPath={`url(#${u}w)`}>
                <g transform="translate(16 18)">
                  <Backdrop u={u} c={c} />
                  <g transform="translate(84 206) scale(1.04) translate(-84 -206)">{real ? <Portrait role={role} u={u} c={c} /> : <Unknown u={u} />}</g>
                </g>
                <rect x="16" y="18" width="168" height="208" fill={f(u, 'vg')} />
                <path d={WIN} fill="none" stroke="#2a1404" strokeWidth="14" opacity=".28" />
              </g>
              <path d={WIN} fill="none" stroke="#2a1404" strokeWidth="5" strokeLinejoin="round" />
              <path d={WIN} fill="none" stroke={f(u, 'au')} strokeWidth="2.4" strokeLinejoin="round" />
              <path d={WIN} fill="none" stroke="#2a1404" strokeWidth=".8" strokeLinejoin="round" />
              <path d="M24 70 Q24 26 62 26" fill="none" stroke="#fff" strokeWidth="1.2" opacity=".35" strokeLinecap="round" />
              <g>
                <path d="M7 232 L30 232 L30 266 L7 266 L15 249Z" fill={c} stroke="#2a1404" strokeWidth="1.5" strokeLinejoin="round" /><path d="M7 232 L30 232 L30 266 L7 266 L15 249Z" fill={f(u, 'rt')} />
                <path d="M193 232 L170 232 L170 266 L193 266 L185 249Z" fill={c} stroke="#2a1404" strokeWidth="1.5" strokeLinejoin="round" /><path d="M193 232 L170 232 L170 266 L193 266 L185 249Z" fill={f(u, 'rt')} />
                <path d="M24 262 L32 268 L32 262Z M176 262 L168 268 L168 262Z" fill="#000" opacity=".55" />
                <path d="M22 224 Q100 219 178 224 L178 262 Q100 267 22 262Z" fill={f(u, 'rb')} stroke="#2a1404" strokeWidth="1.8" strokeLinejoin="round" />
                <path d="M22 224 Q100 219 178 224 L178 262 Q100 267 22 262Z" fill={c} opacity=".72" />
                <path d="M26 228 Q100 223.4 174 228" fill="none" stroke="#fff" strokeWidth="1" opacity=".5" strokeDasharray="3 2.4" />
                <path d="M26 258 Q100 262.6 174 258" fill="none" stroke="#fff" strokeWidth=".8" opacity=".3" strokeDasharray="3 2.4" />
                <path d="M22 225 Q100 220 178 225" fill="none" stroke="#fff" strokeWidth="1.2" opacity=".5" />
              </g>
              {role === 'unknown' && <circle cx="100" cy="243" r="0" />}
            </>
          )}
        </svg>
      </div>
      {role !== 'back' && size >= 50 && (
        <div className="font-display font-black" style={{
          position: 'absolute', left: '12%', right: '12%', top: `${(223 / 272) * 100}%`, height: `${(40 / 272) * 100}%`, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center',
          fontSize: Math.max(8, fs), lineHeight: 1.02, color: '#fff9e6', textShadow: '0 1px 0 #2a1404, 0 0 3px rgba(20,8,0,.85), 0 2px 3px rgba(0,0,0,.5)', letterSpacing: size > 120 ? 0.4 : 0, pointerEvents: 'none',
        }}>{name}</div>
      )}
      {mark && <span className="font-mono" style={{ position: 'absolute', top: 4, right: 4, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 9, fontSize: 10.5, color: '#2a1a0c', background: 'linear-gradient(180deg,#ffe27a,#e8b923)', border: '1.5px solid #7d5a26', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, boxShadow: '0 1px 3px rgba(0,0,0,.5)' }}>{mark}</span>}
    </div>
  );
}

const f = (u: string, n: string) => `url(#${u}${n})`;

/** The back of a card: a deep violet field with a gilded lattice, a moon medallion and a fedora. */
function CardBack({ u }: { u: string }) {
  return (
    <g>
      <path d={EDGE} fill={f(u, 'bk')} />
      <path d={EDGE} fill={f(u, 'lt')} />
      <path d={EDGE} fill="none" stroke="#000" strokeWidth="16" opacity=".35" />
      <rect x="9" y="9" width="182" height="254" rx="9" fill="none" stroke={f(u, 'au')} strokeWidth="2.6" />
      <rect x="14" y="14" width="172" height="244" rx="6" fill="none" stroke="#e8b923" strokeWidth=".9" opacity=".8" />
      <rect x="22" y="22" width="156" height="228" rx="5" fill="#120a30" opacity=".35" stroke="#e8b923" strokeWidth=".6" />
      <circle cx="100" cy="136" r="62" fill="#0c0626" stroke={f(u, 'au')} strokeWidth="3" />
      <circle cx="100" cy="136" r="55" fill="none" stroke="#e8b923" strokeWidth=".8" strokeDasharray="2 4" />
      <g stroke="#e8b923" strokeWidth="1.1" opacity=".8">{Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return <path key={i} d={`M${(100 + Math.cos(a) * 62).toFixed(1)} ${(136 + Math.sin(a) * 62).toFixed(1)} L${(100 + Math.cos(a) * 68).toFixed(1)} ${(136 + Math.sin(a) * 68).toFixed(1)}`} />; })}</g>
      <path d="M86 84 a30 30 0 1 0 26 44 a24 24 0 1 1 -26 -44z" fill="#fff0b0" opacity=".96" />
      <g fill="#fff0b0"><circle cx="124" cy="96" r="1.6" /><circle cx="136" cy="112" r="1.1" /><circle cx="118" cy="82" r="1" /><path d="M130 88 l1 3 3 1 -3 1 -1 3 -1 -3 -3 -1 3 -1z" /></g>
      <g transform="translate(0 12)">
        <path d="M76 148 C74 130 84 122 100 122 C116 122 126 130 124 148Z" fill="#06040f" stroke="#e8b923" strokeWidth="1.4" strokeLinejoin="round" />
        <path d="M92 123 Q96 132 92 140 M108 123 Q104 132 108 140" fill="none" stroke="#e8b923" strokeWidth=".8" opacity=".7" />
        <path d="M46 152 Q52 140 76 146 Q100 154 124 146 Q148 140 154 152 Q150 164 126 160 Q100 166 74 160 Q50 164 46 152Z" fill="#06040f" stroke="#e8b923" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M76 142 Q100 152 124 142 L124.6 150 Q100 160 75.4 150Z" fill="#c4263e" stroke="#e8b923" strokeWidth=".8" />
        <path d="M52 150 Q60 144 74 147" fill="none" stroke="#fff" strokeWidth="1" opacity=".3" />
      </g>
      {[[100, 40], [100, 232]].map(([x, y], i) => <path key={i} transform={`translate(${x} ${y})`} d="M0 -9 L5 0 L0 9 L-5 0Z" fill={f(u, 'au')} stroke="#2a1404" strokeWidth=".8" />)}
      {[[40, 40], [160, 40], [40, 232], [160, 232]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.4" fill={f(u, 'au')} stroke="#2a1404" strokeWidth=".7" />)}
    </g>
  );
}

/** The portrait alone, in a square (a tight bust crop) — for badges and small lists. */
export function RoleArt({ role, size = 80 }: { role: MfnRole; size?: number }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '') + '_';
  const c = ROLE[role].color;
  return (
    <svg width={size} height={size} viewBox="14 20 140 140" aria-hidden style={{ display: 'block', borderRadius: size * 0.18 }}>
      <PortraitDefs u={u} c={c} />
      <Backdrop u={u} c={c} />
      <Portrait role={role} u={u} c={c} />
    </svg>
  );
}

/** My card with a flip: the back turns to the front (transform only; no animation under reduced motion). */
export function FlipCard({ role, size = 180, delay = 0.15 }: { role: MfnRole; size?: number; delay?: number }) {
  const h = Math.round(size * 1.36);
  return (
    <div className="mfn-flip" style={{ width: size, height: h, perspective: size * 4, position: 'relative' }} data-testid="mfn-flipcard">
      <div className="mfn-flip-in" style={{ width: '100%', height: '100%', position: 'relative', transformStyle: 'preserve-3d', animationDelay: `${delay}s` }}>
        <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}><RoleCard role="back" size={size} shadow={false} /></div>
        <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}><RoleCard role={role} size={size} shadow={false} /></div>
      </div>
      <div aria-hidden style={{ position: 'absolute', left: '8%', right: '8%', bottom: -4, height: 14, borderRadius: '50%', background: 'rgba(0,0,0,.5)', zIndex: -1, transform: 'translateZ(-1px)' }} />
    </div>
  );
}

export { K as MFN_INK };
