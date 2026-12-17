import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export { TimeBar, fmtSecs, useLeft, useTick } from '../gallery/galUi';

/** The game's own palette: near-black, deep crimson, bone and ash — with one candle flame of gold. */
export const C = {
  ink: '#eadfce', mute: '#a89c90', line: 'rgba(234,223,206,0.18)', panel: 'rgba(234,223,206,0.06)', panel2: 'rgba(234,223,206,0.11)',
  red: '#ff4155', gold: '#f5c76b', green: '#8fd6a6', deep: '#07050a',
};
export const ACCENT = '#d92b43';
export const BONE = '#eadfce';
export const EMBER = '#f5c76b';
export const BLOOD = '#8a0f1f';
export const GLOW = '#ff2a3d';
export const PAGE_BG = 'radial-gradient(760px 520px at 50% -8%, #3c0712 0, transparent 62%), radial-gradient(520px 420px at 100% 100%, #1d0509 0, transparent 60%), #07050a';
export const DAY_BG = 'radial-gradient(760px 520px at 50% -8%, #2c1612 0, transparent 62%), radial-gradient(520px 420px at 0% 100%, #1a0a10 0, transparent 60%), #0d0809';

/** The mark of აზაზელი on the hub's tile: a horned silhouette with two glowing red eyes in the dark. Nothing else is imported. */
export function OneIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
      <defs>
        <radialGradient id="azBg" cx="50%" cy="38%" r="75%"><stop offset="0" stopColor="#4a0914" /><stop offset="0.6" stopColor="#1a0408" /><stop offset="1" stopColor="#060205" /></radialGradient>
        <radialGradient id="azEye" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffd2c2" /><stop offset="0.35" stopColor="#ff3a3a" /><stop offset="1" stopColor="#ff1a2a" stopOpacity="0" /></radialGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="11" fill="url(#azBg)" stroke="#000" strokeWidth="2" />
      <ellipse cx="24" cy="26" rx="16" ry="15" fill="#ff1f33" opacity=".1" />
      <path d="M13 14c-4-1-7-5-7-9 4 0 8 2 10 6z" fill="#0a0305" stroke="#2a0a10" strokeWidth=".8" strokeLinejoin="round" />
      <path d="M35 14c4-1 7-5 7-9-4 0-8 2-10 6z" fill="#0a0305" stroke="#2a0a10" strokeWidth=".8" strokeLinejoin="round" />
      <path d="M24 10c-8 0-13 5-13 12 0 6 3 10 6 12l2 8h10l2-8c3-2 6-6 6-12 0-7-5-12-13-12z" fill="#0a0305" stroke="#2a0a10" strokeWidth=".8" strokeLinejoin="round" />
      <ellipse cx="18" cy="22" rx="5.5" ry="4.6" fill="url(#azEye)" /><ellipse cx="30" cy="22" rx="5.5" ry="4.6" fill="url(#azEye)" />
      <path d="M14.600 22.600q3.400-3.200 6.800 0q-3.400 2.200-6.800 0z" fill="#ff2a3d" /><path d="M26.600 22.600q3.400-3.200 6.800 0q-3.400 2.200-6.800 0z" fill="#ff2a3d" />
      <circle cx="18" cy="22.200" r="1" fill="#fff0e8" /><circle cx="30" cy="22.200" r="1" fill="#fff0e8" />
      <path d="M19 33q5 3 10 0" fill="none" stroke="#4a0a14" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}

/** A pair of glowing eyes in the dark: the motif of the game. */
export function Eyes({ size = 60, blink = true, style }: { size?: number; blink?: boolean; style?: CSSProperties }) {
  return (
    <svg width={size} height={size * 0.4} viewBox="0 0 100 40" aria-hidden style={{ overflow: 'visible', animation: blink ? 'azBlink 6s infinite' : undefined, filter: `drop-shadow(0 0 ${size * 0.12}px ${GLOW})`, ...style }}>
      <path d="M6 22q18-22 38 0q-19 14-38 0z" fill={GLOW} /><path d="M56 22q18-22 38 0q-19 14-38 0z" fill={GLOW} />
      <ellipse cx="25" cy="20" rx="3.200" ry="6" fill="#fff0e8" /><ellipse cx="75" cy="20" rx="3.200" ry="6" fill="#fff0e8" />
    </svg>
  );
}

