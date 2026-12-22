import type { CSSProperties, ReactNode } from 'react';
export { TimeBar, fmtSecs, useLeft } from '../gallery/galUi';

/** «სასამართლო» — a dark wooden courtroom with brass and parchment. */
export const C = { ink: '#f6ead2', mute: '#c3ab86', gold: '#d9a441', goldHi: '#f7dc95', wood: '#3a2314', woodDark: '#1a0f08', parch: '#f3e3bd', parchInk: '#3b2610', red: '#c2413a', blue: '#3f7fc4', green: '#3d9a5f', line: 'rgba(217,164,65,.35)' };
export const ACCENT = C.gold;
export const PAGE_BG = 'repeating-linear-gradient(90deg,rgba(0,0,0,.16) 0 2px,transparent 2px 46px),radial-gradient(120% 60% at 50% 0%,#5a361d 0%,#2c1a0e 55%,#140b06 100%)';
export const KEYFRAMES = `
@keyframes courtSlam{0%{transform:rotate(-52deg)}45%{transform:rotate(-58deg)}70%{transform:rotate(6deg)}82%{transform:rotate(-8deg)}100%{transform:rotate(0)}}
@keyframes courtRing{0%,68%{opacity:0;transform:scale(.3)}75%{opacity:1}100%{opacity:0;transform:scale(1.5)}}
@keyframes courtStamp{0%{opacity:0;transform:scale(2.6) rotate(-14deg)}60%{opacity:1;transform:scale(.92) rotate(-7deg)}100%{opacity:1;transform:scale(1) rotate(-7deg)}}
@keyframes courtIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes courtGlow{0%,100%{box-shadow:0 0 0 2px rgba(247,220,149,.9),0 0 8px 1px rgba(217,164,65,.5)}50%{box-shadow:0 0 0 2px rgba(247,220,149,1),0 0 18px 4px rgba(217,164,65,.8)}}
@media (prefers-reduced-motion:reduce){[data-court] *{animation-duration:.01ms!important}}
`;

/** The hub / lobby icon: a judge's gavel over its block, with a small brass star. */
export function CourtIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="#3a2314" stroke="#d9a441" strokeWidth="2.5" />
      <g transform="rotate(-38 30 28)">
        <rect x="14" y="13" width="28" height="15" rx="4" fill="#c98a3c" stroke="#5a3510" strokeWidth="2" />
        <rect x="18" y="13" width="4" height="15" fill="#f7dc95" /><rect x="34" y="13" width="4" height="15" fill="#f7dc95" />
        <rect x="25" y="28" width="6" height="25" rx="3" fill="#e0a352" stroke="#5a3510" strokeWidth="2" />
      </g>
      <rect x="31" y="47" width="25" height="7" rx="2.5" fill="#f7dc95" stroke="#5a3510" strokeWidth="2" />
      <rect x="35" y="43" width="17" height="5" rx="2" fill="#d9a441" stroke="#5a3510" strokeWidth="1.5" />
      <path d="M50 7l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#f7dc95" />
    </svg>
  );
}

/** The gavel that comes down once (re-keyed by the caller to strike again). */
export function Gavel({ size = 120 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.78} viewBox="0 0 160 125" aria-hidden style={{ display: 'block', margin: '0 auto', overflow: 'visible' }}>
      <ellipse cx="52" cy="104" rx="30" ry="9" fill="none" stroke="#f7dc95" strokeWidth="3" style={{ transformOrigin: '52px 104px', animation: 'courtRing 1.1s both' }} />
      <rect x="24" y="104" width="56" height="13" rx="4" fill="#d9a441" stroke="#2a1608" strokeWidth="3" />
      <g style={{ transformOrigin: '138px 90px', animation: 'courtSlam 1.1s cubic-bezier(.5,0,.6,1) both' }}>
        <rect x="56" y="82" width="90" height="12" rx="6" fill="#e0a352" stroke="#2a1608" strokeWidth="3" />
        <rect x="34" y="58" width="36" height="46" rx="8" fill="#a8682a" stroke="#2a1608" strokeWidth="3" />
        <rect x="34" y="66" width="36" height="6" fill="#f7dc95" /><rect x="34" y="90" width="36" height="6" fill="#f7dc95" />
      </g>
    </svg>
  );
}

export function Panel({ children, style, testId }: { children: ReactNode; style?: CSSProperties; testId?: string }) {
  return <div data-testid={testId} style={{ padding: 12, borderRadius: 16, background: 'rgba(20,11,5,.72)', border: `1.5px solid ${C.line}`, color: C.ink, ...style }}>{children}</div>;
}
export const Label = ({ children }: { children: ReactNode }) => <p className="font-display font-bold" style={{ fontSize: 12, letterSpacing: '.04em', color: C.goldHi, margin: '0 0 6px' }}>{children}</p>;

export function Parch({ children, style, testId }: { children: ReactNode; style?: CSSProperties; testId?: string }) {
  return <div data-testid={testId} style={{ padding: '10px 12px', borderRadius: 12, color: C.parchInk, background: 'linear-gradient(160deg,#fbf0d2,#e6cd97)', border: '1.5px solid #b98b3f', boxShadow: '0 4px 0 rgba(0,0,0,.3)', ...style }}>{children}</div>;
}

export function Btn({ children, onClick, tone = 'gold', disabled, testId, style }: { children: ReactNode; onClick: () => void; tone?: 'gold' | 'red' | 'green' | 'blue' | 'ghost'; disabled?: boolean; testId?: string; style?: CSSProperties }) {
  const bg = { gold: 'linear-gradient(180deg,#f7dc95,#d9a441)', red: 'linear-gradient(180deg,#e0605a,#a82f29)', green: 'linear-gradient(180deg,#55b978,#2c7a47)', blue: 'linear-gradient(180deg,#5aa0e8,#2d639f)', ghost: 'rgba(255,255,255,.08)' }[tone];
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} className="font-display font-black active:scale-95 transition-transform"
      style={{ minHeight: 48, padding: '8px 16px', borderRadius: 14, fontSize: 15, background: bg, color: tone === 'gold' ? '#3b2104' : '#fff', border: tone === 'ghost' ? `1.5px solid ${C.line}` : '1.5px solid rgba(0,0,0,.35)', opacity: disabled ? 0.5 : 1, ...style }}>
      {children}
    </button>
  );
}
