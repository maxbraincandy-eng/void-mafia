/** «არისტოკრატები და გლეხები» — original drawings: the village in inline SVG. */
import type { CSSProperties } from 'react';

const INK = '#3b2c1c';
type P = { size?: number; style?: CSSProperties };

/** The knitted hat: ribbed brim, two coloured bands and a bobble. Drawn around (0,0) = middle of the brim. */
function Hat({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} stroke={INK} strokeWidth="2.2" strokeLinejoin="round">
      <path d="M-22 0C-22-26-8-34 4-33 18-32 22-20 22 0Z" fill="#c2503f" />
      <path d="M-20-13l5-4 5 4 5-4 5 4 5-4 5 4 5-4 5 4" fill="none" stroke="#f6d77a" strokeWidth="3" />
      <rect x="-24" y="-4" width="48" height="9" rx="4" fill="#e8d5ad" />
      <path d="M-16-3v7M-8-3v7M0-3v7M8-3v7M16-3v7" strokeWidth="1.4" />
      <circle cx="6" cy="-37" r="7" fill="#f2e6c8" />
    </g>
  );
}

export function Peasant({ size = 56, hat = 'straw', asleep, style }: P & { hat?: 'straw' | 'knit' | 'scarf'; asleep?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" style={style} aria-hidden>
      <path d="M14 80c0-18 11-26 26-26s26 8 26 26z" fill="#8a6a3f" stroke={INK} strokeWidth="2.2" />
      <path d="M31 56l9 9 9-9" fill="#e8d5ad" stroke={INK} strokeWidth="2" />
      <circle cx="40" cy="40" r="17" fill="#f0c49a" stroke={INK} strokeWidth="2.2" />
      {asleep
        ? <path d="M30 39q4 3 8 0M43 39q4 3 8 0" fill="none" stroke={INK} strokeWidth="2.2" strokeLinecap="round" />
        : <g fill={INK}><circle cx="34" cy="39" r="2.4" /><circle cx="47" cy="39" r="2.4" /></g>}
      <circle cx="30" cy="46" r="3" fill="#e58d77" opacity=".7" /><circle cx="50" cy="46" r="3" fill="#e58d77" opacity=".7" />
      <path d={asleep ? 'M37 50a3 3 0 1 0 6 0a3 3 0 1 0-6 0' : 'M34 49q6 5 12 0'} fill="none" stroke={INK} strokeWidth="2" strokeLinecap="round" />
      {hat === 'knit' ? <Hat x={40} y={29} s={0.85} />
        : hat === 'scarf' ? <path d="M22 40C20 18 34 17 40 18c14-1 21 8 18 24-4-12-9-14-18-14s-15 3-18 12z" fill="#b8473c" stroke={INK} strokeWidth="2.2" />
          : <g stroke={INK} strokeWidth="2.2"><ellipse cx="40" cy="27" rx="27" ry="7" fill="#e3b85a" /><path d="M26 27c0-17 28-17 28 0z" fill="#efca71" /><path d="M27 23h26" stroke="#8d4f2a" strokeWidth="3.5" /></g>}
    </svg>
  );
}

export function Aristocrat({ size = 56, style }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" style={style} aria-hidden>
      <path d="M12 80c0-19 12-27 28-27s28 8 28 27z" fill="#6e2733" stroke={INK} strokeWidth="2.2" />
      <path d="M32 54l8 26 8-26" fill="#f6efe1" stroke={INK} strokeWidth="2" />
      <g fill="#f2c96d" stroke={INK} strokeWidth="1.4"><circle cx="24" cy="68" r="3.4" /><circle cx="56" cy="68" r="3.4" /></g>
      <circle cx="40" cy="40" r="16" fill="#f0c49a" stroke={INK} strokeWidth="2.2" />
      <g fill={INK}><circle cx="34" cy="38" r="2.4" /><circle cx="46" cy="38" r="2.4" /></g>
      <path d="M40 46c-5-4-13-3-14 3 6 2 10 1 14-2 4 3 8 4 14 2-1-6-9-7-14-3z" fill="#4a2f1b" />
      <g stroke={INK} strokeWidth="2.2"><rect x="24" y="5" width="32" height="21" rx="4" fill="#2b2230" /><rect x="24" y="18" width="32" height="6" fill="#f2c96d" /><rect x="15" y="24" width="50" height="7" rx="3.5" fill="#2b2230" /></g>
    </svg>
  );
}

