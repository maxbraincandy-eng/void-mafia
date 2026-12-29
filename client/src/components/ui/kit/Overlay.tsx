import { createPortal } from 'react-dom';
import { useId, type ReactNode } from 'react';
import { IconButton } from './Button';
import { accentVars } from './shared';
import { useOverlay, usePresence, useVisualViewportHeight } from './hooks';
import type { CSSProperties } from 'react';

interface OverlayProps {
  open: boolean; onClose: () => void; title?: ReactNode; accent?: string;
  /** Pinned under the scrolling body (primary/secondary buttons). */
  footer?: ReactNode; children: ReactNode;
  /** Tapping the dimmed background closes it (default true). */
  dismissible?: boolean; testId?: string; hideClose?: boolean;
  /** Art/avatar shown before the title (a game logo, an icon). */
  lead?: ReactNode; subtitle?: ReactNode;
  /** The one control at the head is a back arrow (it still calls onClose): a sheet showing a step of a flow. */
  backArrow?: boolean; size?: 'sm' | 'md' | 'lg' | 'chat';
  /** z-index, when it has to open above another full-screen layer (the player profile). */
  layer?: number;
}

function Overlay({ kind, open, onClose, title, accent, footer, children, dismissible = true, testId, hideClose, lead, subtitle, size, backArrow, layer }: OverlayProps & { kind: 'sheet' | 'modal' }) {
  const { mounted, closing } = usePresence(open);
  const ref = useOverlay(mounted && !closing, onClose);
  const vh = useVisualViewportHeight(mounted);
  const tid = useId();
  if (!mounted) return null;
  // iOS pans the visible part down when the keyboard opens: a chat drawer goes with it, so its input stays in view.
  const top = size === 'chat' ? window.visualViewport?.offsetTop ?? 0 : 0;
  const scrim: CSSProperties = vh ? ({ '--ui-vh': `${vh}px`, height: vh, ...(top ? { top } : {}) } as CSSProperties) : {};
  return createPortal(
    <div className="vmk vmk-scrim" data-kind={kind} data-closing={closing ? 'true' : undefined} style={accentVars(accent, layer ? { ...scrim, zIndex: layer } : scrim)}
      onMouseDown={e => { if (dismissible && e.target === e.currentTarget) onClose(); }}
      /* React bubbles events through portals: keep a sheet's touches away from the swipe-between-tabs handlers behind it. */
      onTouchStart={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
      <div ref={ref} className={kind === 'sheet' ? 'vmk-sheet' : 'vmk-modal'} role="dialog" aria-modal="true" aria-labelledby={title ? tid : undefined} tabIndex={-1} data-testid={testId} data-size={size}>
        {kind === 'sheet' && <div className="vmk-grab" aria-hidden />}
        {(title || !hideClose) && (
          <div className="vmk-ovhead" style={kind === 'modal' ? { paddingTop: 12 } : undefined}>
            {lead}
            <div style={{ flex: 1, minWidth: 0 }}><h2 id={tid}>{title}</h2>{subtitle && <small className="vmk-sub">{subtitle}</small>}</div>
            {!hideClose && <IconButton icon={backArrow ? 'back' : 'close'} label={backArrow ? 'უკან' : 'დახურვა'} variant="soft" onClick={onClose} />}
          </div>
        )}
        <div className="vmk-ovbody">{children}</div>
        {footer && <div className="vmk-ovfoot">{footer}</div>}
      </div>
    </div>, document.body);
}

/** Centered dialog. Escape / scrim closes, focus is trapped and restored, page scroll locked, follows the keyboard. */
export const Modal = (p: OverlayProps) => <Overlay kind="modal" {...p} />;
/** Bottom sheet (mobile first). Same behaviour as Modal; safe-area padded; never taller than the visible viewport. */
export const BottomSheet = (p: OverlayProps) => <Overlay kind="sheet" {...p} />;
