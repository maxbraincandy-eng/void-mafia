import { useId } from 'react';
import type { MfnRole } from '@/types/mfn';
import { ROLE } from './mfnStrings';

/**
 * მაფიის ღამე — the icons: the hub tile, the 24 px role badges, the phase / vote / nomination / claim icons and the shield, skull and tombstone.
 * One line weight (1.6 in a 24 box) and one palette: parchment, gold, crimson, ink.
 */
const INK = '#1b120b', PAPER = '#f4e7c3', GOLD = '#e8b923', RED = '#e0384f';
type IcoProps = { size?: number; color?: string; title?: string };
const svgp = (size: number) => ({ width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, style: { display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 } as const });
const stroke = { strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const sf = { ...stroke, fill: 'none' } as const;

/** The hub / lobby tile: a moon over a gothic skyline with a fedora in front. */
export function MfnIcon({ size = 40 }: { size?: number }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden style={{ display: 'block', flexShrink: 0 }}>
      <defs>
        <linearGradient id={u + 's'} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0a0c2a" /><stop offset=".6" stopColor="#23236a" /><stop offset="1" stopColor="#4a2f78" /></linearGradient>
        <radialGradient id={u + 'h'} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff3b8" stopOpacity=".7" /><stop offset="1" stopColor="#fff3b8" stopOpacity="0" /></radialGradient>
        <radialGradient id={u + 'm'} cx=".38" cy=".34" r=".8"><stop offset="0" stopColor="#fffbe0" /><stop offset=".6" stopColor="#ffe48a" /><stop offset="1" stopColor="#e8a82a" /></radialGradient>
        <linearGradient id={u + 'g'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff0a0" /><stop offset=".5" stopColor="#e8b923" /><stop offset="1" stopColor="#8a5a0a" /></linearGradient>
        <linearGradient id={u + 'f'} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#4a4a5c" /><stop offset="1" stopColor="#0a0a10" /></linearGradient>
        <clipPath id={u + 'c'}><rect x="3" y="3" width="58" height="58" rx="14" /></clipPath>
      </defs>
      <g clipPath={`url(#${u}c)`}>
        <rect width="64" height="64" fill={`url(#${u}s)`} />
        <circle cx="42" cy="22" r="22" fill={`url(#${u}h)`} />
        <circle cx="42" cy="22" r="11" fill={`url(#${u}m)`} />
        <g fill="#b8861e" opacity=".5"><circle cx="38.6" cy="19" r="2.2" /><circle cx="45.4" cy="25.4" r="2.8" /><circle cx="43" cy="16.4" r="1.4" /></g>
        <g fill="#fff"><circle cx="11" cy="12" r="1" /><circle cx="22" cy="20" r=".8" /><circle cx="17" cy="30" r=".7" /><circle cx="56" cy="40" r=".8" /><circle cx="28" cy="9" r=".7" /></g>
        <path d="M0 46 V38 L4 38 L4 33 L6 30 L8 33 L8 38 L13 38 L13 30 L15 24 L17 30 L17 38 L22 38 L22 34 L26 34 L26 38 L34 38 L34 31 L36 27 L38 31 L38 38 L44 38 L44 32 L48 32 L48 38 L54 38 L54 34 L56 31 L58 34 L58 38 L64 38 V64 H0Z" fill="#0a0a1c" />
        <g fill="#ffd36b"><rect x="14.4" y="31" width="1.4" height="2.2" rx=".6" /><rect x="35.2" y="33" width="1.4" height="2.2" rx=".6" /><rect x="5.4" y="35" width="1.2" height="2" rx=".5" /><rect x="55.4" y="35.4" width="1.2" height="2" rx=".5" /></g>
        <path d="M0 52 Q16 44 32 49 T64 47 V64 H0Z" fill="#8a7fc8" opacity=".25" />
        <ellipse cx="32" cy="49" rx="25" ry="6.4" fill={`url(#${u}f)`} stroke={RED} strokeWidth="1.2" />
        <path d="M16 47 Q15 27 32 26 Q49 27 48 47 Z" fill={`url(#${u}f)`} stroke={RED} strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M16.4 44 Q32 50 47.6 44 L48 47.4 Q32 53.6 16 47.4Z" fill={RED} />
        <path d="M26 27 Q32 33 38 27" fill="none" stroke="#6a6a7c" strokeWidth="1.4" />
        <path d="M21 31 Q23 28 27 27" fill="none" stroke="#fff" strokeWidth="1.2" opacity=".5" strokeLinecap="round" />
        <path d="M9 50 Q32 58 55 50" fill="none" stroke="#fff" strokeWidth="1" opacity=".18" />
      </g>
      <rect x="3" y="3" width="58" height="58" rx="14" fill="none" stroke={`url(#${u}g)`} strokeWidth="2.4" />
      <rect x="5.4" y="5.4" width="53.2" height="53.2" rx="12" fill="none" stroke="#fff" strokeWidth=".6" opacity=".25" />
    </svg>
  );
}

/** The glyph of a role in a 24 box (line art in parchment), drawn inside a round badge. */
function Glyph({ role }: { role: MfnRole }) {
  const p = { stroke: PAPER, ...sf };
  switch (role) {
    case 'citizen': return <g {...p}><circle cx="12" cy="9.4" r="3.6" /><path d="M5 20 Q5 14 12 14 Q19 14 19 20" /><path d="M8.4 7.4 Q9 4.6 12 4.6 Q15 4.6 15.6 7.4" strokeWidth="1.2" /></g>;
    case 'mafia': return <g {...p}><path d="M7 13 Q7 6 12 6 Q17 6 17 13" /><path d="M3.6 14.4 Q4 12.6 7 13 L17 13 Q20 12.6 20.4 14.4 Q20 17.4 12 17.4 Q4 17.4 3.6 14.4Z" /><path d="M7.2 11.6 H16.8" stroke={RED} strokeWidth="2" /></g>;
    case 'don': return <g {...p}><path d="M7 11 Q7 4.6 12 4.6 Q17 4.6 17 11" /><path d="M3.6 12 Q4 10.4 7 10.8 H17 Q20 10.4 20.4 12 Q20 14.6 12 14.6 Q4 14.6 3.6 12Z" /><path d="M7.2 9.4 H16.8" stroke={GOLD} strokeWidth="2" /><path d="M12 18 L8.6 16.4 V20.4Z M12 18 L15.4 16.4 V20.4Z" fill={RED} stroke={RED} strokeWidth="1" /><circle cx="12" cy="18.4" r="1.2" fill={PAPER} stroke="none" /></g>;
    case 'police': return <g {...p}><path d="M5 13 Q5 6 12 6 Q19 6 19 13Z" /><path d="M4.4 13 H19.6 L18.4 16.4 Q12 18.4 5.6 16.4Z" /><path d="M12 8.4 L13 10.6 L15.4 10.8 L13.6 12.2 L14.2 14.4 L12 13.2 L9.8 14.4 L10.4 12.2 L8.6 10.8 L11 10.6Z" fill={GOLD} stroke={GOLD} strokeWidth=".8" /></g>;
    case 'doctor': return <g {...p}><rect x="4.4" y="9.6" width="15.2" height="4.8" rx="1.4" fill={PAPER} stroke="none" /><rect x="9.6" y="4.4" width="4.8" height="15.2" rx="1.4" fill={PAPER} stroke="none" /></g>;
    case 'spy': return <g {...p}><path d="M3.6 10 H20.4" /><path d="M4.6 10 Q4.6 16 8.2 16 Q11 16 11 12 M13 12 Q13 16 15.8 16 Q19.4 16 19.4 10" fill={PAPER} /><path d="M11 11.6 Q12 10.6 13 11.6" /></g>;
    case 'serial': return <g {...p}><path d="M12 3.4 L14.4 7 V14 H9.6 V7Z" fill={PAPER} /><path d="M7 14 H17" strokeWidth="2" stroke={GOLD} /><path d="M12 14 V20.4" strokeWidth="2.2" /></g>;
    case 'bulletproof': return <g {...p}><path d="M12 3.4 L19 6 V12 Q19 17.4 12 20.6 Q5 17.4 5 12 V6Z" fill="rgba(244,231,195,.15)" /><path d="M12 3.8 V20 M5.6 11 H18.4" strokeWidth="1.2" /></g>;
    case 'cult': case 'cultist': return <g {...p}><path d="M12 3.6 L20 18.4 H4Z" /><path d="M7.8 13.4 Q12 9.6 16.2 13.4 Q12 17.4 7.8 13.4Z" fill="none" /><circle cx="12" cy="13.4" r="1.7" fill={PAPER} stroke="none" /></g>;
    case 'lady': return <g {...p}><path d="M4.4 12.4 Q8 8.6 12 10.6 Q16 8.6 19.6 12.4 Q16 18.4 12 17 Q8 18.4 4.4 12.4Z" fill={'#ff7eb6'} stroke={PAPER} strokeWidth="1.2" /><path d="M4.8 12.6 Q12 14.4 19.2 12.6" strokeWidth="1" /><path d="M12 4 V11" strokeWidth="2.4" /></g>;
    default: return <circle cx="12" cy="12" r="4" {...p} />;
  }
}

/** A 24 px role badge: a round ink coin tinted with the role's colour and ringed in gold. */
export function RoleIcon({ role, size = 24, dim = false }: { role: MfnRole; size?: number; dim?: boolean }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '');
  const c = ROLE[role].color;
  return (
    <svg {...svgp(size)} style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, opacity: dim ? 0.5 : 1 }} data-testid={`mfn-ico-${role}`}>
      <defs><radialGradient id={u} cx=".35" cy=".28" r=".9"><stop offset="0" stopColor={c} stopOpacity=".85" /><stop offset=".55" stopColor="#24160c" /><stop offset="1" stopColor="#0c0704" /></radialGradient></defs>
      <circle cx="12" cy="12" r="11.2" fill={`url(#${u})`} stroke={GOLD} strokeWidth="1.4" />
      <circle cx="12" cy="12" r="9.4" fill="none" stroke={c} strokeWidth=".6" opacity=".7" />
      <g transform="translate(3.6 3.6) scale(.7)"><Glyph role={role} /></g>
    </svg>
  );
}

