import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import type { OneRole } from '@/types/one';
import { ROLE } from './oneStrings';

export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colours: moonlight gold on deep night violet. */
export const ACCENT = '#a78bfa';
export const MOON = '#ffe08a';
export const RED = '#fb7185';
export const TOWN = '#5eead4';
export const PAGE_BG = 'radial-gradient(900px 560px at 80% -8%, #3b2a8f 0, transparent 58%), radial-gradient(700px 460px at -5% 105%, #1e1b4b 0, transparent 60%), #0b0a1c';
export const DAY_BG = 'radial-gradient(900px 560px at 80% -8%, #b45309 0, transparent 52%), radial-gradient(700px 460px at -5% 105%, #3b2a8f 0, transparent 60%), #1a1230';

/** The mark of ერთი ღამე on the hub's tile: a crescent moon over a fan of three cards. Nothing else is imported. */
export function OneIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="oneSky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4c3aa8" /><stop offset="1" stopColor="#14112f" /></linearGradient>
        <linearGradient id="oneMoon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b8" /><stop offset="1" stopColor="#f5b942" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#oneSky)" stroke="#0b0a1c" strokeWidth="2" />
      <circle cx="9" cy="12" r="1" fill="#fff" opacity=".8" /><circle cx="22" cy="7" r="0.9" fill="#fff" opacity=".6" /><circle cx="40" cy="22" r="1" fill="#fff" opacity=".7" />
      <path d="M33 6a11 11 0 1 0 8 15 9 9 0 0 1-8-15z" fill="url(#oneMoon)" stroke="#0b0a1c" strokeWidth="1.2" strokeLinejoin="round" />
      <g stroke="#0b0a1c" strokeWidth="1.3" strokeLinejoin="round">
        <rect x="7" y="23" width="13" height="18" rx="2.500" fill="#fb7185" transform="rotate(-14 13 32)" />
        <rect x="17.500" y="22" width="13" height="18" rx="2.500" fill="#5eead4" />
        <rect x="28" y="23" width="13" height="18" rx="2.500" fill="#fbbf24" transform="rotate(14 34 32)" />
      </g>
      <path d="M24 27.500l1.700 3.400 3.700.5-2.700 2.600.6 3.700-3.300-1.800-3.300 1.800.6-3.700-2.700-2.600 3.700-.5z" fill="#0b0a1c" opacity=".75" />
    </svg>
  );
}

/** Stars (twinkling) behind a night screen. Pure CSS, so it costs nothing. */
export function Stars({ n = 26 }: { n?: number }) {
  const dots = Array.from({ length: n }, (_, i) => ({ x: (i * 53) % 100, y: (i * 37 + 11) % 62, d: (i % 7) * 0.45, s: 1 + (i % 3) }));
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
      {dots.map((d, i) => <span key={i} className="absolute rounded-full" style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.s, height: d.s, background: '#fff', animation: `oneTwinkle ${2.6 + d.d}s ${d.d}s infinite ease-in-out` }} />)}
    </div>
  );
}

export function Moon({ size = 120 }: { size?: number }) {
  return (
    <div aria-hidden style={{ width: size, height: size, position: 'relative', animation: 'oneFloat 6s ease-in-out infinite' }}>
      <div style={{ position: 'absolute', inset: -size * 0.35, borderRadius: '50%', background: 'radial-gradient(circle, rgba(255,224,138,.35) 0, transparent 62%)' }} />
      <svg width={size} height={size} viewBox="0 0 100 100" style={{ position: 'relative' }}>
        <defs><radialGradient id="oneMoonBig" cx="35%" cy="30%"><stop offset="0" stopColor="#fffbe0" /><stop offset="1" stopColor="#f3c14e" /></radialGradient></defs>
        <path d="M66 8a42 42 0 1 0 28 62A34 34 0 0 1 66 8z" fill="url(#oneMoonBig)" />
        <circle cx="42" cy="58" r="5" fill="#e0a93a" opacity=".45" /><circle cx="58" cy="76" r="3.500" fill="#e0a93a" opacity=".4" /><circle cx="30" cy="38" r="3" fill="#e0a93a" opacity=".35" />
      </svg>
    </div>
  );
}

