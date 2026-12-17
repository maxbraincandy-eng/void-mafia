import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
export { TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** ჭორიანი სოფელი — a bright village: sky blue, warm yellow, grass green; the night is a cheerful indigo with lit windows. */
export const C = {
  ink: '#2b1d0e', mute: '#7a6a55', line: 'rgba(43,29,14,0.16)', cream: '#fff8e6', cream2: '#ffefc2', white: '#ffffff',
  sky: '#2f8fe6', sky2: '#8fd3f7', grass: '#3fae5a', sun: '#ffc928', orange: '#ff9f1c', pink: '#ff5d8f', red: '#e5384f', green: '#2e9e4f', teal: '#19a7a0', violet: '#7a5af8',
  onSky: '#ffffff',
};
export const ACCENT = '#ff9f1c';
export const PAGE_BG = 'linear-gradient(180deg,#2b86dc 0%,#4fb0ee 34%,#a9e0f8 62%,#b9e58b 86%,#7cc75b 100%)';
export const NIGHT_BG = 'radial-gradient(1.5px 1.5px at 20% 12%,#fff8 50%,transparent 51%),radial-gradient(1.5px 1.5px at 70% 8%,#fff8 50%,transparent 51%),radial-gradient(1.2px 1.2px at 45% 22%,#fff7 50%,transparent 51%),radial-gradient(1.5px 1.5px at 88% 26%,#fff8 50%,transparent 51%),linear-gradient(180deg,#171a55 0%,#2f2f8f 52%,#5a46b0 100%)';

/** The hub / lobby icon: a speech bubble with a rumor-smirk and a megaphone-ish spark over a little house. */
export function GspIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="gspB" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#ffe066" /><stop offset="1" stopColor="#ffa31a" /></linearGradient>
      </defs>
      <path d="M6 54 L6 36 L20 24 L34 36 L34 54 Z" fill="#7bd36a" stroke="#2b6d2e" strokeWidth="2" strokeLinejoin="round" />
      <path d="M2 38 L20 21 L38 38" fill="none" stroke="#e5384f" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="15" y="43" width="9" height="11" rx="2" fill="#fff3b0" stroke="#2b6d2e" strokeWidth="1.5" />
      <path d="M26 6 h28 a6 6 0 0 1 6 6 v16 a6 6 0 0 1 -6 6 h-12 l-8 8 v-8 h-8 a6 6 0 0 1 -6 -6 v-16 a6 6 0 0 1 6 -6 z" fill="url(#gspB)" stroke="#a85a00" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="35" cy="17" r="2.4" fill="#4a2a00" /><circle cx="47" cy="17" r="2.4" fill="#4a2a00" />
      <path d="M33 24 q8 6 16 -1" fill="none" stroke="#4a2a00" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M49 22.5 l3 -2.2" stroke="#4a2a00" strokeWidth="2" strokeLinecap="round" />
      <path d="M58 4 l1.4 3.4 3.4 1.4 -3.4 1.4 -1.4 3.4 -1.4 -3.4 -3.4 -1.4 3.4 -1.4 z" fill="#fff" stroke="#ffd23f" strokeWidth="1" />
    </svg>
  );
}

