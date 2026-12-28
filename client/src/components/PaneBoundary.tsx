import { Component, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { tNow } from '@/store/langStore';
import { clientReport } from '@/lib/clientReport';
import { isChunkError } from '@/lib/chunk';

function StuckCard({ floating, onClose }: { floating?: boolean; onClose?: () => void }) {
  const box: CSSProperties = floating
    ? { position: 'fixed', left: 16, right: 16, top: '35%', zIndex: 3500, margin: '0 auto', maxWidth: 320 }
    : { margin: '25vh auto 0', maxWidth: 320 };
  return (
    <div data-testid="stuck-card" style={{ ...box, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: 24, borderRadius: 18, textAlign: 'center', background: '#140c28', border: '1px solid rgba(155,0,255,0.45)' }}>
      <p style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>რაღაც გაიჭედა</p>
      <button onClick={() => window.location.reload()} style={{ padding: '11px 24px', borderRadius: 12, fontWeight: 700, fontSize: 14, color: '#fff', background: 'rgba(155,0,255,0.45)', border: '1px solid rgba(155,0,255,0.6)' }}>
        {tNow().uiMisc.errReload}
      </button>
      {onClose && <button onClick={onClose} style={{ color: 'rgba(255,255,255,0.5)', fontSize: 13, padding: 6, background: 'none', border: 'none' }}>✕</button>}
    </div>
  );
}

interface Props { children: ReactNode; where?: string; chunkOnly?: boolean }
/**
 * Keeps one part's failure inside that part. `chunkOnly` (around every lazy piece) catches code that did not arrive and
 * passes real crashes on to the global ErrorBoundary; around a page it catches both, and the nav stays usable.
 */
export class PaneBoundary extends Component<Props, { error: unknown; closed: boolean }> {
  state = { error: null as unknown, closed: false };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  componentDidCatch(error: unknown) {
    if (this.props.chunkOnly && !isChunkError(error)) return;
    console.error('[PaneBoundary]', error);
    if (!isChunkError(error)) clientReport('render', error, this.props.where);
  }
  render() {
    const { error, closed } = this.state;
    if (!error) return this.props.children;
    if (this.props.chunkOnly) {
      if (!isChunkError(error)) throw error;
      return closed ? null : <StuckCard floating onClose={() => this.setState({ closed: true })} />;
    }
    return <StuckCard />;
  }
}

/**
 * A page behind a bottom-nav tab. It comes in with a CSS animation whose resting state is visible, and there is no leaving
 * animation to wait for: the next page never depends on the last one finishing. Keyed by tab, so its boundary resets.
 */
export function Pane({ children, direction, where }: { children: ReactNode; direction: 1 | -1; where: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(false);
  // still nothing drawn after ten seconds (code that never arrives): say so instead of a black screen
  useEffect(() => {
    let said = false;
    const t = setInterval(() => {
      const el = ref.current;
      if (!el || document.hidden) return;
      const blank = ![...el.children].some(c => !(c as HTMLElement).dataset.watchdog); // a boundary's card counts as something drawn
      setEmpty(blank);
      if (blank && !said) { said = true; clientReport('blank', undefined, where); }
    }, 10_000);
    return () => clearInterval(t);
  }, [where]);
  return (
    <div ref={ref} className="vm-page-in" data-pane={where} style={{ willChange: 'transform, opacity', '--vm-page-x': `${direction * 40}px` } as CSSProperties}>
      <PaneBoundary where={where}>{children}</PaneBoundary>
      {empty && <div data-watchdog="1"><StuckCard /></div>}
    </div>
  );
}
