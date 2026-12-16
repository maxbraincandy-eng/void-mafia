import { useState, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { emitWithAck, socket } from '@/lib/socket';
import { useGameStore } from '@/store/gameStore';
import { useAuthStore } from '@/store/authStore';
import { GiftAdminForm } from '@/components/gifts/GiftAdminForm';
import { GiftArt } from '@/components/gifts/GiftArt';
import { themeOf } from '@/components/gifts/giftTheme';
import type { GiftCatalogItem, CoinTransaction, PlayerProfilePublic, Res } from '@/types/index';

const TX_TYPE_LABEL: Record<string, string> = {
  grant: '+ Grant', deduct: '− Deduct', gift_sent: '↑ Sent', gift_received: '↓ Received',
  daily_reward: '☀ Daily', refund: '↩ Refund',
};
const TX_COLOR: Record<string, string> = {
  grant: 'text-neon-green', deduct: 'text-neon-red', gift_sent: 'text-white/50',
  gift_received: 'text-neon-cyan', daily_reward: 'text-amber-400', refund: 'text-neon-purple',
};

function Stars({ n, size = 'text-[12px]' }: { n: number; size?: string }) {
  return (
    <span className={size}>
      {Array.from({ length: 5 }).map((_, i) => (
        <span key={i} className={i < n ? 'text-amber-400' : 'text-white/10'}>★</span>
      ))}
    </span>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────

type Tab = 'catalog' | 'grants' | 'transactions';

export function EconomyAdminPage() {
  const addToast = useGameStore(s => s.addToast);
  const [tab, setTab]           = useState<Tab>('catalog');
  const [catalog, setCatalog]   = useState<GiftCatalogItem[]>([]);
  const [txs, setTxs]           = useState<CoinTransaction[]>([]);
  const [loading, setLoading]   = useState(false);
  const [editing, setEditing]   = useState<GiftCatalogItem | null>(null);
  const [showForm, setShowForm] = useState(false);

  // Grant/deduct state
  const [targetCode, setTargetCode]  = useState('');
  const [targetPlayer, setTarget]    = useState<PlayerProfilePublic | null>(null);
  const [grantAmount, setGrantAmt]   = useState('');
  const [grantDesc, setGrantDesc]    = useState('');
  const [grantMode, setGrantMode]    = useState<'grant' | 'deduct'>('grant');
  const [grantBusy, setGrantBusy]    = useState(false);
  const [lookupBusy, setLookupBusy] = useState(false);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    const res = await emitWithAck<null, Res<GiftCatalogItem[]>>('owner:gift_catalog_all');
    if (res.ok) setCatalog(res.data);
    setLoading(false);
  }, []);

  const loadTxs = useCallback(async () => {
    setLoading(true);
    const res = await emitWithAck<null, Res<CoinTransaction[]>>('owner:all_transactions');
    if (res.ok) setTxs(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    if (tab === 'catalog')      loadCatalog();
    if (tab === 'transactions') loadTxs();
  }, [tab, loadCatalog, loadTxs]);

  const lookupPlayer = async () => {
    if (!targetCode.trim()) return;
    setLookupBusy(true);
    try {
      const res = await emitWithAck<any, Res<PlayerProfilePublic>>('player:find_by_code', { friendCode: targetCode.trim() });
      if (res.ok) { setTarget(res.data); }
      else { addToast(res.error, 'error'); setTarget(null); }
    } finally { setLookupBusy(false); }
  };

  const doGrant = async () => {
    if (!targetPlayer) return;
    const amount = parseInt(grantAmount, 10);
    if (!amount || amount <= 0) { addToast('Enter a valid amount.', 'error'); return; }
    setGrantBusy(true);
    try {
      const event = grantMode === 'grant' ? 'owner:coins_grant' : 'owner:coins_deduct';
      const res = await emitWithAck<any, Res<{ newBalance: number }>>(event, {
        targetProfileId: targetPlayer.id,
        amount,
        description: grantDesc || (grantMode === 'grant' ? 'Owner grant' : 'Owner deduction'),
      });
      if (res.ok) {
        addToast(`Done. ${targetPlayer.username}'s new balance: ${res.data.newBalance} 🪙`, 'success');
        setGrantAmt('');
        setGrantDesc('');
      } else {
        addToast(res.error, 'error');
      }
    } finally { setGrantBusy(false); }
  };

  const handleGiftSave = async (data: any) => {
    if (editing) {
      const res = await emitWithAck<any, Res<GiftCatalogItem>>('owner:gift_update', { giftId: editing.id, ...data });
      if (!res.ok) throw new Error(res.error);
      addToast('საჩუქარი განახლდა.', 'success');
    } else {
      const res = await emitWithAck<any, Res<GiftCatalogItem>>('owner:gift_create', data);
      if (!res.ok) throw new Error(res.error);
      addToast('საჩუქარი შეიქმნა.', 'success');
    }
    setShowForm(false);
    setEditing(null);
    loadCatalog();
  };

  const toggleActive = async (g: GiftCatalogItem) => {
    setCatalog(list => list.map(x => (x.id === g.id ? { ...x, active: !g.active } : x)));
    const res = await emitWithAck<any, Res<GiftCatalogItem>>('owner:gift_update', { giftId: g.id, active: !g.active });
    if (!res.ok) { addToast(res.error, 'error'); loadCatalog(); }
  };

  // Admins make and edit gifts; moving coins and reading the ledger stay with the owner.
  const isOwnerLevel = useAuthStore(st => st.profile?.moderatorLevel === 'owner');
  const TABS: { id: Tab; label: string; icon: string }[] = [
    { id: 'catalog',      label: 'საჩუქრების კატალოგი', icon: '🎁' },
    ...(isOwnerLevel ? [
      { id: 'grants' as Tab,       label: 'მონეტები', icon: '🪙' },
      { id: 'transactions' as Tab, label: 'ტრანზაქციები', icon: '📋' },
    ] : []),
  ];

  return (
    <motion.div
      key="economy"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
      className="min-h-screen bg-void px-4 pt-6 pb-32"
    >
      {/* Header */}
      <div className="mb-5">
        <p className="font-mono text-[12px] uppercase tracking-[0.25em] text-amber-400/60 mb-0.5">Owner Panel</p>
        <h1 className="font-display font-bold text-white text-xl tracking-wide">Economy Admin</h1>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-5 rounded-2xl p-1 bg-white/3 border border-white/5" role="tablist">
        {TABS.map(t => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} data-testid={`econ-tab-${t.id}`}
            className={`flex-1 min-w-0 min-h-[52px] py-1.5 px-1 rounded-xl flex flex-col items-center justify-center gap-0.5 font-display font-bold text-[11.5px] leading-tight transition-all ${
              tab === t.id ? 'bg-amber-400/15 text-amber-300 border border-amber-400/30' : 'text-white/40 border border-transparent hover:text-white/60'
            }`}>
            <span className="text-[16px] leading-none">{t.icon}</span>
            <span className="text-center">{t.label}</span>
          </button>
        ))}
      </div>

      {/* ── Catalog ── */}
      {tab === 'catalog' && (
        <div>
          <div className="flex items-center justify-between mb-3 gap-2">
            <p className="font-display font-bold text-[14px] text-white/70">
              {catalog.length} საჩუქარი
              {catalog.some(g => !g.active) && <span className="font-mono font-normal text-[11.5px] text-white/35"> · {catalog.filter(g => !g.active).length} გამორთული</span>}
            </p>
            <button
              onClick={() => { setEditing(null); setShowForm(true); }} data-testid="gift-new"
              className="px-4 h-11 rounded-xl font-display font-bold text-[13px] text-[#2a1800] active:scale-95 transition-transform"
              style={{ background: 'linear-gradient(135deg,#ffd873,#f2a81d)', boxShadow: '0 4px 16px rgba(255,200,58,0.25)' }}
            >
              + ახალი საჩუქარი
            </button>
          </div>

          <AnimatePresence>
            {showForm && (
              <motion.div key={editing?.id ?? 'new'} initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="mb-4"
                ref={(el: HTMLDivElement | null) => { el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' }); }}>
                <GiftAdminForm
                  initial={editing}
                  onSave={handleGiftSave}
                  onCancel={() => { setShowForm(false); setEditing(null); }}
                />
              </motion.div>
            )}
          </AnimatePresence>

          {loading && catalog.length === 0 && <p className="text-white/30 font-mono text-xs text-center py-8">იტვირთება…</p>}

          <div className="space-y-2.5">
            {catalog.map(g => {
              const th = themeOf(g.rarity);
              return (
                <div key={g.id} data-testid={`gift-card-${g.id}`} className="rounded-2xl p-3 flex items-center gap-3"
                  style={{ background: 'rgba(255,255,255,0.03)', border: `1px solid ${g.active ? th.border : 'rgba(255,255,255,0.06)'}`, opacity: g.active ? 1 : 0.55 }}>
                  <GiftArt gift={{ giftIcon: g.icon, giftImageUrl: g.imageUrl, giftName: g.name, giftRarity: g.rarity }} size={60} glow={g.active} />
                  <div className="flex-1 min-w-0">
                    <p className="font-display font-bold text-[14px] text-white truncate">{g.name}</p>
                    <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                      <span className="font-mono text-[11px] font-bold flex-shrink-0" style={{ color: th.main }}>{th.label}</span>
                      <Stars n={g.stars} size="text-[11px] flex-shrink-0" />
                    </div>
                    <p className="font-mono text-[12.5px] font-bold text-amber-300 mt-0.5">🪙 {g.price}{!g.active && <span className="ml-2 font-normal text-white/40">· გამორთულია</span>}</p>
                  </div>
                  <div className="flex flex-col items-stretch gap-1.5 flex-shrink-0">
                    <button onClick={() => { setEditing(g); setShowForm(true); }} data-testid={`gift-edit-${g.id}`}
                      className="px-3 h-9 rounded-lg border border-white/14 text-white/75 font-display font-bold text-[12px] active:scale-95 transition-transform bg-white/4">✏️ შეცვლა</button>
                    <button onClick={() => void toggleActive(g)} data-testid={`gift-toggle-${g.id}`} role="switch" aria-checked={g.active}
                      className="px-3 h-9 rounded-lg font-display font-bold text-[12px] active:scale-95 transition-transform"
                      style={g.active
                        ? { background: 'rgba(255,90,110,0.10)', border: '1px solid rgba(255,90,110,0.35)', color: '#ff9aa8' }
                        : { background: 'rgba(80,220,140,0.12)', border: '1px solid rgba(80,220,140,0.4)', color: '#7ff0b4' }}>
                      {g.active ? 'გამორთვა' : 'ჩართვა'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Grants ── */}
      {tab === 'grants' && (
        <div className="space-y-4">
          {/* Player lookup */}
          <div className="rounded-xl border border-white/10 p-4">
            <p className="font-mono text-[12px] uppercase tracking-widest text-white/30 mb-3">Find Player by Friend Code</p>
            <div className="flex gap-2">
              <input
                value={targetCode}
                onChange={e => setTargetCode(e.target.value.toUpperCase())}
                placeholder="FRIEND CODE"
                className="flex-1 px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white font-mono text-xs placeholder-white/20 focus:outline-none focus:border-neon-cyan/40 uppercase"
                onKeyDown={e => e.key === 'Enter' && lookupPlayer()}
              />
              <button onClick={lookupPlayer} disabled={lookupBusy}
                className="px-4 py-2 rounded-lg bg-white/5 border border-white/10 text-white/60 font-mono text-xs uppercase tracking-widest hover:border-white/20 disabled:opacity-40">
                {lookupBusy ? '...' : 'Find'}
              </button>
            </div>

            {targetPlayer && (
              <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                className="mt-3 flex items-center gap-2.5 rounded-lg px-3 py-2 bg-white/4 border border-white/8">
                <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-base overflow-hidden">
                  {targetPlayer.avatarUrl
                    ? <img src={targetPlayer.avatarUrl} alt="" className="w-full h-full object-cover" />
                    : <span>{targetPlayer.avatar}</span>}
                </div>
                <div>
                  <p className="font-mono text-xs text-white font-bold">{targetPlayer.username}</p>
                  <p className="font-mono text-[12px] text-white/30">#{targetPlayer.publicId}</p>
                </div>
              </motion.div>
            )}
          </div>

          {/* Grant / deduct */}
          {targetPlayer && (
            <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
              className="rounded-xl border border-amber-400/20 p-4 bg-amber-400/4">
              <p className="font-mono text-[12px] uppercase tracking-widest text-amber-400/60 mb-3">
                Adjust coins for {targetPlayer.username}
              </p>

              <div className="flex gap-1 mb-3 rounded-lg p-1 bg-black/20 border border-white/5">
                {(['grant', 'deduct'] as const).map(m => (
                  <button key={m} onClick={() => setGrantMode(m)}
                    className={`flex-1 py-1.5 rounded font-mono text-[12px] uppercase tracking-widest transition-all ${
                      grantMode === m
                        ? m === 'grant' ? 'bg-neon-green/15 text-neon-green border border-neon-green/25' : 'bg-neon-red/15 text-neon-red border border-neon-red/25'
                        : 'text-white/30'
                    }`}>
                    {m === 'grant' ? '+ Grant' : '− Deduct'}
                  </button>
                ))}
              </div>

              <div className="space-y-2 mb-3">
                <input type="number" min={1} value={grantAmount} onChange={e => setGrantAmt(e.target.value)}
                  placeholder="Amount"
                  className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white font-mono text-xs placeholder-white/20 focus:outline-none focus:border-amber-400/40" />
                <input value={grantDesc} onChange={e => setGrantDesc(e.target.value)} maxLength={120}
                  placeholder="Reason / description"
                  className="w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white font-mono text-xs placeholder-white/20 focus:outline-none focus:border-amber-400/40" />
              </div>

              <button onClick={doGrant} disabled={grantBusy || !grantAmount}
                className={`w-full py-2.5 rounded-lg font-mono text-xs uppercase tracking-widest font-bold transition-all disabled:opacity-40
                  ${grantMode === 'grant' ? 'bg-neon-green/10 border border-neon-green/30 text-neon-green hover:bg-neon-green/20' : 'bg-neon-red/10 border border-neon-red/30 text-neon-red hover:bg-neon-red/20'}`}>
                {grantBusy ? 'Processing...' : grantMode === 'grant' ? `Grant ${grantAmount || '?'} coins` : `Deduct ${grantAmount || '?'} coins`}
              </button>
            </motion.div>
          )}
        </div>
      )}

      {/* ── Transactions ── */}
      {tab === 'transactions' && (
        <div>
          <div className="flex items-center justify-between mb-3">
            <p className="font-mono text-[12px] uppercase tracking-widest text-white/30">Last 500 transactions</p>
            <button onClick={loadTxs} className="px-3 py-1.5 rounded-lg border border-white/10 text-white/40 font-mono text-[12px] uppercase hover:border-white/20">
              Refresh
            </button>
          </div>

          {loading && <p className="text-white/20 font-mono text-xs text-center py-8">Loading...</p>}

          <div className="space-y-1.5">
            {txs.map(tx => (
              <div key={tx.id} className="rounded-lg px-3 py-2 flex items-center gap-2"
                style={{ background: 'rgba(255,255,255,0.025)', border: '1px solid rgba(255,255,255,0.05)' }}>
                <span className={`font-mono text-[12px] uppercase tracking-widest min-w-[70px] ${TX_COLOR[tx.type] ?? 'text-white/40'}`}>
                  {TX_TYPE_LABEL[tx.type] ?? tx.type}
                </span>
                <span className={`font-mono text-xs font-bold min-w-[50px] text-right ${tx.amount >= 0 ? 'text-neon-green' : 'text-neon-red'}`}>
                  {tx.amount >= 0 ? '+' : ''}{tx.amount}
                </span>
                <span className="font-mono text-[12px] text-white/25 min-w-[50px]">→ {tx.balanceAfter}</span>
                <span className="font-mono text-[12px] text-white/35 flex-1 truncate">{tx.description}</span>
                <span className="font-mono text-[12px] text-white/20">{new Date(tx.createdAt).toLocaleDateString()}</span>
              </div>
            ))}
            {txs.length === 0 && !loading && (
              <p className="text-white/20 font-mono text-xs text-center py-8">No transactions yet.</p>
            )}
          </div>
        </div>
      )}
    </motion.div>
  );
}