export function SunIcon({ size = 20, color = GOLD }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <circle cx="12" cy="12" r="4.4" fill={color} stroke={INK} strokeWidth=".8" />
      <g stroke={color} {...sf}>{Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return <path key={i} d={`M${(12 + Math.cos(a) * 7).toFixed(1)} ${(12 + Math.sin(a) * 7).toFixed(1)} L${(12 + Math.cos(a) * (i % 2 ? 9 : 10.4)).toFixed(1)} ${(12 + Math.sin(a) * (i % 2 ? 9 : 10.4)).toFixed(1)}`} />; })}</g>
    </svg>
  );
}
export function MoonIcon({ size = 20, color = '#fff0b0' }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <path d="M15.4 3.4 A9 9 0 1 0 20.6 15 A7.2 7.2 0 1 1 15.4 3.4Z" fill={color} stroke={INK} strokeWidth=".8" strokeLinejoin="round" />
      <circle cx="9.4" cy="12.4" r="1.2" fill="#c9a845" opacity=".6" /><circle cx="12.4" cy="17" r=".9" fill="#c9a845" opacity=".6" />
      <path d="M19 4.4 l.6 1.4 1.4 .6 -1.4 .6 -.6 1.4 -.6 -1.4 -1.4 -.6 1.4 -.6z" fill={PAPER} />
    </svg>
  );
}
/** A ballot dropping into a box. */
export function VoteIcon({ size = 18, color = GOLD }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <path d="M4 11 H20 V20 Q20 21 19 21 H5 Q4 21 4 20Z" fill="rgba(232,185,35,.16)" stroke={color} {...stroke} />
      <path d="M9 11 H15" stroke={color} {...sf} strokeWidth={2.4} />
      <path d="M7.6 8 V3.6 Q7.6 3 8.2 3 H15.8 Q16.4 3 16.4 3.6 V8" fill={PAPER} stroke={INK} strokeWidth=".8" />
      <path d="M10 5.4 L11.4 6.8 L14 4.2" fill="none" stroke={RED} strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
/** A target ring: nomination. */
export function NominateIcon({ size = 18, color = RED }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <circle cx="12" cy="12" r="8.4" stroke={color} {...sf} /><circle cx="12" cy="12" r="4.4" stroke={color} {...sf} /><circle cx="12" cy="12" r="1.4" fill={color} />
      <path d="M12 1.6 V5 M12 19 V22.4 M1.6 12 H5 M19 12 H22.4" stroke={color} {...sf} />
    </svg>
  );
}
/** A speech bubble holding a small card: "I am ...". */
export function ClaimIcon({ size = 18, color = GOLD }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <path d="M4 4.4 Q4 3 5.4 3 H18.6 Q20 3 20 4.4 V14.6 Q20 16 18.6 16 H11 L6.4 20.4 V16 H5.4 Q4 16 4 14.6Z" fill="rgba(232,185,35,.14)" stroke={color} {...stroke} />
      <rect x="8.6" y="5.4" width="6.8" height="8" rx="1" fill={PAPER} stroke={INK} strokeWidth=".8" /><path d="M10 8.4 H14 M10 10.4 H13" stroke={INK} strokeWidth=".9" strokeLinecap="round" />
    </svg>
  );
}
export function ShieldIcon({ size = 18, color = '#8fa3b8' }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <path d="M12 2.6 L20 5.6 V12 Q20 18 12 21.6 Q4 18 4 12 V5.6Z" fill="rgba(143,163,184,.22)" stroke={color} {...stroke} /><path d="M12 6 V18 M7 11 H17" stroke={color} {...stroke} strokeWidth={1.2} />
    </svg>
  );
}
export function SkullIcon({ size = 18, color = PAPER }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <path d="M12 2.8 C7 2.8 4.4 6 4.4 10 C4.4 12.8 5.8 14.4 7.4 15.4 V18.6 H16.6 V15.4 C18.2 14.4 19.6 12.8 19.6 10 C19.6 6 17 2.8 12 2.8Z" fill="rgba(244,231,195,.16)" stroke={color} {...stroke} />
      <circle cx="9" cy="10.4" r="1.9" fill={color} /><circle cx="15" cy="10.4" r="1.9" fill={color} /><path d="M12 12.6 L10.8 14.4 H13.2Z" fill={color} />
      <path d="M10 18.6 V21 M12 18.6 V21 M14 18.6 V21" stroke={color} {...sf} strokeWidth={1.3} />
    </svg>
  );
}
export function TombIcon({ size = 18, color = '#9a9db3' }: IcoProps) {
  return (
    <svg {...svgp(size)}>
      <path d="M5.4 21 V10 Q5.4 3.4 12 3.4 Q18.6 3.4 18.6 10 V21Z" fill="rgba(154,157,179,.18)" stroke={color} {...stroke} />
      <path d="M12 7 V14 M9 9.6 H15" stroke={color} {...sf} /><path d="M2.6 21 H21.4" stroke={color} {...sf} />
    </svg>
  );
}