/** A sleeper: the knitted hat slid down, breathing slowly, snoring. */
export function Dozer({ size = 56, snore = size >= 100 }: P & { snore?: boolean }) {
  return (
    <span style={{ position: 'relative', display: 'inline-block', width: size, height: size, flexShrink: 0 }}>
      <span className="ag-breathe" style={{ display: 'block' }}><Peasant size={size} hat="knit" asleep /></span>
      {[0, 0.6, 1.2].map((d, i) => <span key={i} aria-hidden className="ag-zzz" style={{ position: 'absolute', right: -4 - i * 3, top: -4 - i * 5, fontSize: size * (0.18 + i * 0.05), fontWeight: 900, color: '#bfe0ff', animationDelay: `${d}s` }}>z</span>)}
      {snore && <span aria-hidden className="ag-snore" style={{ position: 'absolute', left: -size * 0.22, bottom: size * 0.3, fontSize: size * 0.13, fontWeight: 900, color: '#bfe0ff' }}>ხრრრ…</span>}
    </span>
  );
}

/** One villager at his work, small: the arm and tool swing (or he lies asleep under the hat). */
function Worker({ work, asleep, hat, delay }: { work: 'milk' | 'hoe' | 'grape'; asleep: boolean; hat: 'straw' | 'scarf' | 'knit'; delay: number }) {
  if (asleep) return <span style={{ display: 'block', transform: 'rotate(-78deg) translate(-4px,2px)' }}><Dozer size={44} /></span>;
  const d = { animationDelay: `${-delay}s` };
  return (
    <svg width="54" height="58" viewBox="0 0 80 86" aria-hidden style={{ overflow: 'visible' }}>
      <ellipse cx="40" cy="83" rx="24" ry="4" fill="#000" opacity=".3" />
      <g className="ag-bob" style={{ ...d, transformOrigin: '40px 80px' }}>
        <path d="M24 82c0-18 6-28 16-28s16 10 16 28z" fill={hat === 'scarf' ? '#7d4a52' : '#8a6a3f'} stroke={INK} strokeWidth="2.4" />
        <circle cx="40" cy="40" r="15" fill="#f0c49a" stroke={INK} strokeWidth="2.4" />
        <g fill={INK}><circle cx="35" cy="40" r="2.2" /><circle cx="46" cy="40" r="2.2" /></g>
        {hat === 'knit' ? <Hat x={40} y={30} s={0.72} />
          : hat === 'scarf' ? <path d="M24 40C22 20 34 19 40 20c12-1 18 7 16 21-4-10-8-12-16-12s-13 3-16 11z" fill="#b8473c" stroke={INK} strokeWidth="2.2" />
            : <g stroke={INK} strokeWidth="2.2"><ellipse cx="40" cy="29" rx="23" ry="6" fill="#e3b85a" /><path d="M28 29c0-15 24-15 24 0z" fill="#efca71" /></g>}
      </g>
      {work === 'hoe' ? (
        <g className="ag-swing" style={{ ...d, transformOrigin: '34px 62px' }}><path d="M30 66L70 34" stroke="#b9813f" strokeWidth="5" strokeLinecap="round" /><path d="M66 28l14 10-9 6-9-11z" fill="#a9b0bd" stroke={INK} strokeWidth="2" /></g>
      ) : work === 'milk' ? (
        <g><g className="ag-pull" style={d}><path d="M48 62q12 2 14 12" stroke="#f0c49a" strokeWidth="6" fill="none" strokeLinecap="round" /></g><path d="M56 70h18l-2 13H58z" fill="#b9c0cd" stroke={INK} strokeWidth="2.2" /></g>
      ) : (
        <g className="ag-reach" style={{ ...d, transformOrigin: '50px 62px' }}><path d="M50 62L66 38" stroke="#f0c49a" strokeWidth="6" strokeLinecap="round" /><g fill="#8e4bb5" stroke={INK} strokeWidth="1.4"><circle cx="66" cy="32" r="5" /><circle cx="73" cy="34" r="5" /><circle cx="69" cy="41" r="5" /></g></g>
      )}
    </svg>
  );
}