/** A little candle with a flame that flickers. */
export function Candle({ size = 28, lit = true }: { size?: number; lit?: boolean }) {
  return (
    <svg width={size} height={size * 1.4} viewBox="0 0 20 28" aria-hidden style={{ overflow: 'visible' }}>
      {lit && <circle cx="10" cy="7" r="9" fill={EMBER} opacity=".18" style={{ animation: 'azFlicker 1.7s infinite' }} />}
      <rect x="6" y="12" width="8" height="14" rx="1.500" fill="#e9dcc3" stroke="#0b0508" strokeWidth="1" />
      <rect x="5" y="25" width="10" height="2" rx="1" fill="#6b4a2a" />
      {lit && <path d="M10 2c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7z" fill={EMBER} style={{ transformOrigin: '10px 9px', animation: 'azFlicker 1.3s infinite' }} />}
      {lit && <path d="M10 5c1.500 1.700 2 2.800 2 4a2 2 0 0 1-4 0c0-1.200.5-2.300 2-4z" fill="#fff4cf" />}
    </svg>
  );
}

/** A small candle drawn in SVG: the 🕯 emoji is missing from many phones' fonts (an empty box), so the game never uses it as text. */
export function Flame({ size = 14, color = EMBER, style }: { size?: number; color?: string; style?: CSSProperties }) {
  return (
    <svg width={size * 0.62} height={size} viewBox="0 0 10 16" aria-hidden data-testid="one-flame" style={{ display: 'inline-block', verticalAlign: '-0.16em', flexShrink: 0, ...style }}>
      <path d="M5 .6c1.900 1.900 2.600 3.100 2.600 4.300a2.600 2.600 0 0 1-5.200 0C2.400 3.700 3.100 2.500 5 .6z" fill={color} />
      <rect x="1.800" y="7.600" width="6.400" height="7" rx="1" fill="#e9dcc3" />
      <rect x="1" y="14.200" width="8" height="1.500" rx=".7" fill="#8a6a3a" />
    </svg>
  );
}
/** A string that may hold 🕯: each one becomes the SVG candle. */
export function fl(text: string, size = 14): ReactNode {
  if (!text.includes('🕯')) return text;
  const parts = text.split('🕯');
  return <>{parts.map((t, i) => <span key={i}>{i > 0 && <Flame size={size} />}{t}</span>)}</>;
}
/** The emoji of a role, with the candle drawn. */
export function RoleGlyph({ emoji, size = 24 }: { emoji: string; size?: number }) {
  return emoji === '🕯' ? <Flame size={size} /> : <span style={{ fontSize: size, lineHeight: 1 }}>{emoji}</span>;
}

/** Drifting mist (pure CSS gradients) and a vignette: the air of every screen. */
export function Mist({ strong = false }: { strong?: boolean }) {
  const blob = (left: string, top: string, w: number, dur: number, delay: number, col: string): CSSProperties => ({
    position: 'absolute', left, top, width: w, height: w * 0.55, borderRadius: '50%', opacity: strong ? 0.9 : 0.55,
    background: `radial-gradient(closest-side, ${col}, transparent)`, animation: `azDrift ${dur}s ${delay}s ease-in-out infinite alternate`,
  });
  return (
    <div aria-hidden className="absolute inset-0 pointer-events-none overflow-hidden" data-testid="one-mist">
      <div style={blob('-30%', '58%', 520, 26, 0, 'rgba(120,80,80,.20)')} />
      <div style={blob('30%', '14%', 460, 34, -8, 'rgba(90,60,70,.16)')} />
      <div style={blob('-10%', '82%', 560, 30, -14, 'rgba(110,70,70,.22)')} />
      <div style={{ position: 'absolute', inset: 0, background: 'radial-gradient(ellipse at 50% 45%, transparent 45%, rgba(0,0,0,.72) 100%)' }} />
    </div>
  );
}

