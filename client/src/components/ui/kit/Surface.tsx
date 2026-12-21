import type { CSSProperties, ReactNode, KeyboardEvent } from 'react';
import { Icon, type IconName } from './icons';
import { accentVars, cx } from './shared';
import { groupNav } from '@/styles/uiTokens';

export function Card({ variant = 'default', pad = 'md', accent, onClick, className, style, children, ...rest }: {
  variant?: 'default' | 'flat' | 'elevated' | 'glow'; pad?: 'none' | 'sm' | 'md' | 'lg'; accent?: string; onClick?: () => void;
  className?: string; style?: CSSProperties; children?: ReactNode; 'data-testid'?: string; role?: string; 'aria-label'?: string;
}) {
  const int = !!onClick;
  const key = (e: KeyboardEvent) => { if (int && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick!(); } };
  return (
    <div className={cx('vmk vmk-card', className)} data-v={variant === 'default' ? undefined : variant} data-pad={pad === 'none' ? undefined : pad} data-int={int ? 'true' : undefined}
      onClick={onClick} onKeyDown={key} role={int ? 'button' : undefined} tabIndex={int ? 0 : undefined} style={accentVars(accent, style)} {...rest}>
      {children}
    </div>
  );
}

export function Chip({ selected, icon, count, onClick, accent, children, ...rest }: {
  selected?: boolean; icon?: IconName; count?: number; onClick?: () => void; accent?: string; children: ReactNode; role?: string; 'data-testid'?: string;
}) {
  const radio = rest.role === 'radio';
  return (
    <button type="button" className="vmk vmk-chip" onClick={onClick} style={accentVars(accent)} {...(radio ? { 'aria-checked': !!selected } : { 'aria-pressed': !!selected })} {...rest}>
      {icon && <Icon name={icon} size={16} />}{children}{count != null && <span className="vmk-badge" data-tone={selected ? undefined : 'muted'}>{count}</span>}
    </button>
  );
}

/** Horizontally scrolling filter row (single choice). Arrow keys move between chips. */
export function FilterChips<V extends string>({ options, value, onChange, accent, label }: {
  options: Array<{ value: V; label: string; icon?: IconName; count?: number }>; value: V; onChange: (v: V) => void; accent?: string; label?: string;
}) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = options.findIndex(o => o.value === value);
    const n = groupNav(options.length, i, e.key);
    if (n != null) { e.preventDefault(); onChange(options[n].value); (e.currentTarget.children[n] as HTMLElement | undefined)?.focus(); }
  };
  return (
    <div className="vmk vmk-chips" role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map(o => <Chip key={o.value} role="radio" selected={o.value === value} icon={o.icon} count={o.count} accent={accent} onClick={() => onChange(o.value)}>{o.label}</Chip>)}
    </div>
  );
}

/** Count (number), dot, or short label. */
export function Badge({ children, tone, dot, className }: { children?: ReactNode; tone?: 'danger' | 'success' | 'muted' | 'gold'; dot?: boolean; className?: string }) {
  return <span className={cx('vmk vmk-badge', className)} data-tone={tone} data-dot={dot ? 'true' : undefined}>{dot ? null : children}</span>;
}

/** Room / match state. tone: live (green, pulsing dot), open (cyan), warn, danger, accent, or neutral. */
export function StatusPill({ tone, dot = true, icon, accent, children }: { tone?: 'live' | 'open' | 'warn' | 'danger' | 'accent'; dot?: boolean; icon?: IconName; accent?: string; children: ReactNode }) {
  return <span className="vmk vmk-pill" data-tone={tone} style={accentVars(accent)}>{icon ? <Icon name={icon} size={13} weight={2} /> : dot ? <i /> : null}{children}</span>;
}

/**
 * The room-browser row, same in every game: art/avatar · title + meta line · status + one clear action.
 * `meta` items are short strings/nodes (code, 3/8, host…); put the 6-letter code through `code` so it is spaced and legible.
 */
export function RoomRow({ lead, title, code, meta, status, action, accent, testId }: {
  lead?: ReactNode; title: ReactNode; code?: string; meta?: ReactNode[]; status?: ReactNode; action?: ReactNode; accent?: string; testId?: string;
}) {
  return (
    <div className="vmk vmk-row" style={accentVars(accent)} data-testid={testId}>
      {lead}
      <div className="m">
        <b>{title}</b>
        <span>{code && <em className="code" style={{ fontStyle: 'normal' }}>{code}</em>}{meta?.map((m, i) => <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, margin: 0 }}>{m}</span>)}{status}</span>
      </div>
      {action}
    </div>
  );
}
