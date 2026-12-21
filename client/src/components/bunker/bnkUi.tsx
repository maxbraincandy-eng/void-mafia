import type { CSSProperties, ReactNode } from 'react';
import type { BnkCat } from '@/types/bnk';
import { CAT } from './bnkStrings';

export { C, TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own colours: hazard amber and radiation green on dark bunker steel. */
export const ACCENT = '#f5b301';
export const GREEN = '#7ee081';
export const RED = '#ff6b5e';
export const STEEL = 'rgba(255,255,255,0.07)';
export const PAGE_BG = 'radial-gradient(900px 520px at 85% -8%, #3d3a12 0, transparent 58%), radial-gradient(700px 460px at -5% 105%, #123821 0, transparent 60%), #0c0f0b';
export const DARK_BG = 'radial-gradient(900px 560px at 80% -8%, #3a1a14 0, transparent 55%), radial-gradient(700px 460px at -5% 105%, #1d2412 0, transparent 60%), #0b0c0a';
export const HAZARD = 'repeating-linear-gradient(-45deg, #f5b301 0 10px, #15130a 10px 20px)';

/** The mark of ბუნკერი on the hub's tile: a round steel bunker door with a hazard rim and the radiation trefoil. Nothing else is imported. */
export function BnkIcon({ size = 40 }: { size?: number }) {
  const blade = (rot: number) => <path key={rot} d="M24 24L16.500 11.200A15 15 0 0 1 31.500 11.200z" transform={`rotate(${rot} 24 24)`} fill="#15130a" />;
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <linearGradient id="bnkSky" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#3a3a14" /><stop offset="1" stopColor="#0c0f0b" /></linearGradient>
        <radialGradient id="bnkDoor" cx="40%" cy="35%"><stop offset="0" stopColor="#7d867a" /><stop offset="1" stopColor="#3a4038" /></radialGradient>
        <clipPath id="bnkRim"><circle cx="24" cy="24" r="19" /></clipPath>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#bnkSky)" stroke="#0c0f0b" strokeWidth="2" />
      <circle cx="24" cy="24" r="20" fill="#15130a" />
      <g clipPath="url(#bnkRim)"><g transform="rotate(-45 24 24)">{[0, 1, 2, 3, 4, 5].map(i => <rect key={i} x={-4 + i * 10} y="0" width="5" height="48" fill="#f5b301" />)}</g></g>
      <circle cx="24" cy="24" r="14.500" fill="url(#bnkDoor)" stroke="#15130a" strokeWidth="1.500" />
      <g transform="translate(24 24) scale(.62) translate(-24 -24)">
        <circle cx="24" cy="24" r="19" fill="#f5b301" />
        {[0, 120, 240].map(blade)}
        <circle cx="24" cy="24" r="4.200" fill="#f5b301" stroke="#15130a" strokeWidth="2.200" />
      </g>
      <circle cx="12" cy="12" r="1.100" fill="#0c0f0b" /><circle cx="36" cy="12" r="1.100" fill="#0c0f0b" /><circle cx="12" cy="36" r="1.100" fill="#0c0f0b" /><circle cx="36" cy="36" r="1.100" fill="#0c0f0b" />
    </svg>
  );
}

/** The big trefoil, for the title screens. */
export function Trefoil({ size = 90, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <div aria-hidden style={{ width: size, height: size, position: 'relative', animation: 'bnkPulse 4s ease-in-out infinite' }}>
      {glow && <div style={{ position: 'absolute', inset: -size * 0.3, borderRadius: '50%', background: 'radial-gradient(circle, rgba(245,179,1,.35) 0, transparent 62%)' }} />}
      <svg width={size} height={size} viewBox="0 0 48 48" style={{ position: 'relative' }}>
        <circle cx="24" cy="24" r="22" fill="#f5b301" stroke="#15130a" strokeWidth="2" />
        {[0, 120, 240].map(r => <path key={r} d="M24 24L15 9.400A17.500 17.500 0 0 1 33 9.400z" transform={`rotate(${r} 24 24)`} fill="#15130a" />)}
        <circle cx="24" cy="24" r="4.600" fill="#f5b301" stroke="#15130a" strokeWidth="2.400" />
      </svg>
    </div>
  );
}

export function HazardBar({ h = 6, style }: { h?: number; style?: CSSProperties }) {
  return <div aria-hidden style={{ height: h, background: HAZARD, opacity: 0.85, ...style }} />;
}

/** A dim "dust" layer for the dramatic screens. */
export function Dust({ n = 12 }: { n?: number }) {
  const dots = Array.from({ length: n }, (_, i) => ({ x: (i * 47) % 100, y: (i * 31 + 7) % 100, d: (i % 7) * 0.5, s: 1 + (i % 3) }));
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden">
      {dots.map((d, i) => <span key={i} className="absolute rounded-full" style={{ left: `${d.x}%`, top: `${d.y}%`, width: d.s, height: d.s, background: '#f5e7a8', animation: `bnkDrift ${6 + d.d * 2}s ${d.d}s infinite ease-in-out` }} />)}
    </div>
  );
}

