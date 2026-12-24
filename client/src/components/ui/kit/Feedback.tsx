import { Ring, useOwnerRing } from '@/components/ui/OwnerRing';
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { Button } from './Button';
import { accentVars, cx } from './shared';
import { clampPct, friendlyError } from '@/styles/uiTokens';

/** Shimmering placeholder. Give it a size via `w`/`h` (px or CSS) or style; `circle` for avatars. */
export function Skeleton({ w = '100%', h = 14, circle, style, className }: { w?: number | string; h?: number | string; circle?: boolean; style?: CSSProperties; className?: string }) {
  return <div className={cx('vmk vmk-skel', className)} aria-hidden style={{ width: w, height: h, borderRadius: circle ? '50%' : undefined, flexShrink: 0, ...style }} />;
}
/** A list-row sized skeleton, matching RoomRow, for loading room lists. */
export function SkeletonRow({ count = 1 }: { count?: number }) {
  return <>{Array.from({ length: count }, (_, i) => (
    <div key={i} className="vmk vmk-row" aria-hidden><Skeleton w={40} h={40} circle /><div className="m" style={{ display: 'grid', gap: 8 }}><Skeleton w="60%" h={14} /><Skeleton w="35%" h={11} /></div><Skeleton w={72} h={36} style={{ borderRadius: 12 }} /></div>
  ))}</>;
}

export function EmptyState({ icon = 'inbox', title, text, action, accent }: { icon?: IconName; title: ReactNode; text?: ReactNode; action?: ReactNode; accent?: string }) {
  return (
    <div className="vmk vmk-state" style={accentVars(accent)} data-testid="empty-state">
      <div className="ic"><Icon name={icon} size={28} /></div><b>{title}</b>{text && <p>{text}</p>}{action && <div style={{ marginTop: 8 }}>{action}</div>}
    </div>
  );
}

/** Non-technical error. Pass `error` (anything thrown / a server string) and it is turned into plain Georgian. */
export function ErrorState({ error, title = 'რაღაც არ გამოვიდა', text, onRetry, retryLabel = 'თავიდან ცდა', accent }: { error?: unknown; title?: ReactNode; text?: ReactNode; onRetry?: () => void; retryLabel?: string; accent?: string }) {
  return (
    <div className="vmk vmk-state" data-v="error" role="alert" style={accentVars(accent)} data-testid="error-state">
      <div className="ic"><Icon name="alert" size={28} /></div><b>{title}</b><p>{text ?? friendlyError(error)}</p>
      {onRetry && <div style={{ marginTop: 8 }}><Button variant="secondary" icon="refresh" onClick={onRetry}>{retryLabel}</Button></div>}
    </div>
  );
}

const TOAST_ICON: Record<string, IconName> = { info: 'info', success: 'check', warn: 'alert', danger: 'alert' };
/** A toast. `inline` renders in flow (for galleries / tables that place it themselves); otherwise it floats above the safe area. Auto-dismisses after `ms` when `onDone` is given. */
export function Toast({ tone = 'info', icon, children, action, onDone, ms = 3200, inline, accent }: { tone?: 'info' | 'success' | 'warn' | 'danger'; icon?: IconName; children: ReactNode; action?: ReactNode; onDone?: () => void; ms?: number; inline?: boolean; accent?: string }) {
  useEffect(() => { if (!onDone) return; const id = window.setTimeout(onDone, ms); return () => window.clearTimeout(id); }, [onDone, ms]);
  return (
    <div className="vmk vmk-toast" role={tone === 'danger' ? 'alert' : 'status'} data-tone={tone} data-inline={inline ? 'true' : undefined} style={accentVars(accent)}>
      <Icon name={icon ?? TOAST_ICON[tone]} size={18} style={{ flexShrink: 0, color: 'var(--tc)' }} /><span style={{ flex: 1, minWidth: 0 }}>{children}</span>{action}
    </div>
  );
}

export function ProgressBar({ value, indeterminate, size = 'md', accent, label }: { value?: number; indeterminate?: boolean; size?: 'md' | 'lg'; accent?: string; label?: string }) {
  const pct = clampPct(value ?? 0);
  return (
    <div className="vmk vmk-bar" data-size={size} data-ind={indeterminate ? 'true' : undefined} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={indeterminate ? undefined : Math.round(pct)} style={accentVars(accent)}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Avatar: image → emoji → initial. `presence` adds the online/away dot; `ring` outlines it in the accent (host, turn…). */
export function Avatar({ name, src, emoji, size = 40, presence, ring, accent, pid }: { pid?: string | null; name?: string; src?: string | null; emoji?: string; size?: number; presence?: 'online' | 'away' | 'offline'; ring?: boolean; accent?: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => setBad(false), [src]);
  const owner = useOwnerRing(pid, src);
  return (
    <span className="vmk vmk-av" data-ring={ring ? 'true' : undefined} style={accentVars(accent, { width: size, height: size, fontSize: Math.round(size * (emoji ? 0.55 : 0.42)) })} aria-label={name}>
      {src && !bad ? <img src={src} alt="" loading="lazy" onError={() => setBad(true)} /> : emoji ? <span aria-hidden>{emoji}</span> : <span aria-hidden>{(name ?? '?').trim().charAt(0).toUpperCase() || '?'}</span>}
      {owner && <Ring colour={owner} />}
      {presence && <span className="pres" data-s={presence} />}
    </span>
  );
}
