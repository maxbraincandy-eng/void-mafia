import type { CSSProperties } from 'react';
import type { MfnRole } from '@/types/mfn';
import { ROLE } from './mfnStrings';

/**
 * მაფიის ღამე — the role cards: original bold silhouettes (one per role) on a parchment card. Everything is drawn here with plain SVG shapes;
 * the parchment is CSS gradients. `RoleArt` is the picture alone, `RoleCard` the card with its name ribbon.
 */

const INK = '#2a1a0c';
const PAPER = '#f4e7c3';

/** The silhouette of a role in a 100 x 100 box. `c` is the role's colour (accents), ink is always the dark brown. */
export function RoleArt({ role, size = 80 }: { role: MfnRole; size?: number }) {
  const c = ROLE[role].color;
  const body = <path d="M16 100 Q16 66 50 64 Q84 66 84 100 Z" fill={INK} />;
  const head = <circle cx="50" cy="44" r="15" fill={INK} />;
  const fedora = (col: string) => (
    <g>
      <ellipse cx="50" cy="35" rx="29" ry="6.5" fill={INK} />
      <path d="M31 34 Q31 14 50 14 Q69 14 69 34 Z" fill={INK} />
      <path d="M31.5 31 Q50 36 68.5 31 L69 34 Q50 40 31 34 Z" fill={col} />
    </g>
  );
  let art;
  switch (role) {
    case 'citizen':
      art = (<>{body}{head}<path d="M42 66 L50 78 L58 66" fill={PAPER} /><path d="M50 70 v14" stroke={c} strokeWidth="3" strokeLinecap="round" /></>);
      break;
    case 'mafia':
      art = (<>{body}{head}{fedora(c)}<path d="M50 66 L45 76 L50 96 L55 76 Z" fill={c} /><path d="M38 66 L50 78 L62 66" fill="none" stroke={PAPER} strokeWidth="3" strokeLinejoin="round" /></>);
      break;
    case 'don':
      art = (<>{body}{head}{fedora('#e8b923')}<rect x="35" y="41" width="30" height="7" rx="3" fill={PAPER} /><rect x="37" y="42.5" width="11" height="4" rx="1.5" fill={INK} /><rect x="52" y="42.5" width="11" height="4" rx="1.5" fill={INK} />
        <path d="M54 54 L70 50" stroke="#c98a3a" strokeWidth="3.4" strokeLinecap="round" /><path d="M72 46 q6 -6 1 -11 q6 3 3 12" fill="none" stroke={PAPER} strokeWidth="1.6" strokeLinecap="round" opacity=".85" />
        <circle cx="50" cy="80" r="4.6" fill={c} /><path d="M38 66 L50 78 L62 66" fill="none" stroke={PAPER} strokeWidth="3" strokeLinejoin="round" /></>);
      break;
    case 'police':
      art = (<>{body}{head}<path d="M30 38 Q30 18 50 18 Q70 18 70 38 Z" fill={INK} /><rect x="26" y="34" width="48" height="6" rx="3" fill={INK} /><path d="M34 33 h32" stroke={c} strokeWidth="3" /><circle cx="50" cy="26" r="4.4" fill="#e8b923" />
        <path d="M50 70 l3.4 7 7.6 1 -5.5 5.3 1.4 7.5 -6.9 -3.7 -6.9 3.7 1.4 -7.5 -5.5 -5.3 7.6 -1z" fill="#e8b923" /></>);
      break;
    case 'doctor':
      art = (<>{body}{head}<path d="M36 42 Q36 26 50 26 Q64 26 64 42 Q50 34 36 42 Z" fill={PAPER} /><circle cx="50" cy="31" r="5.5" fill="#cfd8e0" stroke={INK} strokeWidth="2" /><circle cx="50" cy="31" r="2" fill={INK} />
        <path d="M30 66 q-6 14 4 22 q10 4 12 -8" fill="none" stroke={c} strokeWidth="3" strokeLinecap="round" /><circle cx="47" cy="82" r="3" fill={c} />
        <rect x="53" y="72" width="16" height="5" rx="1.5" fill={c} /><rect x="58.5" y="66.5" width="5" height="16" rx="1.5" fill={c} /></>);
      break;
    case 'spy':
      art = (<>{body}<path d="M16 100 Q16 66 50 62 Q84 66 84 100 L74 100 L70 66 L30 66 L26 100 Z" fill="#14100a" /><path d="M26 66 L38 54 L50 70 L62 54 L74 66 L62 70 L50 78 L38 70 Z" fill={INK} stroke={c} strokeWidth="1.6" />
        <circle cx="50" cy="42" r="15" fill="#120c06" />{fedora(c)}<path d="M40 44 h20" stroke={PAPER} strokeWidth="3.2" strokeLinecap="round" /><circle cx="46" cy="44" r="1.6" fill={INK} /></>);
      break;
    case 'serial':
      art = (<>
        <path d="M14 100 Q14 62 50 60 Q86 62 86 100 Z" fill={INK} /><path d="M28 56 Q28 18 50 18 Q72 18 72 56 Q50 66 28 56 Z" fill={INK} /><path d="M38 52 Q38 32 50 32 Q62 32 62 52 Q50 58 38 52 Z" fill="#0d0805" />
        <circle cx="45" cy="44" r="2.4" fill={c} /><circle cx="56" cy="44" r="2.4" fill={c} />
        <g transform="rotate(32 70 70)"><rect x="66" y="46" width="7" height="30" rx="1.5" fill={PAPER} stroke={INK} strokeWidth="1.5" /><path d="M66 46 L69.5 36 L73 46 Z" fill={PAPER} stroke={INK} strokeWidth="1.5" strokeLinejoin="round" /><rect x="62" y="76" width="15" height="4.4" rx="1.5" fill={c} /><rect x="66.5" y="80" width="6" height="12" rx="2" fill={INK} /></g></>);
      break;
    case 'bulletproof':
      art = (<>
        <path d="M50 8 L86 20 V52 Q86 78 50 94 Q14 78 14 52 V20 Z" fill={INK} /><path d="M50 15 L79 25 V52 Q79 73 50 87 Q21 73 21 52 V25 Z" fill={c} opacity=".92" />
        <path d="M50 15 V87" stroke={INK} strokeWidth="3" /><path d="M21 44 H79" stroke={INK} strokeWidth="3" />
        <circle cx="35" cy="34" r="4.2" fill="#6e4a1c" stroke={INK} strokeWidth="1.5" /><path d="M32 31 l6 6 M38 31 l-6 6" stroke={INK} strokeWidth="1.1" /><circle cx="63" cy="60" r="4.2" fill="#6e4a1c" stroke={INK} strokeWidth="1.5" /></>);
      break;
    case 'cult':
    case 'cultist':
      art = (<>
        <path d="M10 100 Q14 58 50 54 Q86 58 90 100 Z" fill={INK} /><path d="M26 62 Q22 20 50 16 Q78 20 74 62 Q50 72 26 62 Z" fill={INK} /><path d="M35 58 Q33 34 50 31 Q67 34 65 58 Q50 66 35 58 Z" fill="#0b0705" />
        <path d="M50 36 L60 54 H40 Z" fill="none" stroke={c} strokeWidth="2.4" strokeLinejoin="round" /><ellipse cx="50" cy="47" rx="5.6" ry="3.4" fill={PAPER} /><circle cx="50" cy="47" r="2" fill={c} />
        {role === 'cult' && <path d="M50 4 l2.4 5 5.4 .8 -3.9 3.8 .9 5.3 -4.8 -2.6 -4.8 2.6 .9 -5.3 -3.9 -3.8 5.4 -.8z" fill={c} />}
        <path d="M28 90 q22 -12 44 0" fill="none" stroke={c} strokeWidth="2.6" strokeLinecap="round" /></>);
      break;
    case 'lady':
      art = (<>
        <path d="M18 100 Q18 68 50 66 Q82 68 82 100 Z" fill={INK} /><path d="M30 44 Q26 70 36 78 L36 50 Z M70 44 Q74 70 64 78 L64 50 Z" fill={INK} /><circle cx="50" cy="46" r="15" fill={INK} />
        <ellipse cx="50" cy="31" rx="35" ry="7" fill={INK} /><path d="M34 31 Q34 12 50 12 Q66 12 66 31 Z" fill={INK} /><path d="M34.5 28 Q50 33 65.5 28 L66 31 Q50 37 34 31 Z" fill={c} />
        <path d="M44 53 q6 -4 12 0 q-6 5 -12 0" fill={c} /><rect x="48.4" y="42" width="4.4" height="18" rx="2.2" fill={PAPER} stroke={INK} strokeWidth="1.2" transform="rotate(8 50 52)" />
        <path d="M18 78 h64" stroke={c} strokeWidth="0" /></>);
      break;
    default:
      art = <>{body}{head}</>;
  }
  return <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden style={{ display: 'block' }}>{art}</svg>;
}