/** The night actions: a bullet, a magnifier, a syringe, a spiral, a hushed mouth. */
export function ActIcon({ kind, size = 18 }: { kind: 'kill' | 'check' | 'heal' | 'convert' | 'silence'; size?: number }) {
  return (
    <svg {...svgp(size)}>
      {kind === 'kill' && <g><path d="M9 4.4 Q12 1.4 15 4.4 V14 H9Z" fill="#e8b923" stroke={INK} strokeWidth=".8" strokeLinejoin="round" /><rect x="8.4" y="14" width="7.2" height="6.4" rx="1" fill="#c98a3a" stroke={INK} strokeWidth=".8" /><path d="M10.6 5.4 V13" stroke="#fff" strokeWidth="1" opacity=".6" strokeLinecap="round" /><path d="M8.4 16.4 H15.6" stroke={INK} strokeWidth=".8" /></g>}
      {kind === 'check' && <g><circle cx="10" cy="10" r="6" fill="rgba(143,200,255,.2)" stroke={PAPER} {...stroke} /><path d="M14.4 14.4 L20.4 20.4" stroke={GOLD} {...stroke} strokeWidth={2.6} /><path d="M7 8.4 Q8 6.6 10 6.4" fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" opacity=".7" /></g>}
      {kind === 'heal' && <g transform="rotate(45 12 12)"><rect x="9.4" y="4" width="5.2" height="11" rx="1.2" fill="rgba(47,210,160,.25)" stroke="#2fd2a0" {...stroke} /><path d="M12 15 V21" stroke={PAPER} {...stroke} /><path d="M8 4 H16 M10.6 1.6 H13.4" stroke={PAPER} {...stroke} /><path d="M9.4 9 H14.6" stroke="#2fd2a0" strokeWidth="1.2" /></g>}
      {kind === 'convert' && <path d="M12 12 m0 0 q2.6 -.2 2.6 -2.6 q0 -4 -4.6 -4 q-6 0 -6 6.2 q0 7 7.4 7 q8 0 8 -8 q0 -5.4 -4.4 -7.6" fill="none" stroke="#35d0e6" {...stroke} strokeWidth={1.8} />}
      {kind === 'silence' && <g><path d="M3.6 12 Q8 7.6 12 9.8 Q16 7.6 20.4 12 Q16 18 12 16.6 Q8 18 3.6 12Z" fill="#ff7eb6" stroke={PAPER} strokeWidth="1.2" strokeLinejoin="round" /><path d="M4 12.2 Q12 14.2 20 12.2" fill="none" stroke={INK} strokeWidth=".9" opacity=".6" /><path d="M12 2.6 V9.4" stroke={PAPER} {...stroke} strokeWidth={2.4} /></g>}
    </svg>
  );
}
