/** «გაუქმება»: ten seconds to take back the reversible thing just done. */
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/kit';
import { useModQuickStore } from '@/store/modQuickStore';

export const UNDO_SECONDS = 10;

export function UndoBar() {
  const undo = useModQuickStore(s => s.undo);
  const [left, setLeft] = useState(UNDO_SECONDS);
  useEffect(() => {
    if (!undo) return;
    setLeft(UNDO_SECONDS);
    const t = window.setInterval(() => setLeft(n => { if (n <= 1) useModQuickStore.getState().clearUndo(); return n - 1; }), 1000);
    return () => window.clearInterval(t);
  }, [undo]);
  if (!undo) return null;
  const go = async () => {
    const { clearUndo, say, bump } = useModQuickStore.getState();
    clearUndo();
    try { await undo.run(); say('გაუქმდა'); } catch (e) { say((e as Error).message, true); }
    bump();
  };
  return (
    <div className="mx-undo" role="status" data-testid="mx-undo">
      <span className="mx-grow">{undo.text}</span>
      <Button size="sm" variant="secondary" onClick={() => void go()} data-testid="mx-undo-btn">გაუქმება ({left})</Button>
    </div>
  );
}