/** The ritual circle: a pentagram in a ring, glowing when the demon moves. */
export function Sigil({ size = 300, glow = false, spin = true, style }: { size?: number; glow?: boolean; spin?: boolean; style?: CSSProperties }) {
  const pts = Array.from({ length: 5 }, (_, k) => { const a = (-90 + 144 * k) * Math.PI / 180; return `${50 + 34 * Math.cos(a)},${50 + 34 * Math.sin(a)}`; }).join(' ');
  const col = glow ? GLOW : '#7a1d28';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden data-glow={glow ? '1' : '0'} style={{ position: 'absolute', left: 0, top: 0, filter: glow ? `drop-shadow(0 0 7px ${GLOW})` : 'drop-shadow(0 0 2px #3a0810)', transition: 'filter .6s', animation: glow ? 'azSigil 1.4s ease-in-out infinite' : undefined, ...style }}>
      <g style={{ transformOrigin: '50px 50px', animation: spin ? 'azSpin 90s linear infinite' : undefined }}>
        <circle cx="50" cy="50" r="46" fill="none" stroke={col} strokeWidth=".7" style={{ transition: 'stroke .6s' }} />
        <circle cx="50" cy="50" r="41" fill="none" stroke={col} strokeWidth=".35" strokeDasharray="1.2 2" style={{ transition: 'stroke .6s' }} />
        <polygon points={pts} fill="none" stroke={col} strokeWidth={glow ? 0.9 : 0.55} strokeLinejoin="round" style={{ transition: 'stroke .6s' }} />
      </g>
    </svg>
  );
}

/** Where slot i of n sits on the ring, in percent of its box. */
export function ringPos(i: number, n: number, r = 36): { x: number; y: number } {
  const a = (-90 + (360 * i) / Math.max(1, n)) * Math.PI / 180;
  return { x: 50 + r * Math.cos(a), y: 50 + r * Math.sin(a) };
}

/** A faceless person: a dark head and shoulders. */
export function Silhouette({ size = 40, lit = false }: { size?: number; lit?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden style={{ filter: lit ? `drop-shadow(0 0 6px ${GLOW})` : undefined }}>
      <path d="M20 4a7 7 0 1 1 0 14a7 7 0 0 1 0-14zM6 38c0-9 6-14 14-14s14 5 14 14z" fill="#150a0e" stroke={lit ? GLOW : 'rgba(234,223,206,.3)'} strokeWidth="1.200" strokeLinejoin="round" />
    </svg>
  );
}

/** A glowing red orb. `at` is a point on the ring (percent), null = hidden. */
export function Orb({ at, size = 22, color = GLOW, fade = false }: { at: { x: number; y: number } | null; size?: number; color?: string; fade?: boolean }) {
  return (
    <div aria-hidden data-testid="one-orb" style={{
      position: 'absolute', left: `${at?.x ?? 50}%`, top: `${at?.y ?? 50}%`, width: size, height: size, margin: `${-size / 2}px 0 0 ${-size / 2}px`, borderRadius: '50%',
      background: `radial-gradient(circle at 40% 35%, #fff2ea 0, ${color} 38%, ${color}00 74%)`, boxShadow: `0 0 18px 6px ${color}99`,
      opacity: at && !fade ? 1 : 0, transform: fade ? 'scale(.3)' : 'scale(1)', transition: 'left .6s cubic-bezier(.55,0,.25,1), top .6s cubic-bezier(.55,0,.25,1), opacity .6s, transform .8s', animation: 'azOrb 1.1s ease-in-out infinite', pointerEvents: 'none', zIndex: 3,
    }} />
  );
}

export function RiteButton({ children, onClick, disabled, tone = 'main', testId, style, sub }: { children: ReactNode; onClick: () => void; disabled?: boolean; tone?: 'main' | 'ghost' | 'candle'; testId?: string; style?: CSSProperties; sub?: string }) {
  const bg = tone === 'main' ? 'linear-gradient(135deg,#c1243a,#6e0f1d)' : tone === 'candle' ? 'linear-gradient(135deg,#f5c76b,#b97a22)' : 'rgba(234,223,206,.07)';
  const ink = tone === 'candle' ? '#241204' : '#fff3ea';
  return (
    <button onClick={onClick} disabled={disabled} data-testid={testId} className="font-display font-black active:scale-[0.97] transition-transform disabled:opacity-40"
      style={{ minHeight: 48, padding: sub ? '8px 16px' : '0 16px', borderRadius: 16, fontSize: 15, color: ink, background: bg, border: `1.5px solid ${tone === 'ghost' ? C.line : 'rgba(255,255,255,.2)'}`, boxShadow: tone === 'main' ? '0 0 22px rgba(217,43,67,.28)' : undefined, ...style }}>
      {children}
      {sub && <span className="font-mono block" style={{ fontSize: 10.5, fontWeight: 500, opacity: 0.8, marginTop: 1, whiteSpace: 'normal', lineHeight: 1.3 }}>{sub}</span>}
    </button>
  );
}

