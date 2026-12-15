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
 * The one element a room adds: the guide opens by itself the first time somebody sits down in a lobby (never for a
 * watcher, never when the game is already going), and "❓" reopens it any time. Never shown again after it is closed.
 */
export function RoomGuide({ game, accent, spectator, phase }: { game: string; accent?: string; spectator: boolean; phase: 'lobby' | 'playing' | 'over' }) {
  const [open, setOpen] = useState(() => phase === 'lobby' && !spectator && !hasSeenGuide(game));
  const close = () => { markGuideSeen(game); setOpen(false); };
  // The game started while it was open: do not stand in the way.
  useEffect(() => { if (open && phase === 'playing') close(); }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!GAME_GUIDES[game]) return null;
  return (
    <>
      {!open && phase !== 'over' && (
        <button onClick={() => setOpen(true)} aria-label="როგორ ვთამაშობთ" data-testid="guide-open" className="fixed font-display font-black text-white"
          style={{ left: '50%', marginLeft: -20, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)', zIndex: 746, width: 40, height: 40, borderRadius: 20, fontSize: 17, background: 'rgba(14,12,26,0.96)', border: `1.5px solid ${accent ?? '#4d9fff'}80`, boxShadow: '0 4px 14px rgba(0,0,0,.4)' }}>❓</button>
      )}
      {open && <GameGuide game={game} accent={accent} onClose={close} />}
    </>
  );
}
