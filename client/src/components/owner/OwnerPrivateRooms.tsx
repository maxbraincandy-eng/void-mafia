import { useCallback, useEffect, useState } from 'react';
import { emitWithAck } from '@/lib/socket';
import { useAuthStore } from '@/store/authStore';

interface Row { game: string; id: string; title: string; emoji: string; host: string; players: number; status: string; watchable: boolean }

/** 🔒 Private rooms, for the owner only (the server checks who asks). `game` limits the list to one game's screen. */
export function OwnerPrivateRooms({ game, onEntered }: { game?: string; onEntered?: () => void }) {
  const isOwner = useAuthStore(s => s.profile?.moderatorLevel === 'owner');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await emitWithAck<object, { ok: boolean; data?: Row[] }>('owner:private_list', {});
      if (r?.ok && r.data) setRows(r.data);
    } catch { /* the next pass tries again */ }
  }, []);
  useEffect(() => {
    if (!isOwner) return;
    void load();
    const t = window.setInterval(() => { void load(); }, 5000);
    return () => window.clearInterval(t);
  }, [isOwner, load]);

  const shown = rows.filter(r => !game || r.game === game);
  if (!isOwner || (game && shown.length === 0)) return null;

  const watch = async (row: Row) => {
    if (busy) return;
    setBusy(row.id); setError(null);
    try {
      const pass = await emitWithAck<object, { ok: boolean; error?: string; data?: { code: string } }>('owner:private_watch', { game: row.game, id: row.id });
      if (!pass.ok || !pass.data) throw new Error(pass.error ?? 'ვერ მოხერხდა');
      // Loaded on demand: it reaches into every game's store.
      const { openAsWatcher } = await import('@/lib/openAsWatcher');
      if (!(await openAsWatcher(row.game, pass.data.code))) throw new Error('ყურება ვერ მოხერხდა');
      onEntered?.();
    } catch (e: any) { setError(e?.message ?? 'ვერ მოხერხდა'); }
    setBusy(null);
  };

  return (
    <div className="rounded-xl p-3 space-y-2" style={{ border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.03)' }} data-testid="owner-private-rooms">
      <p className="font-mono text-[13px] text-white font-bold">🔒 პირადი ოთახები</p>
      <p className="font-mono text-[11px] text-white/50">მხოლოდ შენ ხედავ. შედიხარ უხილავად, მხოლოდ საყურებლად.</p>
      {shown.length === 0 && <p className="font-mono text-[12px] text-white/40">ახლა პირადი ოთახი არ არის.</p>}
      {shown.map(r => (
        <div key={`${r.game}:${r.id}`} className="flex items-center gap-2" data-testid="owner-private-row">
          <span className="text-lg" aria-hidden>{r.emoji}</span>
          <div className="flex-1 min-w-0">
            <p className="font-mono text-[13px] text-white truncate">🔒 {r.title}</p>
            <p className="font-mono text-[11px] text-white/50 truncate">{r.host} · {r.players} მოთ.</p>
          </div>
          {r.watchable
            ? <button onClick={() => { void watch(r); }} disabled={!!busy} data-testid="owner-private-watch" className="px-3 h-10 rounded-xl font-mono text-[12px] text-white disabled:opacity-50" style={{ border: '1px solid rgba(255,255,255,0.3)' }}>{busy === r.id ? '…' : 'ყურება'}</button>
            : <span className="font-mono text-[11px] text-white/40">ყურება არ აქვს</span>}
        </div>
      ))}
      {error && <p role="alert" className="font-mono text-[12px]" style={{ color: '#ff8ca3' }}>{error}</p>}
    </div>
  );
}