export const PARCHMENT = 'radial-gradient(120% 90% at 28% 12%, #fbf1d3 0%, #efdcab 52%, #d9bf86 100%)';
const GRAIN = 'repeating-linear-gradient(115deg, rgba(120,80,20,.05) 0 2px, transparent 2px 7px)';

/** A role card on parchment: the picture, the name on a ribbon in the role's colour. `size` is the width in px. */
export function RoleCard({ role, size = 96, dim = false, mark, style }: { role: MfnRole; size?: number; dim?: boolean; mark?: string; style?: CSSProperties }) {
  const m = ROLE[role];
  const h = Math.round(size * 1.36);
  return (
    <div data-testid={`mfn-card-${role}`} style={{
      width: size, height: h, borderRadius: Math.max(8, size * 0.1), position: 'relative', flexShrink: 0, overflow: 'hidden', background: `${GRAIN}, ${PARCHMENT}`,
      border: '2px solid #7d5a26', boxShadow: '0 3px 10px rgba(0,0,0,.45), inset 0 0 0 3px rgba(125,90,38,.18), inset 0 0 22px rgba(120,80,20,.28)', opacity: dim ? 0.45 : 1, filter: dim ? 'grayscale(.7)' : undefined, ...style,
    }}>
      <div style={{ position: 'absolute', inset: 4, border: `1px solid ${m.color}66`, borderRadius: Math.max(6, size * 0.08), pointerEvents: 'none' }} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: size * 0.07, display: 'flex', justifyContent: 'center' }}><RoleArt role={role} size={size * 0.78} /></div>
      <div className="font-display font-black" style={{
        position: 'absolute', left: 0, right: 0, bottom: 0, height: Math.max(20, size * 0.3), display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 4px', textAlign: 'center',
        fontSize: Math.max(8.5, size * (m.name.length > 10 ? 0.095 : 0.125)), lineHeight: 1.05, color: '#fff', background: `linear-gradient(180deg, ${m.color}, ${m.color}cc)`, borderTop: '2px solid #3a2810', textShadow: '0 1px 2px rgba(0,0,0,.6)',
      }}>{m.name}</div>
      {mark && <span className="font-mono" style={{ position: 'absolute', top: 4, right: 4, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 9, fontSize: 10.5, color: '#2a1a0c', background: '#ffd447', border: '1.5px solid #7d5a26', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>{mark}</span>}
    </div>
  );
}

