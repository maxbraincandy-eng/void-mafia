import '@/styles/kit.css';
import { useEffect, useRef, useState } from 'react';
import { GAME_GUIDES } from '@/components/ui/gameGuides';
import { hasSeenGuide, markGuideSeen } from '@/store/guideSeen';

/** The first-time guide: a skippable swipe of short cards (scroll-snap), dots, "გამოტოვება" and "გასაგებია ✓". */
export function GameGuide({ game, accent = '#4d9fff', onClose }: { game: string; accent?: string; onClose: () => void }) {
  const g = GAME_GUIDES[game];
  const [i, setI] = useState(0);
  const sc = useRef<HTMLDivElement>(null);
  if (!g) return null;
  const last = i === g.cards.length - 1;
  const go = (n: number) => { const el = sc.current; if (el) el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' }); setI(n); };
  return (
    <div className="fixed inset-0 z-[800] flex items-center justify-center p-5" style={{ background: 'rgba(5,4,10,0.82)' }} onClick={onClose} data-testid="game-guide">
      <div className="w-full" style={{ maxWidth: 340, background: 'rgba(14,12,26,0.98)', borderRadius: 20, padding: '16px 0 14px', border: `1px solid ${accent}80` }} onClick={e => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="როგორ ვთამაშობთ">
        <p className="font-display font-black text-white text-center" style={{ fontSize: 15, margin: '0 16px 2px' }}>როგორ ვთამაშობთ</p>
        <p className="font-mono text-center" style={{ fontSize: 11.5, margin: '0 16px 8px', color: accent }}>{g.title}</p>
        <div ref={sc} className="flex overflow-x-auto" style={{ scrollSnapType: 'x mandatory', scrollbarWidth: 'none' }}
          onScroll={e => { const el = e.currentTarget; const n = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (n !== i) setI(n); }}>
          {g.cards.map((c, k) => (
            <div key={k} className="flex-shrink-0 w-full flex flex-col items-center justify-center text-center" style={{ scrollSnapAlign: 'center', minHeight: 170, padding: '0 28px', gap: 10 }} data-testid="guide-card">
              <span style={{ fontSize: 52, lineHeight: 1 }}>{c.icon}</span>
              <p className="font-display font-bold text-white" style={{ fontSize: 15.5, lineHeight: 1.4, margin: 0 }}>{c.text}</p>
            </div>
          ))}
        </div>
        <div className="flex justify-center" style={{ gap: 6, margin: '8px 0 12px' }}>
          {g.cards.map((_, k) => <button key={k} onClick={() => go(k)} aria-label={`${k + 1}`} style={{ width: k === i ? 18 : 7, height: 7, borderRadius: 4, background: k === i ? accent : 'rgba(255,255,255,.25)', transition: 'width .2s' }} />)}
        </div>
        <div className="flex" style={{ gap: 8, padding: '0 16px' }}>
          {!last && <button onClick={onClose} data-testid="guide-skip" className="font-mono text-white/60" style={{ height: 42, padding: '0 12px', fontSize: 12.5 }}>გამოტოვება</button>}
          <button onClick={() => (last ? onClose() : go(i + 1))} data-testid="guide-next" className="font-display font-black text-white flex-1 active:scale-95 transition-transform" style={{ height: 42, borderRadius: 14, background: accent }}>{last ? 'გასაგებია ✓' : 'შემდეგი ›'}</button>
        </div>
      </div>
    </div>
  );
}

/**
 * Where the small ❓ sits: in the header band at the top, just left of the header's own buttons (mute, eye, shield…),
 * never over the table or the bottom controls. Each game builds its own header, so the buttons already standing in that
 * band on the right half are measured instead of guessed (re-measured when the header changes or the phone turns).
 */
export function useHeaderSlot(): { right: number; top: number | null } {
  const [pos, setPos] = useState<{ right: number; top: number | null }>({ right: 56, top: null });
  useEffect(() => {
    const measure = () => {
      const w = window.innerWidth;
      let left = w - 10, btnTop = Infinity;
      document.querySelectorAll('button, a, [role="button"]').forEach(el => {
        if ((el as HTMLElement).dataset.testid === 'guide-open') return;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0 || r.width > 140) return;
        if (r.top < 0 || r.bottom > 62 || r.left + r.width / 2 < w / 2) return;
        if (getComputedStyle(el).position === 'fixed') return; // toasts, floating buttons: not the header
        left = Math.min(left, r.left); btnTop = Math.min(btnTop, r.top);
      });
      const x0 = left - 6 - 28;
      // the header's title and subtitle: where the text really is (a range, not the width of its box), in the band
      const texts: DOMRect[] = [];
      document.querySelectorAll('h1, h2, h3, p, span, div').forEach(el => {
        if (el.children.length || !el.textContent?.trim() || el.closest('button, a, [role="button"]')) return;
        const rg = document.createRange(); rg.selectNodeContents(el);
        const r = rg.getBoundingClientRect();
        if (r.width > 0 && r.top >= 0 && r.bottom <= 62 && r.right > x0 - 4) texts.push(r);
      });
      const base = Number.isFinite(btnTop) ? btnTop : null;
      // a spot beside the buttons' own row if it is free of text, else above it or below it
      const tops = base === null ? [null] : [base + 4, base - 6, base + 14];
      let top: number | null = tops[0] ?? null;
      for (const t of tops) {
        if (t === null || !texts.some(r => r.top < t + 28 - 3 && r.bottom > t + 3)) { top = t; break; }
      }
      setPos(prev => {
        const n = { right: Math.max(10, Math.round(w - left + 6)), top: top === null ? null : Math.max(2, Math.round(top)) };
        return Math.abs(n.right - prev.right) > 1 || n.top !== prev.top ? n : prev;
      });
    };
    measure();
    const t = window.setInterval(measure, 1200);
    window.addEventListener('resize', measure);
    return () => { window.clearInterval(t); window.removeEventListener('resize', measure); };
  }, []);
  return pos;
}

/** The lobby's invite button (text "მოწვევა"): the ❓ stands right beside it, and follows it when the page scrolls. */
function useInviteSlot(active: boolean): { left: number; top: number } | null {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!active) { setPos(null); return; }
    const measure = () => {
      let found: DOMRect | null = null;
      document.querySelectorAll('button[data-game-invite]').forEach(el => {
        if (found) return;
        const r = el.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight)) return;
        const hit = document.elementFromPoint(r.left + r.width / 2, Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height / 2)));
        if (hit && (hit === el || el.contains(hit))) found = r; // under a sticky bar / another layer: the ? must not float over it
      });
      const r = found as DOMRect | null;
      setPos(prev => {
        if (!r) return prev === null ? prev : null;
        const n = { left: Math.min(Math.round(r.right + 8), window.innerWidth - 40), top: Math.round(r.top + (r.height - 32) / 2) };
        return prev && prev.left === n.left && prev.top === n.top ? prev : n;
      });
    };
    measure();
    const t = window.setInterval(measure, 250);
    window.addEventListener('scroll', measure, true); window.addEventListener('resize', measure);
    return () => { window.clearInterval(t); window.removeEventListener('scroll', measure, true); window.removeEventListener('resize', measure); };
  }, [active]);
  return pos;
}

