import { useId, cloneElement, isValidElement, type InputHTMLAttributes, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { IconButton } from './Button';
import { accentVars, cx } from './shared';
import { groupNav, stepValue } from '@/styles/uiTokens';

/** Screen header: back · title (+subtitle) · actions. 56px, safe-area aware, optional sticky/blurred. */
export function TopBar({ title, subtitle, onBack, backLabel = 'უკან', actions, sticky, safeTop, accent, className }: {
  title?: ReactNode; subtitle?: ReactNode; onBack?: () => void; backLabel?: string; actions?: ReactNode; sticky?: boolean; safeTop?: boolean; accent?: string; className?: string;
}) {
  return (
    <header className={cx('vmk vmk-topbar', className)} data-sticky={sticky ? 'true' : undefined} data-safe={safeTop ? 'true' : undefined} style={accentVars(accent)}>
      {onBack && <IconButton icon="back" label={backLabel} onClick={onBack} data-testid="topbar-back" />}
      <div className="t" style={onBack ? undefined : { paddingLeft: 10 }}>{title && <b>{title}</b>}{subtitle && <small>{subtitle}</small>}</div>
      {actions && <div className="act">{actions}</div>}
    </header>
  );
}

/** 2-4 mutually exclusive options. Arrow keys / Home / End move the selection. */
export function SegmentedControl<V extends string | number>({ options, value, onChange, accent, label }: {
  options: Array<{ value: V; label: ReactNode; icon?: IconName; disabled?: boolean }>; value: V; onChange: (v: V) => void; accent?: string; label?: string;
}) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = groupNav(options.length, options.findIndex(o => o.value === value), e.key);
    if (n != null && !options[n].disabled) { e.preventDefault(); onChange(options[n].value); (e.currentTarget.children[n] as HTMLElement | undefined)?.focus(); }
  };
  return (
    <div className="vmk vmk-seg" role="radiogroup" aria-label={label} onKeyDown={onKey} style={accentVars(accent)}>
      {options.map(o => (
        <button key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} tabIndex={o.value === value ? 0 : -1} disabled={o.disabled} onClick={() => onChange(o.value)}>
          {o.icon && <Icon name={o.icon} size={16} />}{o.label}
        </button>
      ))}
    </div>
  );
}

/** Switch row: label + optional hint on the left, switch on the right; the whole row is the 52px target. */
export function Toggle({ checked, onChange, label, hint, icon, accent, disabled, testId }: {
  checked: boolean; onChange: (v: boolean) => void; label: ReactNode; hint?: ReactNode; icon?: IconName; accent?: string; disabled?: boolean; testId?: string;
}) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="vmk vmk-toggle" style={accentVars(accent)} data-testid={testId}>
      {icon && <Icon name={icon} size={22} />}
      <span className="l"><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <span className="vmk-switch" aria-hidden />
    </button>
  );
}

/** − value + , clamped to [min,max]. Use for player counts, rounds, seconds. */
export function NumberStepper({ value, onChange, min, max, step = 1, format, label, accent }: {
  value: number; onChange: (v: number) => void; min: number; max: number; step?: number; format?: (v: number) => ReactNode; label?: string; accent?: string;
}) {
  return (
    <div className="vmk vmk-step" role="group" aria-label={label} style={accentVars(accent)}>
      <IconButton icon="minus" label="შემცირება" variant="soft" disabled={value <= min} onClick={() => onChange(stepValue(value, -1, min, max, step))} />
      <output aria-live="polite">{format ? format(value) : value}</output>
      <IconButton icon="plus" label="გაზრდა" variant="soft" disabled={value >= max} onClick={() => onChange(stepValue(value, 1, min, max, step))} />
    </div>
  );
}

/** Label + control + hint/error wiring (ids, aria-describedby, aria-invalid). Wrap any single input element. */
export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactElement; className?: string }) {
  const id = useId();
  const msg = error ? `${id}-e` : hint ? `${id}-h` : undefined;
  return (
    <div className={cx('vmk vmk-field', className)}>
      {label && <label className="lab" htmlFor={id}>{label}</label>}
      {isValidElement(children) ? cloneElement(children as ReactElement<any>, { id, 'aria-describedby': msg, 'aria-invalid': error ? true : undefined }) : children}
      {error ? <span className="err" id={`${id}-e`} role="alert">{error}</span> : hint ? <span className="hint" id={`${id}-h`}>{hint}</span> : null}
    </div>
  );
}

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> { icon?: IconName; invalid?: boolean; trailing?: ReactNode; accent?: string }
/** 48px field, 16px text (no iOS zoom). Use inside <Field> for label/hint/error. */
export function Input({ icon, invalid, trailing, accent, className, ...rest }: InputProps) {
  return (
    <span className="vmk vmk-inwrap" data-err={invalid ? 'true' : undefined} style={accentVars(accent)}>
      {icon && <Icon name={icon} size={18} style={{ opacity: .6, flexShrink: 0 }} />}
      <input className={cx('vmk-input', className)} {...rest} />
      {trailing}
    </span>
  );
}

/** Code entry (room codes): uppercase, spaced, mono. */
export function CodeInput({ value, onChange, onSubmit, length = 6, placeholder, accent, ...rest }: { value: string; onChange: (v: string) => void; onSubmit?: () => void; length?: number; placeholder?: string; accent?: string; 'data-testid'?: string; 'aria-label'?: string }) {
  return (
    <Input value={value} accent={accent} maxLength={length} placeholder={placeholder ?? 'X'.repeat(length)} autoCapitalize="characters" autoCorrect="off" spellCheck={false}
      style={{ letterSpacing: '.2em', textTransform: 'uppercase', fontWeight: 700 }}
      onChange={e => onChange(e.target.value.toUpperCase())}
      onKeyDown={e => { if (e.key === 'Enter') onSubmit?.(); }} {...rest} />
  );
}
