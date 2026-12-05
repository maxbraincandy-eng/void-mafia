import type { CSSProperties, ReactNode } from 'react';
import { picture, type PictureKind } from './senseiPictures';
import { YAVELA } from './senseiText';

/**
 * სენსეის კუჭები — the pieces the menus are made of. Sizes are in pixels on purpose: the app's
 * "large text" mode scales everything that is in rem, and a game screen laid out to the pixel must
 * not grow out of its frame.
 */

export const C = {
  bg: '#2a1410',
  bg2: '#4a2418',
  panel: 'rgba(36,16,11,0.88)',
  panel2: 'rgba(255,236,200,0.08)',
  line: 'rgba(255,214,150,0.24)',
  ink: '#fff4de',
  mute: 'rgba(255,244,222,0.66)',
  gold: '#ffc94a',
  cream: '#f6e7c6',
  red: '#e0483a',
  green: '#5fbf4a',
  blue: '#4aa3df',
  shadow: '0 8px 24px rgba(0,0,0,0.45)',
};

export function Pic({ kind, size, style }: { kind: PictureKind; size: number; style?: CSSProperties }) {
  return <img src={picture(kind, size)} width={size} height={size} alt="" draggable={false} style={{ display: 'block', flexShrink: 0, ...style }} />;
}

export function Btn({ children, onClick, tone = 'main', disabled, big, style, label }: {
  children: ReactNode; onClick?: () => void; tone?: 'main' | 'quiet' | 'danger'; disabled?: boolean; big?: boolean; style?: CSSProperties; label?: string;
}) {
  const bg = tone === 'main' ? 'linear-gradient(180deg,#ffd45c,#f2a31f)' : tone === 'danger' ? 'linear-gradient(180deg,#f06a5a,#c93a2c)' : 'rgba(255,236,200,0.12)';
  const color = tone === 'main' ? '#3a1d0a' : '#fff4de';
  return (
    <button
      type="button" aria-label={label} disabled={disabled} onClick={onClick}
      style={{
        minHeight: big ? 54 : 44, padding: big ? '0 26px' : '0 18px', borderRadius: 999, border: tone === 'quiet' ? `1px solid ${C.line}` : '2px solid #2a1a14',
        background: bg, color, fontWeight: 800, fontSize: big ? 18 : 15, lineHeight: 1.2, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1,
        boxShadow: tone === 'quiet' ? 'none' : '0 4px 0 rgba(0,0,0,0.35)', letterSpacing: 0, WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation', ...style,
      }}
    >
      {children}
    </button>
  );
}

export function Panel({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return <div style={{ background: C.panel, border: `1px solid ${C.line}`, borderRadius: 20, padding: 16, boxShadow: C.shadow, ...style }}>{children}</div>;
}

export function Bar({ value, max, color, h = 8, track = 'rgba(255,255,255,0.16)' }: { value: number; max: number; color: string; h?: number; track?: string }) {
  const pct = Math.max(0, Math.min(100, (value / Math.max(1, max)) * 100));
  return (
    <div style={{ height: h, borderRadius: h, background: track, overflow: 'hidden', border: '1px solid rgba(0,0,0,0.35)' }} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemax={max}>
      <div style={{ width: `${pct}%`, height: '100%', background: color, transition: 'width 120ms linear' }} />
    </div>
  );
}

/** What a speaker's name is coloured, so a long talk can be followed at a glance. */
export function speakerColor(who: string): string {
  if (who === YAVELA) return '#8ec5ff';   // the blue of the star on his lapel
  let h = 0;
  for (let i = 0; i < who.length; i++) h = (h * 31 + who.charCodeAt(i)) >>> 0;
  return ['#ffc94a', '#7ad7ff', '#ff9ab0', '#a6e36d', '#d8a6ff', '#ffb06a'][h % 6]!;
}

export function Chip({ children, color = C.gold, style }: { children: ReactNode; color?: string; style?: CSSProperties }) {
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px', borderRadius: 999, border: `1px solid ${color}55`, background: `${color}22`, color, fontSize: 12, fontWeight: 800, ...style }}>{children}</span>;
}