/** The field with everybody in it, working away. Only transforms move, so an old phone keeps up. */
export function FieldScene({ work, people }: { work: 'milk' | 'hoe' | 'grape'; people: Array<{ id: string; name: string; dozing: boolean }> }) {
  return (
    <div data-testid="ag-field" style={{ position: 'relative', borderRadius: 16, overflow: 'hidden', background: 'linear-gradient(180deg,#e8a862 0%,#d99a62 30%,#5e7a38 31%,#3f5a2a 62%,#8a6228 63%,#6b4a1c 100%)', minHeight: 108 }}>
      <span aria-hidden className="ag-cloud" style={{ position: 'absolute', top: 6, left: 0, width: 46, height: 12, borderRadius: 12, background: 'rgba(255,255,255,.6)' }} />
      <div className="flex flex-wrap justify-center" style={{ gap: 2, padding: '14px 4px 4px', position: 'relative' }}>
        {people.map((p, i) => (
          <div key={p.id} data-asleep={p.dozing ? '1' : '0'} className="flex flex-col items-center justify-end" style={{ width: 58, height: 82 }}>
            <Worker work={work} asleep={p.dozing} hat={(['straw', 'scarf', 'knit'] as const)[i % 3]!} delay={i * 0.23} />
            <span className="truncate" style={{ maxWidth: '100%', fontSize: 10.5, fontWeight: 800, color: '#fff', textShadow: '0 1px 3px #000' }}>{p.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function King({ size = 130 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden>
      <path d="M10 80c0-20 13-28 30-28s30 8 30 28z" fill="#6b2f8a" stroke={INK} strokeWidth="2.2" />
      <path d="M22 80c2-16 8-24 18-24s16 8 18 24z" fill="#f6efe1" stroke={INK} strokeWidth="1.6" />
      <g fill={INK}><circle cx="30" cy="68" r="1.6" /><circle cx="50" cy="68" r="1.6" /><circle cx="40" cy="74" r="1.6" /></g>
      <circle cx="40" cy="40" r="15" fill="#f0c49a" stroke={INK} strokeWidth="2.2" />
      <path d="M25 42c0 26 30 26 30 0-5 8-9 8-15 6-6 2-10 2-15-6z" fill="#d9d2c4" stroke={INK} strokeWidth="1.8" />
      <g fill={INK}><circle cx="34" cy="38" r="2.3" /><circle cx="46" cy="38" r="2.3" /></g>
      <path d="M23 29l-3-22 11 10 9-14 9 14 11-10-3 22z" fill="#f2c96d" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" />
      <g fill="#c2503f"><circle cx="40" cy="22" r="3" /><circle cx="29" cy="24" r="2.2" /><circle cx="51" cy="24" r="2.2" /></g>
    </svg>
  );
}

export function Fox({ size = 70 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" aria-hidden>
      <path d="M12 8l22 18h12L68 8l2 34c0 18-14 30-30 30S10 60 10 42z" fill="#e0722c" stroke={INK} strokeWidth="2.6" strokeLinejoin="round" />
      <path d="M10 42c10 0 22 6 30 24 8-18 20-24 30-24 0 18-14 30-30 30S10 60 10 42z" fill="#fdf3e3" />
      <g fill={INK}><circle cx="28" cy="40" r="3.4" /><circle cx="52" cy="40" r="3.4" /><ellipse cx="40" cy="63" rx="6" ry="4.5" /></g>
      <path d="M18 18l10 9M62 18l-10 9" stroke="#8a3f12" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Hail coming down, or the sheaf alight. */
export function Weather({ kind }: { kind: 'hail' | 'fire' }) {
  return (
    <div aria-hidden style={{ position: 'relative', height: 120, borderRadius: 16, overflow: 'hidden', background: kind === 'hail' ? 'linear-gradient(180deg,#3a4a66,#2b3a2a)' : 'linear-gradient(180deg,#5a2a16,#2b2113)' }}>
      {kind === 'hail'
        ? Array.from({ length: 18 }, (_, i) => <span key={i} className="ag-hail" style={{ position: 'absolute', top: -10, left: `${(i * 37) % 96}%`, width: 8, height: 8, borderRadius: 4, background: '#e8f3ff', animationDelay: `${-(i % 7) * 0.13}s` }} />)
        : [8, 30, 52, 74].map((x, i) => (
          <svg key={x} className="ag-flame" width="60" height="70" viewBox="0 0 60 70" style={{ position: 'absolute', bottom: 14, left: `${x}%`, transformOrigin: '50% 100%', animationDelay: `${-i * 0.17}s` }}>
            <path d="M30 2c6 18 24 24 24 44 0 14-11 22-24 22S6 60 6 46c0-12 8-16 10-26 6 6 8 10 8 16 6-8 8-20 6-34z" fill="#f08a24" /><path d="M30 30c4 10 13 14 13 24 0 8-6 13-13 13s-13-5-13-13c0-8 9-12 13-24z" fill="#ffd84a" />
          </svg>
        ))}
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 20, background: '#a9772f' }} />
    </div>
  );
}

/** The seal comes down on the letter; a ring of light goes out from it. */
export function SealStamp() {
  return (
    <div data-testid="ag-stamp" style={{ position: 'relative', width: 170, height: 150, margin: '0 auto' }}>
      <div style={{ position: 'absolute', left: 14, right: 14, bottom: 4, height: 96, borderRadius: 10, background: 'linear-gradient(160deg,#fbf3df,#e6d2a4)', border: '2px solid #b98f4c' }} />
      <span aria-hidden className="ag-ring" style={{ position: 'absolute', left: 45, top: 48, width: 80, height: 80, borderRadius: 40, border: '4px solid #ffe29a', opacity: 0 }} />
      <svg className="ag-stamp" width="100" height="100" viewBox="0 0 96 96" style={{ position: 'absolute', left: 35, top: 38 }} aria-hidden>
        <path d="M48 4c10 0 12 8 22 10s18 8 16 20c8 8 8 20 0 28 2 14-8 22-20 22-6 10-18 12-28 6-12 6-24 0-26-12C0 74-2 62 6 52 0 40 4 28 16 26 16 14 28 8 38 12c2-6 6-8 10-8z" fill="#a8322c" />
        <circle cx="48" cy="49" r="28" fill="none" stroke="#f2c96d" strokeWidth="4" />
        <path d="M48 68V32M48 40c-9 0-11-7-11-9 9 0 11 5 11 9zm0 0c9 0 11-7 11-9-9 0-11 5-11 9zm0 11c-9 0-11-7-11-9 9 0 11 5 11 9zm0 0c9 0 11-7 11-9-9 0-11 5-11 9z" fill="#ffd879" stroke="#ffd879" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function Confetti() {
  const colors = ['#ffd879', '#d9604a', '#7fcf7a', '#8fc2f0', '#c58be0', '#f6efe1'];
  return (
    <div aria-hidden data-testid="ag-confetti" className="ag-confetti" style={{ position: 'fixed', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 30 }}>
      {Array.from({ length: 36 }, (_, i) => <span key={i} style={{ position: 'absolute', top: -14, left: `${(i * 29 + 7) % 100}%`, width: 8, height: 13, borderRadius: 2, background: colors[i % colors.length], animationDelay: `${(i % 9) * 0.14}s`, animationDuration: `${2 + (i % 5) * 0.35}s` }} />)}
    </div>
  );
}

/** The cow, side on with her face to us; the udder is what gets milked. `kick` throws the hind leg, `squeeze` drops a jet of milk. */
export function Cow({ kick, squeeze }: { kick?: boolean; squeeze?: number }) {
  return (
    <svg viewBox="0 0 340 250" width="100%" style={{ display: 'block', maxHeight: '100%' }} aria-hidden>
      <ellipse cx="170" cy="236" rx="140" ry="11" fill="#000" opacity=".35" />
      <g className="ag-tail" style={{ transformOrigin: '288px 80px' }}><path d="M288 80c26 10 30 46 18 72" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" /><ellipse cx="305" cy="160" rx="8" ry="14" fill="#33261a" /></g>
      <g fill="#f7f2e8" stroke={INK} strokeWidth="3">
        <rect x="82" y="128" width="24" height="96" rx="10" />
        <rect x="244" y="128" width="24" height="96" rx="10" style={{ transformOrigin: '256px 140px', transform: kick ? 'rotate(-52deg)' : 'none', transition: 'transform .12s' }} />
        <ellipse cx="172" cy="100" rx="122" ry="68" />
      </g>
      <path d="M97 62c30-14 55 4 42 30-14 24-55 14-58-6-1-10 6-19 16-24zM207 45c34 0 62 22 52 44-9 18-44 12-58-6-13-16-12-38 6-38zM184 118c22-6 40 8 30 24-12 14-42 8-44-8 0-8 5-14 14-16z" fill="#33261a" />
      <g stroke={INK} strokeWidth="3">
        <path d="M44 38c-18-8-24-26-18-32 8 6 18 8 28 12M96 38c18-8 24-26 18-32-8 6-18 8-28 12" fill="#e9d3a1" />
        <path d="M30 56c-18-6-26 2-28 8 10 10 22 10 32 2M110 56c18-6 26 2 28 8-10 10-22 10-32 2" fill="#f7f2e8" />
        <ellipse cx="70" cy="76" rx="42" ry="48" fill="#f7f2e8" /><ellipse cx="70" cy="104" rx="35" ry="23" fill="#f3b3ae" />
      </g>
      <g fill={INK}>{kick ? <path d="M46 62l14 6M94 62l-14 6" stroke={INK} strokeWidth="4" strokeLinecap="round" /> : <g className="ag-blink" style={{ transformOrigin: '70px 66px' }}><circle cx="54" cy="66" r="6" /><circle cx="86" cy="66" r="6" /></g>}<ellipse cx="58" cy="102" rx="5" ry="7" /><ellipse cx="82" cy="102" rx="5" ry="7" /></g>
      <path d="M58 116q12 8 24 0" fill="none" stroke={INK} strokeWidth="3" strokeLinecap="round" />
      <g key={squeeze} className={squeeze ? 'ag-squish' : undefined} style={{ transformOrigin: '176px 150px' }}>
        <g fill="#f3a9a4" stroke="#8d4f4a" strokeWidth="3">
          <path d="M122 152c0 58 108 58 108 0 0-14-108-14-108 0z" />
          <rect x="134" y="184" width="18" height="34" rx="9" /><rect x="167" y="192" width="18" height="38" rx="9" /><rect x="200" y="184" width="18" height="34" rx="9" />
        </g>
        {!!squeeze && <g fill="#fff" className="ag-drip"><circle cx="176" cy="238" r="5" /><circle cx="143" cy="228" r="4" /><circle cx="209" cy="228" r="4" /></g>}
      </g>
    </svg>
  );
}

export function Bucket({ size = 52, fill = 0 }: P & { fill?: number }) {
  const h = Math.min(30, Math.max(0, fill * 30));
  return (
    <svg width={size} height={size} viewBox="0 0 52 52" aria-hidden>
      <path d="M10 14C10-2 42-2 42 14" fill="none" stroke="#8b93a3" strokeWidth="3" />
      <path d="M7 14h38l-5 34H12z" fill="#b9c0cd" stroke={INK} strokeWidth="2.4" />
      <clipPath id="ag-bucket"><path d="M9 16h34l-4.6 30H13.6z" /></clipPath>
      <rect x="6" y={46 - h} width="40" height={h} fill="#fdfaf0" clipPath="url(#ag-bucket)" />
      <path d="M9 24h34M11 38h30" stroke="#6b7385" strokeWidth="2" />
    </svg>
  );
}

/** A hoe, raised; `strike` brings it down. */
export function Hoe({ strike, size = 120 }: P & { strike?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden style={{ overflow: 'visible' }}>
      <g key={strike} className={strike ? 'ag-strike' : undefined} style={{ transformOrigin: '104px 104px' }}>
        <path d="M104 104L36 30" stroke="#b9813f" strokeWidth="10" strokeLinecap="round" />
        <path d="M46 18L14 50c-6-14 8-42 32-32z" fill="#a9b0bd" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function Stone({ size = 34 }: P) {
  return <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden><path d="M6 28L10 14l12-7 12 9 2 14-10 6-14-1z" fill="#98a0ab" stroke={INK} strokeWidth="2.4" strokeLinejoin="round" /><path d="M13 17l8-5 6 5" fill="none" stroke="#d3d8df" strokeWidth="2.4" strokeLinecap="round" /></svg>;
}

export function GrapeBunch({ ripe, size = 64 }: P & { ripe: boolean }) {
  const c = ripe ? '#7b3fa0' : '#9fc85a', hi = ripe ? '#b47bd6' : '#cfe79a';
  const at: Array<[number, number]> = [[18, 24], [32, 24], [46, 24], [25, 35], [39, 35], [32, 46], [18, 35], [46, 35], [32, 56]];
  return (
    <svg width={size} height={size} viewBox="0 0 64 68" aria-hidden>
      <path d="M32 18V5M32 9c8-8 18-6 22 0-8 6-16 6-22 0z" fill="#5c8a3a" stroke="#34501f" strokeWidth="2.4" strokeLinejoin="round" />
      {at.map(([x, y], i) => <g key={i}><circle cx={x} cy={y} r="8.6" fill={c} stroke={INK} strokeWidth="1.6" /><circle cx={x - 2.6} cy={y - 2.8} r="2.4" fill={hi} /></g>)}
    </svg>
  );
}

export function Goat({ size = 120 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden>
      <path d="M42 34C30 6 10 8 8 24c12-8 20 2 24 16zM78 34c12-28 32-26 34-10-12-8-20 2-24 16z" fill="#cdb183" stroke={INK} strokeWidth="3" />
      <path d="M30 42L8 54c6 10 18 10 28 4zM90 42l22 12c-6 10-18 10-28 4z" fill="#e8e0d2" stroke={INK} strokeWidth="3" />
      <path d="M32 44c0-22 56-22 56 0 0 30-10 52-28 52S32 74 32 44z" fill="#f2ece0" stroke={INK} strokeWidth="3" />
      <g fill="#f2c96d" stroke={INK} strokeWidth="2"><ellipse cx="47" cy="52" rx="7" ry="6" /><ellipse cx="73" cy="52" rx="7" ry="6" /></g>
      <path d="M43 52h8M69 52h8" stroke={INK} strokeWidth="3" />
      <ellipse cx="60" cy="78" rx="17" ry="13" fill="#e8b9ad" stroke={INK} strokeWidth="2.5" />
      <path d="M54 76h2M64 76h2M52 84q8 5 16 0" stroke={INK} strokeWidth="3" strokeLinecap="round" fill="none" />
      <path d="M52 94c0 16 8 22 12 20-2-8 2-14 4-20z" fill="#d8d0c0" stroke={INK} strokeWidth="2.5" />
    </svg>
  );
}

export function Wasp({ size = 30, style }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" style={style} aria-hidden>
      <g fill="#dff1ff" stroke={INK} strokeWidth="1.5" opacity=".9"><ellipse cx="15" cy="12" rx="6" ry="10" transform="rotate(-24 15 12)" /><ellipse cx="25" cy="11" rx="6" ry="10" transform="rotate(20 25 11)" /></g>
      <ellipse cx="21" cy="24" rx="14" ry="9" fill="#f6c62f" stroke={INK} strokeWidth="2" />
      <path d="M18 16v16M25 16v16" stroke={INK} strokeWidth="3.4" /><path d="M35 24l5 1-5 2z" fill={INK} /><circle cx="11" cy="22" r="2.2" fill={INK} />
    </svg>
  );
}

export function Sack({ size = 56, full }: P & { full?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      {full && <g fill="#f2c96d" stroke={INK} strokeWidth="1.5"><circle cx="25" cy="16" r="6" /><circle cx="36" cy="13" r="6" /><circle cx="41" cy="19" r="5" /></g>}
      <path d="M22 18h20l-3 7c12 6 17 18 17 27 0 7-6 9-24 9S8 59 8 52c0-9 5-21 17-27z" fill="#b08a54" stroke={INK} strokeWidth="2.6" />
      <path d="M22 25h20" stroke="#6e2733" strokeWidth="4" strokeLinecap="round" />
      <path d="M26 41l6 6 8-10" fill="none" stroke="#e8d5ad" strokeWidth="2.4" strokeDasharray="3 3" />
    </svg>
  );
}

/** The lord's signet: a gold ring with a wheat ear pressed in red wax. */
export function SealRing({ size = 96 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 96 96" aria-hidden>
      <circle cx="48" cy="60" r="28" fill="none" stroke="#d99a2b" strokeWidth="11" /><circle cx="48" cy="60" r="28" fill="none" stroke="#ffe29a" strokeWidth="3" />
      <circle cx="48" cy="32" r="24" fill="#a8322c" stroke="#f2c96d" strokeWidth="5" />
      <path d="M48 46V18M48 24c-8 0-10-6-10-8 8 0 10 4 10 8zm0 0c8 0 10-6 10-8-8 0-10 4-10 8zm0 9c-8 0-10-6-10-8 8 0 10 4 10 8zm0 0c8 0 10-6 10-8-8 0-10 4-10 8z" fill="#ffd879" stroke="#ffd879" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** The game's tile: a lord's hat over a knitted one, among vines. */
export function AgIcon({ size = 40 }: P) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="#3f5a2a" stroke="#f2c96d" strokeWidth="2.5" />
      <path d="M3 44c12-8 24-8 32-3s18 5 26-2v10c0 7-5 12-12 12H15C8 61 3 56 3 49z" fill="#a9772f" />
      <path d="M10 50c10-4 20-4 30 0M24 57c10-4 20-4 30-1" stroke="#6b4a1c" strokeWidth="2" fill="none" />
      <g stroke={INK} strokeWidth="1.8">
        <rect x="11" y="9" width="23" height="17" rx="3" fill="#2b2230" /><rect x="11" y="20" width="23" height="4.5" fill="#f2c96d" /><rect x="6" y="25" width="33" height="6" rx="3" fill="#2b2230" />
      </g>
      <Hat x={43} y={47} s={0.62} />
      <g fill="#8e4bb5" stroke={INK} strokeWidth="1"><circle cx="50" cy="11" r="4" /><circle cx="56" cy="15" r="4" /><circle cx="49" cy="18" r="4" /><circle cx="53" cy="23" r="4" /></g>
    </svg>
  );
}

/** The village: hills, a tower, vines and the furrowed field. */
export function Village({ height = 96 }: { height?: number }) {
  return (
    <svg viewBox="0 0 360 120" width="100%" height={height} preserveAspectRatio="xMidYMid slice" aria-hidden style={{ display: 'block', borderRadius: 14 }}>
      <rect width="360" height="120" fill="#e8a862" /><circle cx="288" cy="34" r="18" fill="#ffe29a" />
      <g className="ag-cloud" fill="#fbe3c4"><ellipse cx="40" cy="22" rx="26" ry="9" /><ellipse cx="60" cy="18" rx="16" ry="9" /></g>
      <path d="M0 70L60 30l44 30 52-38 66 50 58-30 80 34v44H0z" fill="#8a6b72" />
      <path d="M0 82c60-24 120-14 180-2s130-18 180-4v44H0z" fill="#5e7a38" />
      <g stroke={INK} strokeWidth="2"><rect x="72" y="42" width="20" height="42" fill="#c9b18a" /><path d="M68 42l14-18 14 18z" fill="#7b3a32" /><rect x="96" y="62" width="40" height="24" fill="#e8d5ad" /><path d="M92 64l24-18 24 18z" fill="#a8503f" /></g>
      <path d="M0 96c90-18 250-12 360 2v22H0z" fill="#a9772f" />
      <path d="M14 108c90-12 220-10 330 0M40 117c80-9 190-8 280 0" stroke="#6b4a1c" strokeWidth="3" fill="none" />
      {[190, 222, 254, 286, 318].map(x => <g key={x}><path d={`M${x} 100V78`} stroke="#6b4a1c" strokeWidth="3" /><circle cx={x} cy="80" r="11" fill="#4d6b2c" /><circle cx={x - 3} cy="86" r="4" fill="#7b3fa0" /><circle cx={x + 4} cy="84" r="4" fill="#7b3fa0" /></g>)}
    </svg>
  );
}
