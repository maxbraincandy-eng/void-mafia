/**
 * The admin tools' one mount point (App, staff only): the floating shield, the quick panel, the full panel and what
 * they open (player card, sanction / confirmation sheet). All of it lives above every game screen, so opening it never
 * leaves a table or touches voice. The server (modQuick.ts, socket.ts) is the authority on who may do what.
 */
import { lazyRetry } from '@/lib/chunk';
import { useSocialStore } from '@/store/socialStore';
import { Suspense, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { socket, emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';
import { useModQuickStore, readFloatY, writeFloatY, type ModQuickCounts } from '@/store/modQuickStore';
import { Flash } from '@/components/mod/modUi';
import { AskSheet } from '@/components/mod/AskSheet';
import { RoomControl } from '@/components/mod/RoomControl';
import { UndoBar } from '@/components/mod/UndoBar';
import { PlayerCard } from '@/components/mod/PlayerCard';
import type { Res } from '@/components/mod/modShared';

const QuickSheet = lazyRetry(() => import('@/components/mod/QuickSheet'));
const ModConsole = lazyRetry(() => import('@/components/mod/ModConsole'));

const Z_BTN = 4900;
const RED = '#ff4d6d';

// ── floating shield ──────────────────────────────────────────────────
function FloatingShield({ mini = false }: { mini?: boolean }) {
  const { counts, openPanel } = useModQuickStore();
  const [y, setY] = useState(readFloatY);
  const drag = useRef<{ startY: number; startPct: number; moved: boolean } | null>(null);
  const wasDrag = useRef(false);
  const n = counts?.openReports ?? 0;

  return (
    <button
      aria-label="მოდერატორის სწრაფი პანელი"
      data-testid="modq-float"
      // A new touch starts clean: after a drag the browser swallows the click, and the "was a drag" flag used to stay set and eat the NEXT real tap — which is why the shield sometimes did not open.
      onPointerDown={e => { wasDrag.current = false; drag.current = { startY: e.clientY, startPct: y, moved: false }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerMove={e => {
        const d = drag.current; if (!d) return;
        const dy = e.clientY - d.startY;
        if (Math.abs(dy) > 12) d.moved = true; // a finger always wobbles a little: only a real drag counts
        if (d.moved) setY(Math.min(85, Math.max(12, d.startPct + (dy / window.innerHeight) * 100)));
      }}
      onPointerUp={() => { const d = drag.current; drag.current = null; if (d?.moved) { writeFloatY(y); wasDrag.current = true; } }}
      onPointerCancel={() => { drag.current = null; }}
      // Open on `click`, not on pointerup: the click that follows a pointerup would land on the backdrop the sheet has just put under the finger and close it again.
      onClick={() => { if (wasDrag.current) { wasDrag.current = false; return; } openPanel(); }}
      style={{ position: 'fixed', left: 0, top: `${y}%`, zIndex: Z_BTN, width: mini ? 20 : 40, height: 54, opacity: mini ? 0.55 : 0.7, padding: 0, border: '1px solid rgba(255,77,109,0.5)', borderLeft: 'none', borderRadius: '0 14px 14px 0',
        background: 'linear-gradient(135deg, rgba(60,10,28,0.94), rgba(20,8,40,0.94))', color: '#fff', fontSize: 20, boxShadow: '0 4px 16px rgba(0,0,0,0.5)', touchAction: 'none', userSelect: 'none', cursor: 'pointer' }}>
      {mini ? <span style={{ fontSize: 11 }}>›</span> : '🛡'}
      {n > 0 && (
        <span style={{ position: 'absolute', top: -6, right: -6, minWidth: 18, height: 18, padding: '0 4px', boxSizing: 'border-box', borderRadius: 9, background: RED, color: '#fff', fontSize: 11, fontWeight: 800, lineHeight: '18px', border: '1.5px solid rgba(10,6,24,0.95)' }}>{n > 99 ? '99+' : n}</span>
      )}
    </button>
  );
}

/** Mounted once in App. Renders nothing for anyone who is not a moderator. */
export function ModQuickPanel() {
  const isMod = useAuthStore(s => s.profile?.isModerator ?? false);
  const { open, hidden, setCounts, full } = useModQuickStore();
  // The side menu has the panels and the shield's switch itself; the floating one would lie on top of its rows.
  // Messages are a full screen too: the shield covered the chat.
  const menuOpen = useSocialStore(s => s.morePanelOpen || s.dmPanelOpen);
  const over = useModQuickStore(s => s.open || s.full || !!s.card || !!s.ask || !!s.room);

  // The profile sheet raises itself above the panels while one is open (PlayerSheet reads this).
  useEffect(() => {
    if (!over) return;
    document.body.dataset.mxOpen = '1';
    return () => { delete document.body.dataset.mxOpen; };
  }, [over]);
  // Somebody whose role was taken away keeps nothing open.
  useEffect(() => { if (!isMod) useModQuickStore.setState({ open: false, full: false, card: null, ask: null, room: null, undo: null }); }, [isMod]);

  // Badge: poll every 45 s while the panel is closed, plus the server's push when a report arrives.
  useEffect(() => {
    if (!isMod) { setCounts(null); return; }
    let stop = false;
    const pull = () => {
      if (stop || useModQuickStore.getState().open || document.visibilityState !== 'visible') return;
      emitWithAck<undefined, Res<ModQuickCounts>>('modq:counts').then(r => { if (!stop && r.ok) setCounts(r.data); }).catch(() => {});
    };
    pull();
    const t = setInterval(pull, 45_000);
    const onPush = (c: ModQuickCounts) => { if (!stop && c && typeof c.openReports === 'number') setCounts(c); };
    socket.on('modq:badge' as any, onPush);
    socket.on('connect', pull);
    return () => { stop = true; clearInterval(t); socket.off('modq:badge' as any, onPush); socket.off('connect', pull); };
  }, [isMod, setCounts]);

  if (!isMod) return null;
  return (
    <>
      {createPortal(!open && !full && !menuOpen && <FloatingShield mini={hidden} />, document.body)}
      <Suspense fallback={null}>
        {full && <ModConsole />}
        {open && <QuickSheet />}
      </Suspense>
      <RoomControl />
      <PlayerCard />
      <AskSheet />
      {createPortal(<div className="mx"><Flash /><UndoBar /></div>, document.body)}
    </>
  );
}