/**
 * The one element a room adds: the guide opens by itself the first time somebody sits down in a lobby (never for a
 * watcher, never when the game is already going), and "❓" reopens it any time. Never shown again after it is closed.
 */
export function RoomGuide({ game, accent, spectator, phase }: { game: string; accent?: string; spectator: boolean; phase: 'lobby' | 'playing' | 'over' }) {
  const [open, setOpen] = useState(() => phase === 'lobby' && !spectator && !hasSeenGuide(game));
  const close = () => { markGuideSeen(game); setOpen(false); };
  const slot = useHeaderSlot();
  const inv = useInviteSlot(phase === 'lobby' && !open);
  // The game started while it was open: do not stand in the way.
  useEffect(() => { if (open && phase === 'playing') close(); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!GAME_GUIDES[game]) return null;
  return (
    <>
      {!open && phase === 'lobby' && inv && (
        <button onClick={() => setOpen(true)} aria-label="როგორ ვთამაშობთ" data-testid="guide-open" className="fixed vmk-hitf font-display font-black text-white flex items-center justify-center"
          style={inv ? { left: inv.left, top: inv.top, zIndex: 746, width: 32, height: 32, minWidth: 0, minHeight: 0, padding: 0, borderRadius: 16, fontSize: 15, lineHeight: 1, background: 'rgba(14,12,26,0.96)', border: `1.5px solid ${accent ?? '#4d9fff'}80`, boxShadow: '0 2px 8px rgba(0,0,0,.35)' } : { right: slot.right, top: slot.top ?? 'calc(env(safe-area-inset-top, 0px) + 14px)', zIndex: 746, width: 32, height: 32, minWidth: 0, minHeight: 0, padding: 0, borderRadius: 16, fontSize: 15, lineHeight: 1, background: 'rgba(14,12,26,0.96)', border: `1.5px solid ${accent ?? '#4d9fff'}80`, boxShadow: '0 2px 8px rgba(0,0,0,.35)' }}>?</button>
      )}
      {open && <GameGuide game={game} accent={accent} onClose={close} />}
    </>
  );
}
