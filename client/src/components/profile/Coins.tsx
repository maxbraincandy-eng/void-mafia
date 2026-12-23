import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/kit';
import { CoinHistoryModal } from '@/components/ui/CoinHistoryModal';
import { emitWithAck, socket } from '@/lib/socket';
import type { Res } from '@/types/index';
import { countdown, fmt } from './logic';
import type { ProfileSummary } from './useProfileSummary';

/** The day's free coins, and directly under them the balance. */
export function Coins({ daily, onClaimed, onOpenShop }: { daily: ProfileSummary['daily']; onClaimed: () => void; onOpenShop?: () => void }) {
  const [coins, setCoins] = useState<number | null>(null);
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [wallet, setWallet] = useState(false);
  const [history, setHistory] = useState(false);

  useEffect(() => {
    emitWithAck<null, Res<{ coins: number }>>('coins:balance').then(r => setCoins(r.ok ? r.data.coins : 0)).catch(() => setCoins(0));
    const on = ({ coins: c }: { coins: number }) => setCoins(c);
    socket.on('coins:updated' as any, on);
    return () => { socket.off('coins:updated' as any, on); };
  }, []);
  useEffect(() => { if (daily) setClaimed(daily.claimed); }, [daily]);
  useEffect(() => {
    if (!claimed) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [claimed]);
  // The day turned while the page was open: ask again.
  const left = daily ? daily.resetsAt - now : 0;
  useEffect(() => { if (claimed && daily && left <= 0) { setClaimed(false); onClaimed(); } }, [claimed, daily, left, onClaimed]);

  const claim = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await emitWithAck<null, Res<{ coins: number; balance: number; alreadyClaimed: boolean }>>('coins:daily_reward');
      if (r.ok) {
        setCoins(r.data.balance); setClaimed(true); setNow(Date.now());
        setMsg(r.data.alreadyClaimed ? null : `+${r.data.coins} ქოინი დაგემატა!`);
        onClaimed();
      } else setMsg('ვერ მოხერხდა — სცადე თავიდან.');
    } catch { setMsg('კავშირი გაწყდა — სცადე თავიდან.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="pf-stack">
      <button type="button" className="pf-btn" data-v={claimed ? 'done' : 'gold'} data-testid="pf-daily" disabled={busy || claimed} onClick={claim} style={{ width: '100%', minHeight: 56, flexWrap: 'wrap', opacity: claimed ? 1 : undefined, rowGap: 0 }}>
        {claimed ? (
          <span style={{ lineHeight: 1.35 }}>
            <span style={{ display: 'block' }}>✓ დღევანდელი ქოინები მიღებულია</span>
            {daily && <span className="pf-s" style={{ fontWeight: 500, fontVariantNumeric: 'tabular-nums' }}>შემდეგი {countdown(left)}-ში</span>}
          </span>
        ) : busy ? 'იღება…' : <>დღიური ქოინების მიღება · {daily?.amount ?? 50}</>}
      </button>
      {msg && <p role="status" style={{ textAlign: 'center', fontSize: 13, color: 'var(--vm-gold, #facc15)' }}>{msg}</p>}

      <button type="button" className="pf-card pf-row" data-testid="pf-balance" onClick={() => setWallet(true)}>
        <span className="pf-ic" aria-hidden>🪙</span>
        <span className="pf-grow">
          <span className="pf-s">ქოინების ბალანსი</span>
          <span className="pf-t" style={{ fontSize: 26, color: 'var(--vm-gold, #facc15)', fontVariantNumeric: 'tabular-nums' }}>{coins == null ? '—' : fmt(coins)}</span>
        </span>
        <span className="pf-chev" aria-hidden>›</span>
      </button>

      <Modal open={wallet} onClose={() => setWallet(false)} title="ჩემი საფულე" testId="pf-wallet" accent="#ffc83a">
        <div className="pf pf-stack" style={{ paddingBottom: 14, textAlign: 'center' }}>
          <p style={{ fontSize: 40, fontWeight: 800, color: 'var(--vm-gold, #facc15)', margin: '6px 0' }}>{coins == null ? '—' : fmt(coins)} <span style={{ fontSize: 24 }}>🪙</span></p>
          <button type="button" className="pf-btn" style={{ width: '100%' }} onClick={() => { setWallet(false); setHistory(true); }}>ტრანზაქციების ისტორია</button>
          {onOpenShop && <button type="button" className="pf-btn" data-v="accent" style={{ width: '100%' }} onClick={() => { setWallet(false); onOpenShop(); }}>ქოინების მაღაზია</button>}
        </div>
      </Modal>
      <CoinHistoryModal open={history} onClose={() => setHistory(false)} />
    </div>
  );
}
