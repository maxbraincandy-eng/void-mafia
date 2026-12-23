/** The pieces the side menu and the screens it opens (coin history, season pass, settings) are built from. */
import type { CSSProperties, ReactNode, TouchEvent, SyntheticEvent } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { useSettingsStore } from '@/store/settingsStore';
import { useT } from '@/store/langStore';
import { Icon, useOverlay, type IconName } from '@/components/ui/kit';
import '@/components/profile/player/player.css'; // the ornamented section heading (.pl-h)
import './morePanel.css';
import './menuScreen.css';

/** `--c` colours one tile or row icon; morePanel.css derives the gradient, tint and glow from it. */
export const tone = (c: string) => ({ '--c': c }) as CSSProperties;
/** Where an entrance starts in the queue (morePanel.css). */
export const rise = (n: number) => ({ '--n': n }) as CSSProperties;

export function RowText({ label, sub }: { label: string; sub?: string }) {
  return <span className="vmm-rl"><b>{label}</b>{sub && <small>{sub}</small>}</span>;
}

export function Row({ icon, label, sub, color, onClick, badge }: { icon: IconName; label: string; sub?: string; color: string; onClick: () => void; badge?: string }) {
  return (
    <button type="button" className="vmm-row" style={tone(color)} onClick={onClick}>
      <span className="vmm-ic"><Icon name={icon} size={20} weight={2} /></span>
      <RowText label={label} sub={sub} />
      {badge && <span className="vmm-tag" data-inline>{badge}</span>}
      <Icon name="chevronRight" size={16} weight={2} className="vmm-chev" />
    </button>
  );
}

/** A settings row whose whole width is the switch. */
export function SwitchRow({ icon, label, sub, color, on, onChange, testId, disabled }: { icon: IconName; label: string; sub?: string; color: string; on: boolean; onChange: (v: boolean) => void; testId?: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="vmm-row" style={tone(color)} onClick={() => onChange(!on)} data-testid={testId} disabled={disabled}>
      <span className="vmm-ic"><Icon name={icon} size={20} weight={2} /></span>
      <RowText label={label} sub={sub} />
      <span className="vmm-sw" aria-hidden />
    </button>
  );
}

/** A section: the player sheet's ornamented heading over one card. */
export function Group({ title, n, children, testId, staff }: { title: string; n: number; children: ReactNode; testId?: string; staff?: boolean }) {
  return (
    <section className="vmm-group vmm-rise" style={rise(n)} data-testid={testId} data-staff={staff ? 'true' : undefined}>
      <h3 className="pl-h">{title}</h3>
      {children}
    </section>
  );
}

export function CoinArt() {
  return (
    <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden className="vmm-coin">
      <circle cx="16" cy="16" r="14" fill="#c8901c" />
      <circle cx="16" cy="16" r="13.2" fill="none" stroke="#ffe9a8" strokeWidth="1.6" />
      <circle cx="16" cy="16" r="9.500" fill="#ffd45a" />
      <path d="M16 9.500l1.900 4.100 4.500.600-3.300 3.100.800 4.500-3.900-2.200-3.900 2.200.800-4.500-3.300-3.100 4.500-.600z" fill="#a8730f" />
      <path d="M7.500 11a10 10 0 017-5.500" fill="none" stroke="#fff6cf" strokeWidth="1.800" strokeLinecap="round" />
    </svg>
  );
}

/** Touches and clicks stay in the screen: it can be opened from inside a sheet or a page that swipes and closes on a tap. */
const stop = (e: SyntheticEvent | TouchEvent) => e.stopPropagation();

/** A full screen on a phone (a centred card on a wide one) with a title bar that stays put. */
export function Screen({ open, onClose, title, children, testId, layer }: {
  open: boolean; onClose: () => void; title: string; children: ReactNode; testId?: string;
  /** To open above another of these screens (the shop over the coin history). */
  layer?: number;
}) {
  const lessMotion = useSettingsStore(s => s.reduceAnimations);
  const still = useReducedMotion() || lessMotion;
  const mp = useT().morePanel;
  const ref = useOverlay(open, onClose);
  return createPortal(
    <div onClick={stop} onMouseDown={stop} onTouchStart={stop} onTouchEnd={stop}>
      <AnimatePresence>
        {open && (
          <motion.div key="scrim" className="vms-scrim" style={layer ? { zIndex: layer } : undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: still ? 0 : 0.18 }} onClick={onClose} />
        )}
        {open && (
          <motion.div
            key="screen"
            ref={ref}
            className="vmk vmm vms"
            role="dialog"
            aria-modal="true"
            aria-label={title}
            tabIndex={-1}
            data-testid={testId}
            style={layer ? { zIndex: layer } : undefined}
            data-still={still ? 'true' : undefined}
            initial={{ opacity: 0, y: still ? 0 : 36 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: still ? 0 : 36 }}
            transition={{ duration: still ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
          >
            <header className="vmm-top safe-top-plus-3">
              <h2>{title}</h2>
              <button type="button" className="vmm-x" onClick={onClose} aria-label={mp.close} data-testid="screen-close">
                <Icon name="close" size={20} />
              </button>
            </header>
            <div className="vmm-body">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>,
    document.body,
  );
}