/** The hub / lobby icon: a moon over a fedora hat. */
export function MfnIcon({ size = 40 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="mfnSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b1f4a" /><stop offset="1" stopColor="#0b0c22" /></linearGradient>
        <linearGradient id="mfnMoon" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff3b8" /><stop offset="1" stopColor="#f2b53a" /></linearGradient>
      </defs>
      <rect x="2" y="2" width="60" height="60" rx="15" fill="url(#mfnSky)" stroke="#c9922e" strokeWidth="2" />
      <path d="M38 8 a15 15 0 1 0 12 22 a12.5 12.5 0 1 1 -12 -22 z" fill="url(#mfnMoon)" />
      <circle cx="14" cy="13" r="1.2" fill="#fff" /><circle cx="24" cy="22" r=".9" fill="#fff" /><circle cx="52" cy="40" r="1" fill="#fff" />
      <ellipse cx="32" cy="46" rx="22" ry="5.6" fill="#0a0a10" stroke="#e0384f" strokeWidth="1.2" />
      <path d="M17 45 Q17 28 32 28 Q47 28 47 45 Z" fill="#14141c" stroke="#e0384f" strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M17.5 42.5 Q32 47.5 46.5 42.5 L47 45 Q32 50 17 45 Z" fill="#e0384f" />
      <path d="M26 28 Q32 33 38 28" fill="none" stroke="#3a3a4a" strokeWidth="1.5" />
    </svg>
  );
}
