import type { CSSProperties, ReactNode } from 'react';
import { starSvg, medalSvg, cupSvg, figureSvg, type Mood } from './yavelaArt';
import { rankOf } from './yavelaSchedule';
import type { YCounts } from '@/types/yavela';
import { DoorButton } from '@/components/ui/RoomDoor';
import { Icon } from '@/components/ui/kit';

/** Colours and sizes shared by every screen of the game. Sizes are pixels: "large text" must not move them. */
export const C = {
  bg: '#0b1020', panel: 'rgba(255,255,255,0.05)', line: 'rgba(255,255,255,0.12)', ink: '#f4f6ff', mute: '#9aa6c8',
  blue: '#3d8bff', gold: '#ffd24a', red: '#ff4d5e', green: '#3ddc84',
};

/** An SVG made by yavelaArt (never from anyone's input), shown inline. */
export function Svg({ svg, style, label }: { svg: string; style?: CSSProperties; label?: string }) {
  return <span role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ display: 'inline-flex', lineHeight: 0, ...style }} dangerouslySetInnerHTML={{ __html: svg }} />;
}

/** Him, at a given height. */
export function Figure({ mood = 'idle', height = 200 }: { mood?: Mood; height?: number }) {
  return <Svg svg={figureSvg(mood).replace('<svg ', `<svg height="${height}" width="${Math.round(height * 120 / 170)}" `)} label="Yavela" />;
}

/** The rank star for a number of hands played, with or without its name. */
export function RankStar({ rounds, size = 22, name = false }: { rounds: number; size?: number; name?: boolean }) {
  const r = rankOf(rounds);
  return (
    <span className="inline-flex items-center" style={{ gap: 5 }}>
      <Svg svg={starSvg(r.color, size)} label={r.name} />
      {name && <span className="font-display font-bold" style={{ fontSize: 12, color: r.color }}>{r.name}</span>}
    </span>
  );
}

/** A speech bubble, tail pointing down. */
export function Bubble({ children, style }: { children: ReactNode; style?: CSSProperties }) {
  return (
    <div className="relative text-center" style={{ background: '#f6f7ff', color: '#14162a', borderRadius: 16, padding: '10px 14px', fontWeight: 700, fontSize: 14, lineHeight: 1.35, ...style }}>
      {children}
      <span aria-hidden style={{ position: 'absolute', bottom: -8, left: '50%', marginLeft: -8, borderStyle: 'solid', borderWidth: '8px 8px 0', borderColor: '#f6f7ff transparent transparent' }} />
    </div>
  );
}

/** Cups first, then the medals. */
export function Haul({ counts, size = 26 }: { counts: YCounts; size?: number }) {
  const items: Array<[string, number]> = [[cupSvg(size), counts.cup], [medalSvg('gold', size), counts.gold], [medalSvg('silver', size), counts.silver], [medalSvg('bronze', size), counts.bronze]];
  return (
    <span className="inline-flex items-center" style={{ gap: 10 }}>
      {items.map(([svg, n], i) => (
        <span key={i} className="inline-flex items-center" style={{ gap: 3, opacity: n ? 1 : 0.35 }}>
          <Svg svg={svg} />
          <span className="font-display font-bold" style={{ fontSize: 14, color: C.ink }}>{n}</span>
        </span>
      ))}
    </span>
  );
}

export function BigButton({ children, onClick, tone = 'blue', disabled = false }: { children: ReactNode; onClick: () => void; tone?: 'blue' | 'gold' | 'ghost' | 'green'; disabled?: boolean }) {
  const look = {
    blue: { bg: 'linear-gradient(135deg,#3d8bff,#6a5cff)', ink: '#fff', border: 'transparent' },
    gold: { bg: 'linear-gradient(135deg,#ffd24a,#ff9f1c)', ink: '#2a1900', border: 'transparent' },
    green: { bg: 'linear-gradient(135deg,#3ddc84,#1fae8a)', ink: '#04210f', border: 'transparent' },
    ghost: { bg: 'rgba(255,255,255,0.06)', ink: C.ink, border: C.line },
  }[tone];
  return (
    <button onClick={onClick} disabled={disabled} className="w-full font-display font-bold active:scale-[0.98] transition-transform disabled:opacity-50"
      style={{ minHeight: 52, borderRadius: 16, fontSize: 16, background: look.bg, color: look.ink, border: `1px solid ${look.border}`, padding: '0 16px' }}>
      {children}
    </button>
  );
}

/**
 * The frame every screen sits in: a close (or back) button, a title, and the rest of the height.
 * `back="door"` is the door of a room — it asks where you are going instead of going (see RoomDoor).
 */
export function Shell({ title, sub, onClose, back, right, children, footer }: {
  title: string; sub?: string; onClose: () => void; back?: boolean | 'door'; right?: ReactNode; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex items-center gap-2.5 px-3 flex-shrink-0" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 8px)', paddingBottom: 6 }}>
        {back === 'door'
          ? <DoorButton onClick={onClose} style={{ flexShrink: 0 }} />
          : (
            <button onClick={onClose} aria-label={back ? 'უკან' : 'დახურვა'} className="flex items-center justify-center flex-shrink-0 rounded-full"
              style={{ width: 44, height: 44, color: 'rgba(255,255,255,0.9)', background: 'rgba(255,255,255,0.08)', border: `1px solid ${C.line}` }}>
              <Icon name={back ? 'back' : 'close'} size={20} />
            </button>
          )}
        <div className="flex-1 min-w-0">
          <p className="font-display font-bold truncate" style={{ fontSize: 17, lineHeight: 1.2, color: C.ink }}>{title}</p>
          {sub && <p className="font-mono truncate" style={{ fontSize: 11.5, color: C.mute }}>{sub}</p>}
        </div>
        {right}
      </div>
      <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      {footer}
    </div>
  );
}