export const KEYFRAMES = `
@keyframes oneTwinkle{0%,100%{opacity:.2}50%{opacity:1}}
@keyframes oneFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
@keyframes oneFlip{0%{transform:rotateY(90deg) scale(.9);opacity:.2}100%{transform:rotateY(0) scale(1);opacity:1}}
@keyframes onePop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}
@keyframes oneRise{0%{transform:translateY(14px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes oneGlow{0%,100%{box-shadow:0 0 0 0 var(--g,rgba(167,139,250,.0))}50%{box-shadow:0 0 22px 2px var(--g,rgba(167,139,250,.6))}}
@keyframes oneShake{0%,100%{transform:translateX(0)}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}
@keyframes oneSkull{0%{transform:scale(.2) rotate(-20deg);opacity:0}60%{transform:scale(1.4) rotate(6deg);opacity:1}100%{transform:scale(1)}}
@keyframes oneSwap{0%{transform:translateY(0) rotateY(0)}45%{transform:translateY(-14px) rotateY(90deg)}55%{transform:translateY(-14px) rotateY(-90deg)}100%{transform:translateY(0) rotateY(0)}}
`;

/**
 * A role card. Face down it is the card's back (a moon on violet); face up it is the role. Turning it over is a CSS flip,
 * so it works the same wherever it is used. `null` role = nothing known: always a back.
 */
export function RoleCard({ role, up = true, size = 'md', label, ring, dim, style, onClick, testId, anim }: {
  role: OneRole | null; up?: boolean; size?: 'xs' | 'sm' | 'md' | 'lg'; label?: ReactNode; ring?: string; dim?: boolean; style?: CSSProperties; onClick?: () => void; testId?: string; anim?: string;
}) {
  const W = { xs: 44, sm: 62, md: 92, lg: 150 }[size], H = Math.round(W * 1.42);
  const meta = role ? ROLE[role] : null;
  const face = up && meta;
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} data-testid={testId} data-role={face ? role : 'back'} className="relative flex-shrink-0 flex flex-col items-center justify-center"
      style={{
        width: W, height: H, borderRadius: Math.round(W * 0.13), overflow: 'hidden', opacity: dim ? 0.45 : 1, padding: 0,
        background: face ? `linear-gradient(160deg, ${meta!.color}33, rgba(20,16,48,.95) 70%)` : 'linear-gradient(160deg,#4c3aa8,#1b1545)',
        border: `${size === 'xs' ? 1.5 : 2}px solid ${ring ?? (face ? meta!.color : 'rgba(167,139,250,.6)')}`,
        boxShadow: ring ? `0 0 18px ${ring}88` : '0 6px 16px rgba(0,0,0,.35)',
        animation: anim, ...style,
      }}>
      {face ? (
        <>
          <span style={{ fontSize: W * 0.42, lineHeight: 1 }}>{meta!.emoji}</span>
          {size !== 'xs' && <span className="font-display font-black text-center" style={{ fontSize: Math.max(9, W * 0.135), color: '#fff', marginTop: 4, padding: '0 3px', lineHeight: 1.1 }}>{meta!.name}</span>}
          {size === 'lg' && <span className="font-mono" style={{ fontSize: 10.5, color: meta!.color, marginTop: 6 }}>{({ town: 'ქალაქი', mafia: 'მაფია', jester: 'ჯამბაზი' } as const)[meta!.team]}</span>}
        </>
      ) : (
        <span style={{ fontSize: W * 0.4, lineHeight: 1, opacity: 0.85 }}>🌙</span>
      )}
      {label && <span className="absolute font-mono" style={{ left: 0, right: 0, bottom: 2, fontSize: 9, textAlign: 'center', color: 'rgba(255,255,255,.7)' }}>{label}</span>}
    </Tag>
  );
}

/** A thing that updates every `ms` and re-renders the parent (for countdowns drawn from the state). */
export function useNow(ms = 250): number {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => setN(Date.now()), ms); return () => window.clearInterval(t); }, [ms]);
  return n;
}
