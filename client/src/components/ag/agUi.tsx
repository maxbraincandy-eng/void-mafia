import type { CSSProperties, ReactNode } from 'react';
export { TimeBar, fmtSecs, useLeft } from '../gallery/galUi';

/** A warm village evening: dark wood, wheat gold, parchment. */
export const C = { ink: '#f6efe1', mute: '#c9b08a', gold: '#f2c96d', goldDeep: '#d99a2b', card: '#261c12', line: '#6b5330', parch: '#f6efe1', parchInk: '#2f1f08', red: '#d0503c', redInk: '#ff9d86', green: '#7fcf7a', blue: '#8fc2f0' };
export const ACCENT = C.gold;
export const PAGE_BG = 'radial-gradient(120% 60% at 50% 0%,#5a4020 0%,#2b1d0f 48%,#140d07 100%)';
export const KEYFRAMES = `
@keyframes agIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes agPop{0%{opacity:0;transform:scale(.6)}60%{opacity:1;transform:scale(1.06)}100%{transform:scale(1)}}
@keyframes agShake{0%,100%{transform:translate(0,0)}20%{transform:translate(-5px,2px)}40%{transform:translate(5px,-2px)}60%{transform:translate(-4px,-3px)}80%{transform:translate(4px,3px)}}
@keyframes agSquish{0%{transform:scale(1)}40%{transform:scale(1.08,.86)}100%{transform:scale(1)}}
@keyframes agDrip{from{opacity:1;transform:translateY(-14px)}to{opacity:0;transform:translateY(8px)}}
@keyframes agStrike{0%{transform:rotate(0)}40%{transform:rotate(-34deg)}100%{transform:rotate(0)}}
@keyframes agZzz{0%{opacity:0;transform:translate(0,6px) scale(.7)}40%{opacity:1}100%{opacity:0;transform:translate(8px,-10px) scale(1.15)}}
@keyframes agFly{0%{transform:translate(0,0)}25%{transform:translate(26px,-14px)}50%{transform:translate(-12px,18px)}75%{transform:translate(18px,12px)}100%{transform:translate(0,0)}}
@keyframes agGlow{0%,100%{box-shadow:0 0 0 2px rgba(242,201,109,.7)}50%{box-shadow:0 0 0 3px rgba(242,201,109,1),0 0 22px 4px rgba(242,201,109,.6)}}
[data-ag] .ag-squish{animation:agSquish .22s}
[data-ag] .ag-drip{animation:agDrip .35s forwards}
[data-ag] .ag-strike{animation:agStrike .28s}
[data-ag] .ag-zzz{animation:agZzz 1.8s infinite}
[data-ag] .ag-in{animation:agIn .3s both}
[data-ag] .ag-pop{animation:agPop .35s both}
[data-ag] button{touch-action:manipulation}
@media (prefers-reduced-motion:reduce){[data-ag] *{animation:none!important;transition:none!important}}
`;

export function Panel({ children, style, testId, tone }: { children: ReactNode; style?: CSSProperties; testId?: string; tone?: 'red' | 'gold' | 'parch' }) {
  const t: CSSProperties = tone === 'parch' ? { background: 'linear-gradient(160deg,#fbf3df,#ead9b4)', color: C.parchInk, border: '1.5px solid #b98f4c' }
    : tone === 'red' ? { background: '#3b1c13', border: `1.5px solid ${C.red}` } : tone === 'gold' ? { background: '#33240f', border: `2px solid ${C.gold}` } : { background: C.card, border: `1px solid ${C.line}` };
  return <div data-testid={testId} style={{ padding: 12, borderRadius: 18, color: C.ink, ...t, ...style }}>{children}</div>;
}

export function Btn({ children, onClick, tone = 'wood', disabled, testId, style, label }: {
  children: ReactNode; onClick: () => void; tone?: 'gold' | 'wood' | 'red' | 'green'; disabled?: boolean; testId?: string; style?: CSSProperties; label?: string;
}) {
  const bg = { gold: 'linear-gradient(180deg,#ffd879,#d99a2b)', wood: '#3d2d19', red: 'linear-gradient(180deg,#d9604a,#9e3024)', green: 'linear-gradient(180deg,#5cab55,#35752f)' }[tone];
  return (
    <button type="button" onClick={onClick} disabled={disabled} data-testid={testId} aria-label={label} className="font-display font-black active:scale-95 transition-transform"
      style={{ minHeight: 48, padding: '8px 14px', borderRadius: 16, fontSize: 15, lineHeight: 1.3, background: bg, color: tone === 'gold' ? '#2a1a05' : '#fff', border: tone === 'wood' ? '1px solid #8a6b3c' : '1px solid rgba(0,0,0,.35)', opacity: disabled ? 0.45 : 1, ...style }}>
      {children}
    </button>
  );
}

export const Mute = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <p style={{ fontSize: 13, lineHeight: 1.5, color: C.mute, margin: 0, ...style }}>{children}</p>;
export const Head = ({ children, style }: { children: ReactNode; style?: CSSProperties }) => <p className="font-display font-black" style={{ fontSize: 18, lineHeight: 1.3, color: C.gold, margin: 0, textAlign: 'center', ...style }}>{children}</p>;
