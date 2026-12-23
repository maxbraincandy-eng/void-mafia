import { useState, useRef, useCallback, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '@/store/langStore';
import { motion, AnimatePresence } from 'framer-motion';
import { socket } from '@/lib/socket';
import './voidgram.css';

const REACTIONS = ['🔥','❤️','😂','💀','🤝','👑'] as const;
export type ReactionEmoji = typeof REACTIONS[number];

interface Props {
  postId?: string;
  commentId?: string;
  myReaction: string | null;
  reactions: Record<string, number>;
  onReact: (emoji: string) => void;
  disabled?: boolean;
  /** Comment size; otherwise the post's action row. */
  compact?: boolean;
}

interface ReactorRow { emoji: string; username: string; avatar_url: string | null; player_id: string }

/** 6 buttons of 44px and the bar's own padding and border. */
const BAR_W = 6 * 44 + 14;

/**
 * A tap on the heart opens the emoji bar; a tap on the emoji you already gave takes it back. Nothing is held down: a long
 * press on iOS selects the page. The count beside the heart is its own button and lists who reacted.
 */
export function ReactionPicker({ postId, commentId, myReaction, reactions, onReact, disabled, compact }: Props) {
  const t = useT();
  const [bar, setBar] = useState<{ left: number; top: number } | null>(null);
  const [showWho, setShowWho] = useState(false);
  const [popoverPos, setPopoverPos] = useState({ x: 0, y: 0, above: true });
  const [reactors, setReactors] = useState<ReactorRow[] | null>(null);
  const [loadingWho, setLoadingWho] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const total = Object.values(reactions).reduce((a, b) => a + b, 0);
  const top = Object.entries(reactions).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e]) => e);
  const open = bar !== null;

  const toggleBar = () => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (open || !rect) { setBar(null); return; }
    setBar({
      left: Math.max(8, Math.min(rect.left - 6, window.innerWidth - BAR_W - 8)),
      // Above the heart; below it when the heart sits under the top nav.
      top: rect.top > 120 ? rect.top - 62 : rect.bottom + 6,
    });
  };

  // It goes away on a touch anywhere else and on any scroll (the bar is fixed to the screen, the heart is not).
  useEffect(() => {
    if (!open) return;
    const close = () => setBar(null);
    const outside = (e: Event) => {
      const n = e.target as Node;
      if (!barRef.current?.contains(n) && !btnRef.current?.contains(n)) close();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const fetchReactors = useCallback(() => {
    setLoadingWho(true);
    setReactors(null);
    const event = commentId ? 'community:get_comment_reaction_users' : 'community:get_reaction_users';
    const payload = commentId ? { commentId } : { postId };
    (socket as any).emit(event, payload, (res: any) => {
      setLoadingWho(false);
      if (res.ok) setReactors(res.data);
    });
  }, [postId, commentId]);

  const showReactors = () => {
    setBar(null);
    if (btnRef.current) {
      const rect = btnRef.current.getBoundingClientRect();
      const above = rect.top > window.innerHeight / 2;
      setPopoverPos({ x: Math.max(8, Math.min(rect.left, window.innerWidth - 276)), y: above ? rect.top - 8 : rect.bottom + 8, above });
    }
    setShowWho(true);
    fetchReactors();
  };

  // Group by emoji
  const grouped: Record<string, ReactorRow[]> = {};
  if (reactors) {
    for (const r of reactors) {
      if (!grouped[r.emoji]) grouped[r.emoji] = [];
      grouped[r.emoji].push(r);
    }
  }

  return (
    <>
      <div className="vg-react vg-noselect" data-compact={compact || undefined}>
        <button ref={btnRef} type="button" disabled={disabled} onClick={toggleBar} aria-label="რეაქცია" aria-haspopup="menu" aria-expanded={open}
          className="vg-heart" data-mine={myReaction ? true : undefined}>
          {myReaction
            ? <span>{myReaction}</span>
            : compact && top.length > 0 ? <span>{top.join('')}</span>
            : <svg width={compact ? 15 : 22} height={compact ? 15 : 22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z" /></svg>}
        </button>
        {total > 0 && (
          <button type="button" aria-label={t.commB.reactions} onClick={showReactors} className="vg-count">{total}</button>
        )}
      </div>

      {createPortal(
        <AnimatePresence>
          {bar && (
            <motion.div ref={barRef} role="menu" data-testid="react-bar" className="vg-bar vg-noselect" style={bar}
              initial={{ opacity: 0, scale: 0.9, y: 6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.9 }}
              transition={{ duration: 0.14 }}>
              {REACTIONS.map(emoji => (
                <button key={emoji} type="button" role="menuitemcheckbox" aria-checked={myReaction === emoji}
                  onClick={() => { navigator.vibrate?.(8); onReact(emoji); setBar(null); }}>
                  {emoji}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body
      )}

      {/* Who reacted — anchored popover via portal */}
      {createPortal(
        <AnimatePresence>
          {showWho && (
            <>
              <motion.div
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                style={{ position: 'fixed', inset: 0, zIndex: 400 }}
                onClick={() => setShowWho(false)}
              />
              <motion.div
                className="vg-noselect"
                initial={{ opacity: 0, scale: 0.88, y: popoverPos.above ? 8 : -8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.88 }}
                transition={{ type: 'spring', stiffness: 420, damping: 28 }}
                style={{
                  position: 'fixed',
                  left: popoverPos.x,
                  ...(popoverPos.above
                    ? { bottom: window.innerHeight - popoverPos.y }
                    : { top: popoverPos.y }),
                  zIndex: 401,
                  width: 'min(260px, calc(100vw - 32px))',
                  maxHeight: 280,
                  overflowY: 'auto',
                  background: 'rgba(8,4,22,0.97)',
                  backdropFilter: 'blur(24px) saturate(1.4)',
                  border: '1px solid rgba(155,0,255,0.2)',
                  borderRadius: 16,
                  padding: '14px 16px 16px',
                  boxShadow: '0 12px 40px rgba(0,0,0,0.7)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                  <p style={{ fontFamily: 'monospace', fontSize: 10, color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                    {t.commB.reactions}
                  </p>
                  <button onClick={() => setShowWho(false)}
                    style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.3)', cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0 }}>
                    ✕
                  </button>
                </div>

                {loadingWho && (
                  <div style={{ textAlign: 'center', padding: '20px 0' }}>
                    <div style={{
                      width: 18, height: 18,
                      border: '2px solid rgba(155,0,255,0.3)',
                      borderTopColor: '#9b00ff',
                      borderRadius: '50%',
                      animation: 'spin 0.7s linear infinite',
                      margin: '0 auto',
                    }} />
                  </div>
                )}

                {reactors && reactors.length === 0 && (
                  <p style={{ color: 'rgba(255,255,255,0.2)', fontFamily: 'monospace', fontSize: 11, textAlign: 'center', padding: '12px 0' }}>{t.commB.noneYet}</p>
                )}

                {reactors && Object.entries(grouped).map(([emoji, rows]) => (
                  <div key={emoji} style={{ marginBottom: 12 }}>
                    <p style={{ fontSize: 12, marginBottom: 6, color: 'rgba(255,255,255,0.4)', fontFamily: 'monospace' }}>
                      {emoji} <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.25)' }}>{rows.length}</span>
                    </p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      {rows.map(r => (
                        <div key={r.player_id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <div style={{
                            width: 26, height: 26, borderRadius: '50%', flexShrink: 0,
                            backgroundImage: r.avatar_url ? `url(${r.avatar_url})` : undefined,
                            backgroundSize: 'cover', backgroundPosition: 'center',
                            background: r.avatar_url ? undefined : 'rgba(155,0,255,0.15)',
                            border: '1px solid rgba(155,0,255,0.2)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, color: 'rgba(255,255,255,0.5)', fontFamily: 'monospace',
                          }}>
                            {!r.avatar_url && r.username[0]?.toUpperCase()}
                          </div>
                          <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'rgba(255,255,255,0.8)' }}>{r.username}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body
      )}
    </>
  );
}