export const KEYFRAMES = `
@keyframes bnkPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}}
@keyframes bnkDrift{0%,100%{opacity:.1;transform:translateY(0)}50%{opacity:.7;transform:translateY(-12px)}}
@keyframes bnkFlip{0%{transform:perspective(500px) rotateY(90deg) scale(.92);opacity:.3}60%{transform:perspective(500px) rotateY(-12deg) scale(1.04)}100%{transform:perspective(500px) rotateY(0) scale(1);opacity:1}}
@keyframes bnkRise{0%{transform:translateY(14px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes bnkPop{0%{transform:scale(.6);opacity:0}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
@keyframes bnkShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-7px) rotate(-2deg)}40%{transform:translateX(7px) rotate(2deg)}60%{transform:translateX(-5px)}80%{transform:translateX(5px)}}
@keyframes bnkOut{0%{filter:none;transform:scale(1)}30%{transform:scale(1.06)}100%{filter:grayscale(1) brightness(.6);transform:scale(.97)}}
@keyframes bnkBar{0%{width:0}100%{width:var(--w)}}
@keyframes bnkGlow{0%,100%{transform:scale(1)}50%{transform:scale(1.04)}}
@keyframes bnkType{0%{opacity:0;transform:translateY(8px)}100%{opacity:1;transform:translateY(0)}}
@keyframes bnkSpin{to{transform:rotate(360deg)}}
@keyframes bnkDoor{0%{transform:scaleX(1)}100%{transform:scaleX(.04)}}
@keyframes bnkBanner{0%{opacity:0;transform:translateY(-14px) scale(.94)}14%{opacity:1;transform:translateY(0) scale(1)}78%{opacity:1;transform:translateY(0) scale(1)}100%{opacity:0;transform:translateY(-8px) scale(.98)}}
`;

/** A small chip for a revealed card: the kind's emoji and its text, cut short. */
export function CardChip({ cat, text, full }: { cat: BnkCat; text: string; full?: boolean }) {
  const m = CAT[cat];
  return (
    <span className="inline-flex items-center" style={{ gap: 4, maxWidth: '100%', padding: '2px 7px', borderRadius: 10, fontSize: 11.5, lineHeight: 1.25, color: '#fff', background: `${m.color}26`, border: `1px solid ${m.color}66` }}>
      <span style={{ flexShrink: 0 }}>{m.emoji}</span>
      <span className={full ? '' : 'truncate'} style={{ minWidth: 0 }}>{text}</span>
    </span>
  );
}

/**
 * One of MY cards: its text (always readable to me) and whether the others can see it yet. A card that has just been opened
 * flips over once. In the reveal phase an unopened card carries the "გახსნა" button.
 */
export function MyCard({ cat, text, shown, onOpen, canOpen, label, w = 128, testId }: { cat: BnkCat; text: string; shown: boolean; onOpen?: () => void; canOpen?: boolean; label: { hidden: string; open: string; btn: string; blind?: string }; w?: number; testId?: string }) {
  const m = CAT[cat];
  const blind = !shown && !text; // hidden-own-cards mode: the server does not send the text of a card I have not opened
  return (
    <div data-testid={testId} data-shown={shown ? '1' : '0'} key={`${cat}-${shown}`} className="relative flex-shrink-0 flex flex-col"
      style={{ width: w, minHeight: 168, padding: '8px 9px 9px', borderRadius: 16, scrollSnapAlign: 'start', background: `linear-gradient(165deg, ${m.color}30, rgba(20,22,16,.96) 62%)`, border: `2px solid ${shown ? m.color : `${m.color}55`}`, boxShadow: shown ? `0 0 16px ${m.color}55` : '0 6px 14px rgba(0,0,0,.35)', animation: shown ? 'bnkFlip .7s both' : undefined }}>
      <div className="flex items-center" style={{ gap: 5 }}>
        <span style={{ fontSize: 19 }}>{m.emoji}</span>
        <span className="font-display font-black" style={{ fontSize: 11.5, color: m.color, letterSpacing: 0.2 }}>{m.name}</span>
      </div>
      {blind
        ? <div data-testid={testId ? `${testId}-blind` : undefined} className="flex-1 flex flex-col items-center justify-center text-center" style={{ gap: 4, margin: '8px 0 6px', borderRadius: 10, background: `repeating-linear-gradient(45deg, ${m.color}22 0 6px, rgba(0,0,0,.25) 6px 12px)`, border: `1px dashed ${m.color}77` }}>
          <span style={{ fontSize: 34, filter: 'saturate(.7)' }}>{m.emoji}</span>
          <span className="font-mono" style={{ fontSize: 9.5, color: 'rgba(255,255,255,.6)', padding: '0 4px' }}>🂠 {label.blind ?? ''}</span>
        </div>
        : <p className="font-display font-bold flex-1" style={{ fontSize: 12.5, lineHeight: 1.4, margin: '8px 0 6px', color: '#fff', overflowWrap: 'anywhere' }}>{text}</p>}
      {canOpen && !shown && onOpen
        ? <button onClick={onOpen} data-testid={`bnk-open-${cat}`} className="font-display font-black active:scale-95 transition-transform" style={{ height: 40, borderRadius: 12, fontSize: 13.5, color: '#1a1400', background: `linear-gradient(135deg,#ffd24a,${ACCENT})`, border: '1.5px solid rgba(255,255,255,.4)', animation: 'bnkGlow 1.6s infinite' }}>👁 {label.btn}</button>
        : <span className="font-mono text-center" style={{ fontSize: 10, color: shown ? m.color : 'rgba(255,255,255,.5)' }}>{shown ? `👁 ${label.open}` : `🔒 ${label.hidden}`}</span>}
    </div>
  );
}

export function Panel({ children, style, glow, testId }: { children: ReactNode; style?: CSSProperties; glow?: string; testId?: string }) {
  return <div data-testid={testId} style={{ borderRadius: 18, padding: '12px 14px', background: STEEL, border: `1px solid ${glow ?? 'rgba(255,255,255,0.14)'}`, boxShadow: glow ? `0 0 22px ${glow}33` : undefined, ...style }}>{children}</div>;
}
