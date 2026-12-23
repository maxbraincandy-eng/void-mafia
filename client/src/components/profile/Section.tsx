import { useState, type ReactNode } from 'react';

/** A compact, closed-by-default card for the secondary things. */
export function Section({ icon, title, hint, children, testId }: { icon: string; title: string; hint?: ReactNode; children: ReactNode; testId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="pf-card" style={{ padding: 0 }} data-testid={testId}>
      <button type="button" className="pf-row" style={{ padding: '8px 14px' }} aria-expanded={open} onClick={() => setOpen(o => !o)}>
        <span className="pf-ic" aria-hidden>{icon}</span>
        <span className="pf-grow"><span className="pf-t">{title}</span>{hint && <span className="pf-s">{hint}</span>}</span>
        <span className="pf-chev" aria-hidden style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .2s' }}>›</span>
      </button>
      {open && <div style={{ padding: '2px 14px 14px' }}>{children}</div>}
    </section>
  );
}
