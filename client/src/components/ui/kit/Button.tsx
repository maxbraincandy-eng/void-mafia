import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Icon, type IconName } from './icons';
import { accentVars, cx } from './shared';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'tonal' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  /** Per-game colour (hex). Primary/tonal take it; others ignore it. */
  accent?: string;
  loading?: boolean;
  block?: boolean;
  icon?: IconName;
  children?: ReactNode;
}

/** The one button. ≥44px to the finger in every size, focus ring, press feedback, loading spinner (width is kept). */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', accent, loading, block, icon, children, className, style, disabled, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} className={cx('vmk vmk-btn', className)} data-v={variant} data-size={size} data-block={block ? 'true' : undefined}
      style={accentVars(accent, style)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <span className="vmk-spin" aria-hidden /> : icon ? <Icon name={icon} size={size === 'lg' ? 22 : 18} /> : null}
      {children}
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon: IconName;
  /** Required: icon-only buttons need a name for screen readers (Georgian). */
  label: string;
  variant?: 'plain' | 'soft' | 'tonal';
  size?: 'sm' | 'md';
  accent?: string;
  iconSize?: number;
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, variant = 'plain', size = 'md', accent, iconSize, className, style, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={cx('vmk vmk-ibtn', className)} data-v={variant === 'plain' ? undefined : variant}
      data-size={size} style={accentVars(accent, style)} {...rest}>
      <Icon name={icon} size={iconSize ?? (size === 'sm' ? 18 : 22)} />
    </button>
  );
});