/** A row of cartoon houses; at night their windows light up one after another (decoration only: it shows nothing of what anybody does). */
export function Village({ night, seed = 1, height = 110, windows = true }: { night: boolean; seed?: number; height?: number; windows?: boolean }) {
  const houses = [
    { x: 4, w: 54, h: 46, c: '#ff8a5c', r: '#c2410c' }, { x: 66, w: 46, h: 58, c: '#ffd24a', r: '#e5384f' }, { x: 120, w: 58, h: 44, c: '#7bd36a', r: '#8a3b12' },
    { x: 186, w: 48, h: 56, c: '#8fd3f7', r: '#7a5af8' }, { x: 242, w: 56, h: 46, c: '#ff9ecb', r: '#c2410c' }, { x: 306, w: 50, h: 54, c: '#ffe08a', r: '#e5384f' },
  ];
  return (
    <svg viewBox="0 0 360 90" width="100%" height={height} preserveAspectRatio="xMidYMax meet" aria-hidden style={{ display: 'block' }} data-testid="gsp-village" data-night={night ? '1' : '0'}>
      <path d="M0 90 L0 82 Q60 70 120 80 T240 78 T360 80 L360 90 Z" fill={night ? '#2a3a7a' : '#6bc25a'} />
      {houses.map((h, i) => {
        const top = 84 - h.h;
        const lit = night && windows;
        return (
          <g key={i}>
            <rect x={h.x} y={top} width={h.w} height={h.h} rx="3" fill={night ? '#3b3f94' : h.c} stroke={night ? '#12154a' : '#00000022'} strokeWidth="1.5" />
            <path d={`M${h.x - 4} ${top + 2} L${h.x + h.w / 2} ${top - 18} L${h.x + h.w + 4} ${top + 2} Z`} fill={night ? '#1b1d63' : h.r} stroke="#00000033" strokeWidth="1" strokeLinejoin="round" />
            <rect x={h.x + h.w / 2 - 6} y={84 - 17} width="12" height="17" rx="2" fill={night ? '#12154a' : '#8a5a2b'} />
            {[0, 1].map(k => (
              <rect key={k} x={h.x + 6 + k * (h.w - 22)} y={top + 9} width="12" height="12" rx="2"
                fill={lit ? '#ffe066' : night ? '#262a78' : '#d9f1ff'} stroke={night ? '#12154a' : '#00000030'} strokeWidth="1"
                style={lit ? { animation: `gspWindow ${2.4 + ((i * 7 + k * 3 + seed) % 5) * 0.5}s ${((i + k + seed) % 4) * 0.4}s infinite ease-in-out` } : undefined} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

export function Sun({ size = 54 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 60 60" aria-hidden style={{ animation: 'gspSpin 40s linear infinite' }}>
      {Array.from({ length: 12 }, (_, i) => <rect key={i} x="28" y="2" width="4" height="10" rx="2" fill="#ffd23f" transform={`rotate(${i * 30} 30 30)`} />)}
      <circle cx="30" cy="30" r="14" fill="#ffd23f" stroke="#ffb703" strokeWidth="2" />
    </svg>
  );
}

/** The 🤐 mark, drawn (an emoji can be a box on an old phone). */
export function ShhMark({ size = 16 }: { size?: number }) {
  return <span role="img" aria-label="🤐" style={{ fontSize: size, lineHeight: 1 }}>🤐</span>;
}

export function Panel({ children, style, tone }: { children: ReactNode; style?: CSSProperties; tone?: 'me' | 'warn' | 'sun' }) {
  const bg = tone === 'me' ? '#fff0c2' : tone === 'warn' ? '#ffe3e8' : tone === 'sun' ? '#fff3a8' : C.cream;
  return <div style={{ background: bg, color: C.ink, border: `2px solid ${tone === 'me' ? C.orange : tone === 'warn' ? '#ff9db0' : 'rgba(43,29,14,.14)'}`, borderRadius: 18, padding: 12, boxShadow: '0 3px 0 rgba(43,29,14,.12)', ...style }}>{children}</div>;
}

export function SmallLabel({ children }: { children: ReactNode }) {
  return <p className="font-mono uppercase" style={{ fontSize: 10.5, letterSpacing: 1.6, color: C.mute, margin: '0 0 6px' }}>{children}</p>;
}

export function Btn({ children, onClick, disabled, tone = 'main', testId, style, sub }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'main' | 'ghost' | 'green' | 'pink'; testId?: string; style?: CSSProperties; sub?: string }) {
  const look = {
    main: { bg: 'linear-gradient(180deg,#ffd84a,#ff9f1c)', ink: '#3a2000', bd: '#c77700' },
    green: { bg: 'linear-gradient(180deg,#6ee08a,#2e9e4f)', ink: '#06280f', bd: '#1f7a3a' },
    pink: { bg: 'linear-gradient(180deg,#ff8fb4,#ff5d8f)', ink: '#3b0617', bd: '#c93a6a' },
    ghost: { bg: '#fffdf3', ink: C.ink, bd: 'rgba(43,29,14,.25)' },
  }[tone];
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} className="font-display font-bold active:translate-y-[2px] transition-transform disabled:opacity-50"
      style={{ minHeight: 48, borderRadius: 16, fontSize: 16, padding: sub ? '8px 16px' : '0 16px', background: look.bg, color: look.ink, border: `2px solid ${look.bd}`, boxShadow: `0 4px 0 ${look.bd}`, ...style }}>
      {children}
      {sub && <span className="font-mono block" style={{ fontSize: 10.5, fontWeight: 500, marginTop: 1, opacity: 0.8, whiteSpace: 'normal', lineHeight: 1.3 }}>{sub}</span>}
    </button>
  );
}

/** Letter by letter (at most ~3 s whatever the length; a tap shows it all; reduced motion shows it at once). `onTick` is for the typewriter sound. */
export function useTypewriter(text: string, opts: { delay?: number; maxMs?: number; onTick?: () => void } = {}): { shown: string; done: boolean; skip: () => void } {
  const reduce = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [n, setN] = useState(reduce ? text.length : 0);
  const [go, setGo] = useState(reduce || !opts.delay);
  useEffect(() => { if (go) return; const t = window.setTimeout(() => setGo(true), opts.delay); return () => window.clearTimeout(t); }, [go, opts.delay]);
  useEffect(() => {
    if (!go || n >= text.length) return;
    const total = opts.maxMs ?? 3200;
    const tick = Math.max(24, Math.min(55, total / Math.max(1, text.length)));
    const step = Math.max(1, Math.ceil(text.length * tick / total));
    const t = window.setTimeout(() => { setN(x => Math.min(text.length, x + step)); if (n % 3 === 0) opts.onTick?.(); }, tick);
    return () => window.clearTimeout(t);
  }, [go, n, text]); // eslint-disable-line react-hooks/exhaustive-deps
  return { shown: text.slice(0, n), done: go && n >= text.length, skip: () => { setGo(true); setN(text.length); } };
}

/** A gossip bubble: pops open (with sparkles), then the text types out. */
export function Bubble({ text, delay = 0, onPop, onTick, testId }: { text: string; delay?: number; onPop?: () => void; onTick?: () => void; testId?: string }) {
  const tw = useTypewriter(text, { delay: delay + 450, onTick });
  useEffect(() => { if (!onPop) return; const t = window.setTimeout(onPop, delay + 60); return () => window.clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="relative" style={{ animation: `gspPop .5s ${delay}ms cubic-bezier(.2,1.6,.4,1) both` }} data-testid={testId} onClick={tw.skip}>
      {[[-6, -8, 0], [102, -10, 0.15], [98, 92, 0.3], [-8, 88, 0.45]].map(([x, y, d], i) => (
        <span key={i} aria-hidden className="absolute" style={{ left: `${x}%`, top: `${y}%`, fontSize: 18, animation: `gspSpark 1.6s ${delay / 1000 + (d as number)}s ease-out both` }}>✨</span>
      ))}
      <div style={{ position: 'relative', background: '#fffdf2', border: '3px solid #ffb703', borderRadius: 24, padding: '14px 16px 16px', boxShadow: '0 5px 0 #d98a00', color: C.ink }}>
        <p className="font-display font-bold" style={{ margin: 0, fontSize: 16.5, lineHeight: 1.55, minHeight: 52 }} data-testid={testId ? `${testId}-text` : undefined}>{tw.shown}<span aria-hidden style={{ opacity: tw.done ? 0 : 0.7 }}>▍</span></p>
        <span aria-hidden style={{ position: 'absolute', left: 28, bottom: -15, width: 0, height: 0, borderLeft: '12px solid transparent', borderRight: '12px solid transparent', borderTop: '16px solid #ffb703' }} />
        <span aria-hidden style={{ position: 'absolute', left: 31, bottom: -10, width: 0, height: 0, borderLeft: '9px solid transparent', borderRight: '9px solid transparent', borderTop: '12px solid #fffdf2' }} />
      </div>
    </div>
  );
}

export function useNow(ms = 250): number {
  const [n, setN] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) setN(Date.now()); }, ms); return () => clearInterval(t); }, [ms]);
  return n;
}

export const KEYFRAMES = `
@keyframes gspPop { 0% { transform: scale(.2) translateY(14px); opacity: 0 } 100% { transform: scale(1) translateY(0); opacity: 1 } }
@keyframes gspRise { from { transform: translateY(12px); opacity: 0 } to { transform: translateY(0); opacity: 1 } }
@keyframes gspFade { from { opacity: 0 } to { opacity: 1 } }
@keyframes gspSpark { 0% { transform: scale(0) rotate(0); opacity: 0 } 30% { transform: scale(1.3) rotate(20deg); opacity: 1 } 100% { transform: scale(.4) rotate(70deg) translateY(-14px); opacity: 0 } }
@keyframes gspWindow { 0%, 100% { opacity: 1 } 45% { opacity: .55 } 60% { opacity: 1 } }
@keyframes gspSpin { to { transform: rotate(360deg) } }
@keyframes gspWobble { 0%, 100% { transform: rotate(-2deg) } 50% { transform: rotate(2deg) } }
@keyframes gspBounce { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-5px) } }
@keyframes gspTwinkle { 0%, 100% { opacity: .3 } 50% { opacity: 1 } }
@keyframes gspShake { 0%, 100% { transform: translateX(0) } 25% { transform: translateX(-4px) } 75% { transform: translateX(4px) } }
@keyframes gspFlip { 0% { transform: rotateY(90deg) scale(.9) } 100% { transform: rotateY(0) scale(1) } }
@keyframes gspConfetti { 0% { transform: translateY(-10px) rotate(0); opacity: 1 } 100% { transform: translateY(220px) rotate(360deg); opacity: 0 } }
@media (prefers-reduced-motion: reduce) { [data-gsp] * { animation-duration: .01ms !important; animation-iteration-count: 1 !important; } }
`;