export function Panel({ children, style, tone }: { children: ReactNode; style?: CSSProperties; tone?: 'me' | 'red' }) {
  return (
    <div style={{ borderRadius: 16, padding: '10px 12px', background: tone === 'me' ? 'rgba(217,43,67,.14)' : C.panel, border: `1px solid ${tone === 'me' ? 'rgba(255,65,85,.55)' : tone === 'red' ? 'rgba(255,65,85,.4)' : C.line}`, ...style }}>{children}</div>
  );
}
export function SmallLabel({ children }: { children: ReactNode }) {
  return <p className="font-mono uppercase" style={{ fontSize: 11, letterSpacing: 2, color: C.mute, margin: '4px 0 8px' }}>{children}</p>;
}

export const KEYFRAMES = `
@keyframes azDrift{0%{transform:translateX(-6%) translateY(0)}100%{transform:translateX(16%) translateY(-4%)}}
@keyframes azFlicker{0%,100%{opacity:.95;transform:scale(1)}18%{opacity:.7;transform:scale(.94) translateX(.4px)}37%{opacity:1;transform:scale(1.05)}55%{opacity:.78;transform:scale(.97) translateX(-.4px)}74%{opacity:1;transform:scale(1.03)}}
@keyframes azBlink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.08)}}
@keyframes azSpin{to{transform:rotate(360deg)}}
@keyframes azSigil{0%,100%{opacity:.85}50%{opacity:1}}
@keyframes azOrb{0%,100%{filter:brightness(1)}50%{filter:brightness(1.35)}}
@keyframes azPulse{0%,100%{opacity:0;box-shadow:inset 0 0 110px 20px rgba(190,20,40,.34)}50%{opacity:1;box-shadow:inset 0 0 110px 20px rgba(190,20,40,.34)}}
@keyframes azFlip{0%{transform:rotateY(90deg) scale(.88);opacity:.2}60%{transform:rotateY(-8deg) scale(1.03);opacity:1}100%{transform:rotateY(0) scale(1)}}
@keyframes azRise{0%{transform:translateY(14px);opacity:0}100%{transform:translateY(0);opacity:1}}
@keyframes azPop{0%{transform:scale(.6);opacity:0}60%{transform:scale(1.08);opacity:1}100%{transform:scale(1)}}
@keyframes azShake{0%,100%{transform:translateX(0)}20%{transform:translateX(-4px)}40%{transform:translateX(4px)}60%{transform:translateX(-3px)}80%{transform:translateX(3px)}}
@keyframes azGlitch{0%,86%,100%{transform:none;text-shadow:0 0 12px rgba(255,42,61,.55)}88%{transform:translateX(-3px) skewX(-6deg);text-shadow:3px 0 #00e5ff,-3px 0 #ff2a3d}91%{transform:translateX(3px) skewX(5deg);text-shadow:-3px 0 #00e5ff,3px 0 #ff2a3d}94%{transform:translateX(-1px);text-shadow:2px 0 #ff2a3d}}
@keyframes azFlash{0%{opacity:0}12%{opacity:.95}100%{opacity:0}}
@keyframes azBreath{0%,100%{transform:scale(1)}50%{transform:scale(1.025)}}
@keyframes azFog{0%{transform:translateY(-8%);opacity:.0}100%{transform:translateY(0);opacity:1}}
@keyframes azRedPulse{0%,100%{opacity:.4;box-shadow:inset 0 0 160px 40px rgba(220,20,40,.6)}50%{opacity:1;box-shadow:inset 0 0 160px 40px rgba(220,20,40,.6)}}
@keyframes azBlink2{0%,100%{opacity:1}50%{opacity:.25}}
@keyframes azFade{0%{opacity:0}100%{opacity:1}}
@keyframes azGlow{0%,100%{box-shadow:0 0 0 0 rgba(255,42,61,0)}50%{box-shadow:0 0 22px 2px rgba(255,42,61,.55)}}
@media (prefers-reduced-motion: reduce){[data-az] *{animation-duration:.001s!important;animation-iteration-count:1!important}}
`;

/** A thing that updates every `ms` and re-renders the parent (for countdowns drawn from the state). */
export function useNow(ms = 250): number {
  const [n, setN] = useState(Date.now());
  useEffect(() => { const t = window.setInterval(() => { if (!document.hidden) setN(Date.now()); }, ms); return () => window.clearInterval(t); }, [ms]);
  return n;
}
