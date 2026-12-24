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
@keyframes agBreathe{0%,100%{transform:scale(1)}50%{transform:scale(1.04,.96) translateY(2px)}}
@keyframes agSnore{0%{opacity:0;transform:translate(0,4px) scale(.8)}50%{opacity:1}100%{opacity:0;transform:translate(-8px,-10px) scale(1.1)}}
@keyframes agBob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
@keyframes agSwing{0%,100%{transform:rotate(-26deg)}55%{transform:rotate(18deg)}}
@keyframes agPull{0%,100%{transform:translateY(0)}50%{transform:translateY(5px)}}
@keyframes agReach{0%,100%{transform:rotate(-14deg)}50%{transform:rotate(12deg)}}
@keyframes agTail{0%,100%{transform:rotate(-7deg)}50%{transform:rotate(9deg)}}
@keyframes agBlink{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}
@keyframes agDrift{from{transform:translateX(-70px)}to{transform:translateX(430px)}}
@keyframes agHail{from{transform:translateY(0)}to{transform:translateY(130px)}}
@keyframes agFlame{0%,100%{transform:scale(1) rotate(-2deg)}50%{transform:scale(1.08,.9) rotate(3deg)}}
@keyframes agStamp{0%{opacity:0;transform:translateY(-70px) scale(2.4) rotate(-24deg)}55%{opacity:1;transform:translateY(0) scale(.9) rotate(4deg)}70%{transform:scale(1.06) rotate(-2deg)}100%{opacity:1;transform:scale(1) rotate(0)}}
@keyframes agRing{0%,45%{opacity:0;transform:scale(.5)}55%{opacity:1}100%{opacity:0;transform:scale(2)}}
@keyframes agFall{from{transform:translateY(0) rotate(0);opacity:1}90%{opacity:1}to{transform:translateY(105vh) rotate(720deg);opacity:0}}
[data-ag] .ag-breathe{animation:agBreathe 2.6s ease-in-out infinite;transform-origin:50% 100%}
[data-ag] .ag-snore{animation:agSnore 2.6s ease-out infinite}
[data-ag] .ag-bob{animation:agBob 1.1s ease-in-out infinite}
[data-ag] .ag-swing{animation:agSwing 1.1s ease-in infinite}
[data-ag] .ag-pull{animation:agPull .7s ease-in-out infinite}
[data-ag] .ag-reach{animation:agReach 1.4s ease-in-out infinite}
[data-ag] .ag-tail{animation:agTail 2.2s ease-in-out infinite}
[data-ag] .ag-blink{animation:agBlink 4s infinite}
[data-ag] .ag-cloud{animation:agDrift 34s linear infinite}
[data-ag] .ag-hail{animation:agHail .9s linear infinite}
[data-ag] .ag-flame{animation:agFlame .5s ease-in-out infinite}
[data-ag] .ag-stamp{animation:agStamp 1s cubic-bezier(.4,0,.5,1) both}
[data-ag] .ag-ring{animation:agRing 1.4s .1s ease-out both}
[data-ag] .ag-confetti span{animation-name:agFall;animation-timing-function:linear;animation-fill-mode:both}
[data-ag] [data-testid=ag-add-bot],[data-ag] [data-testid=ag-remove-bot]{min-height:44px;min-width:44px}
[data-ag] .ag-squish{animation:agSquish .22s}
[data-ag] .ag-drip{animation:agDrip .35s forwards}
[data-ag] .ag-strike{animation:agStrike .28s}
[data-ag] .ag-zzz{animation:agZzz 1.8s infinite}
[data-ag] .ag-in{animation:agIn .3s both}
[data-ag] .ag-pop{animation:agPop .35s both}
[data-ag] button{touch-action:manipulation}
@media (prefers-reduced-motion:reduce){[data-ag] *{animation:none!important;transition:none!important}[data-ag] .ag-confetti,[data-ag] .ag-hail,[data-ag] .ag-snore{display:none}}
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
