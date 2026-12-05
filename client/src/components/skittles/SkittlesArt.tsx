import { useId, type CSSProperties } from 'react';
import type { Mood } from './skittlesLogic';

/**
 * Skittles himself: the striped hat, the shades, the smirk.
 *
 * Drawn rather than an emoji because he is the whole joke — the glasses slip when somebody beats
 * him and he hops when he takes the chair. Every id inside is made unique per instance: the same
 * SVG appears on the hub tile and in the game at once, and two documents' worth of `#hat` is one
 * clip-path too many.
 */

const RED = '#ff4d5e', ORANGE = '#ff9f1c', YELLOW = '#ffd93d', GREEN = '#3ddc84', PURPLE = '#9b5de5';

export function SkittlesFigure({ mood, tick, style, className }: { mood: Mood; tick: number; style?: CSSProperties; className?: string }) {
  const uid = useId().replace(/:/g, '');
  const shock = mood === 'shock';
  return (
    <svg viewBox="0 0 200 210" role="img" aria-label="სკიტლსი" className={className} style={{ overflow: 'visible', ...style }}>
      <defs>
        <clipPath id={`${uid}hood`}><path d="M30 210 C30 150 60 132 100 132 C140 132 170 150 170 210Z" /></clipPath>
        <clipPath id={`${uid}hat`}><path d="M48 82 C48 36 76 22 100 22 C124 22 152 36 152 82Z" /></clipPath>
      </defs>
      <ellipse cx="100" cy="205" rx="70" ry="6" fill="#000" opacity=".35" />
      {/* Keyed by the tick so the hop starts again every time he wins, not only the first. */}
      <g key={tick} className={mood === 'win' ? 'sk-hop' : undefined}>
        <g clipPath={`url(#${uid}hood)`}>
          <rect x="0" y="130" width="200" height="16" fill={RED} /><rect x="0" y="146" width="200" height="16" fill={ORANGE} />
          <rect x="0" y="162" width="200" height="16" fill={YELLOW} /><rect x="0" y="178" width="200" height="16" fill={GREEN} />
          <rect x="0" y="194" width="200" height="16" fill={PURPLE} />
          <path d="M30 210 C30 150 60 132 100 132 L100 210Z" fill="#000" opacity=".12" />
        </g>
        <rect x="88" y="118" width="24" height="20" rx="6" fill="#d9a47c" />
        <circle cx="100" cy="88" r="46" fill="#f2c29b" />
        <path d="M58 100 A46 46 0 0 0 100 134 A46 46 0 0 1 62 88Z" fill="#000" opacity=".08" />
        <circle cx="54" cy="92" r="8" fill="#e8b38b" /><circle cx="146" cy="92" r="8" fill="#e8b38b" />
        <g clipPath={`url(#${uid}hat)`}>
          <rect x="40" y="20" width="120" height="14" fill={PURPLE} /><rect x="40" y="34" width="120" height="13" fill={GREEN} />
          <rect x="40" y="47" width="120" height="12" fill={YELLOW} /><rect x="40" y="59" width="120" height="12" fill={ORANGE} />
          <rect x="40" y="71" width="120" height="12" fill={RED} />
        </g>
        <circle cx="100" cy="20" r="9" fill="#fbf6ff" />
        <rect x="44" y="76" width="112" height="11" rx="5.5" fill="#d83a4b" />
        {/* The glasses slide down and tilt about their own middle when he is beaten (see the game's stylesheet). */}
        <g className={shock ? 'sk-slip' : undefined} style={{ transformOrigin: '100px 98px' }}>
          <rect x="62" y="88" width="32" height="20" rx="8" fill="#120a1c" />
          <rect x="106" y="88" width="32" height="20" rx="8" fill="#120a1c" />
          <rect x="92" y="94" width="16" height="4" rx="2" fill="#120a1c" />
          <path d="M68 93 l10 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
          <path d="M112 93 l10 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
        </g>
        {shock
          ? <ellipse cx="100" cy="120" rx="8" ry="10" fill="#7a3b2a" />
          : <path d="M84 118 Q104 126 120 112" fill="none" stroke="#7a3b2a" strokeWidth="4" strokeLinecap="round" />}
      </g>
    </svg>
  );
}

/** His head alone, for the tile in the games hub. */
export function SkittlesIcon({ size = 34 }: { size?: number }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg width={size} height={size} viewBox="36 6 128 132" role="img" aria-label="სკიტლსი" style={{ flexShrink: 0 }}>
      <defs>
        <clipPath id={`${uid}hat`}><path d="M48 82 C48 36 76 22 100 22 C124 22 152 36 152 82Z" /></clipPath>
      </defs>
      <circle cx="100" cy="88" r="46" fill="#f2c29b" />
      <circle cx="54" cy="92" r="8" fill="#e8b38b" /><circle cx="146" cy="92" r="8" fill="#e8b38b" />
      <g clipPath={`url(#${uid}hat)`}>
        <rect x="40" y="20" width="120" height="14" fill={PURPLE} /><rect x="40" y="34" width="120" height="13" fill={GREEN} />
        <rect x="40" y="47" width="120" height="12" fill={YELLOW} /><rect x="40" y="59" width="120" height="12" fill={ORANGE} />
        <rect x="40" y="71" width="120" height="12" fill={RED} />
      </g>
      <circle cx="100" cy="20" r="9" fill="#fbf6ff" />
      <rect x="44" y="76" width="112" height="11" rx="5.5" fill="#d83a4b" />
      <rect x="62" y="88" width="32" height="20" rx="8" fill="#120a1c" />
      <rect x="106" y="88" width="32" height="20" rx="8" fill="#120a1c" />
      <rect x="92" y="94" width="16" height="4" rx="2" fill="#120a1c" />
      <path d="M68 93 l10 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      <path d="M112 93 l10 0" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      <path d="M84 118 Q104 126 120 112" fill="none" stroke="#7a3b2a" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
