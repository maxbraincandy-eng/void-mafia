import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CoinShopModal } from '@/components/ui/CoinShopModal';
import { CoinArt, Group, Screen, rise, tone } from '@/components/ui/menuKit';
import { Icon, SegmentedControl } from '@/components/ui/kit';
import { Ornament } from '@/components/profile/player/cover';
import { fmt, itemName } from '@/components/profile/logic';
import { useAuthStore } from '@/store/authStore';
import { useGiftStore } from '@/store/giftStore';
import { useLangStore, useT } from '@/store/langStore';
import { emitWithAck, socket } from '@/lib/socket';
import { giftNameKa } from '@/lib/giftLogic';
import type { CoinTransaction, Res, TxType } from '@/types/index';
import { byDay, byFlow, describeTx, goodsName, isGeorgian, totals, type Flow, type TxIcon } from './coinText';

interface Props {
  open: boolean;
  onClose: () => void;
}

const COLOR: Record<TxIcon, string> = {
  sun: '#f59e0b', gift: '#ec4899', bag: '#8b5cf6', refresh: '#10b981', coin: '#eab308', trophy: '#f97316',
  crown: '#fbbf24', userPlus: '#06b6d4', star: '#60a5fa', gamepad: '#34d399', shield: '#ef4444', mic: '#f472b6',
};
const KA_MONTHS = ['იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი', 'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'];
const fill = (s: string, params: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));

/** The wallet: the balance, what came in and what went out, day by day. */
export function CoinHistoryModal({ open, onClose }: Props) {
  const t = useT().wallet;
  const lang = useLangStore(s => s.lang);
  const profileId = useAuthStore(s => s.profile?.id ?? '');
  const [txs, setTxs] = useState<CoinTransaction[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [balance, setBalance] = useState<number | null>(null);
  const [flow, setFlow] = useState<Flow>('all');
  const [shop, setShop] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [list, coins] = await Promise.all([
        emitWithAck<Record<string, never>, Res<CoinTransaction[]>>('coins:transactions', {}),
        emitWithAck<null, Res<{ coins: number }>>('coins:balance').catch(() => null),
      ]);
      if (coins?.ok) setBalance(coins.data.coins);
      if (list.ok) setTxs(list.data); else setFailed(true);
    } catch { setFailed(true); }
  }, []);

  useEffect(() => {
    if (!open) return;
    setFlow('all');
    setTxs(null); // never yesterday's list under today's balance
    void load();
    // A purchase, a gift or the day's coins while the screen is open: the balance and the list follow.
    const on = ({ coins }: { coins: number }) => { setBalance(coins); void load(); };
    socket.on('coins:updated' as any, on);
    return () => { socket.off('coins:updated' as any, on); };
  }, [open, load]);

  const dayName = (day: number) => {
    const d = new Date(day), now = new Date();
    const days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - day) / 86_400_000);
    if (days === 0) return t.today;
    if (days === 1) return t.yesterday;
    const year = d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`;
    if (lang === 'ka') return `${d.getDate()} ${KA_MONTHS[d.getMonth()]}${year}`;
    return d.toLocaleDateString(lang, { day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) });
  };
  const hhmm = (ts: number) => { const d = new Date(ts), p = (n: number) => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };

  /** Title and, for a note of somebody's own that is not in Georgian, the note under it. */
  const text = (tx: CoinTransaction) => {
    const d = describeTx(tx);
    const type = t.type[tx.type as TxType] ?? t.type.grant;
    if (!d.key) return { icon: d.icon, title: d.raw && isGeorgian(d.raw) ? d.raw : type, note: d.raw && !isGeorgian(d.raw) ? d.raw : '' };
    const p = { ...d.params };
    if (p.name) {
      p.name = d.key === 'giftTo' ? (lang === 'ka' ? giftNameKa(p.name) : p.name)
        : p.itemId && lang === 'ka' && itemName({ id: p.itemId, name: p.name }) !== p.name ? itemName({ id: p.itemId, name: p.name })
        : d.key === 'league' || d.key === 'liveSent' ? p.name : goodsName(p.name, lang);
    }
    return { icon: d.icon, title: fill(t.tx[d.key], p), note: d.key === 'giftTo' ? type : '' };
  };

  const list = failed ? [] : txs ?? [];
  const sum = totals(list);
  const shown = byFlow(list, flow);

  return (
    <>
      <Screen open={open} onClose={() => { if (!shop) onClose(); }} title={t.title} testId="coin-history">
        <section className="vmm-pass vms-wallet vmm-rise" style={rise(0)}>
          <div className="vmm-cover" aria-hidden><div className="art" /><Ornament color="#ffd45e" /><i /></div>
          <div className="vms-balance">
            <CoinArt />
            <div>
              <small>{t.balance}</small>
              <b data-testid="wallet-balance">{balance == null ? '—' : fmt(balance)}</b>
            </div>
          </div>
          {list.length > 0 && (
            <>
              <div className="vms-totals">
                <div data-dir="in"><small>{t.income}</small><b>+{fmt(sum.income)}</b></div>
                <div data-dir="out"><small>{t.expense}</small><b>−{fmt(sum.expense)}</b></div>
              </div>
              <p className="vms-note">{fill(t.recent, { n: list.length })}</p>
            </>
          )}
          <div className="vmm-wallet">
            <button type="button" className="vmm-shop" onClick={() => setShop(true)} data-testid="wallet-shop">
              <Icon name="bag" size={20} weight={2.2} /><span>{t.shop}</span>
            </button>
            <button type="button" className="vms-ghost" onClick={() => useGiftStore.getState().openCenter()} data-testid="wallet-gifts">
              <Icon name="gift" size={20} weight={2} /><span>{t.gifts}</span>
            </button>
          </div>
        </section>

        {list.length > 0 && (
          <div className="vms-filter vmm-rise" style={rise(1)}>
            <SegmentedControl<Flow> label={t.title} value={flow} onChange={setFlow}
              options={[{ value: 'all', label: t.all }, { value: 'in', label: t.income }, { value: 'out', label: t.expense }]} />
          </div>
        )}

        {txs === null && !failed && (
          <div className="vmm-card" aria-busy="true" data-testid="wallet-loading">
            {[0, 1, 2, 3].map(i => <div key={i} className="vms-skel"><i /><span><b /><b /></span></div>)}
          </div>
        )}

        {failed && (
          <div className="vms-state" role="alert">
            <Icon name="wifiOff" size={34} />
            <b>{t.error}</b>
            <button type="button" className="vms-ghost" onClick={() => void load()}><Icon name="refresh" size={18} weight={2} />{t.retry}</button>
          </div>
        )}

        {txs !== null && !failed && shown.length === 0 && (
          <div className="vms-state" data-testid="wallet-empty">
            <CoinArt />
            <b>{list.length ? t.emptyFiltered : t.empty}</b>
            {!list.length && <small>{t.emptyHint}</small>}
          </div>
        )}

        {!failed && byDay(shown).map((g, i) => (
          <Group key={g.day} title={dayName(g.day)} n={Math.min(i + 2, 6)}>
            <div className="vmm-card">
              {g.rows.map(tx => {
                const x = text(tx);
                const plus = tx.amount >= 0;
                return (
                  <div key={tx.id} className="vmm-row vms-tx" style={tone(COLOR[x.icon])} data-testid="wallet-row">
                    <span className="vmm-ic"><Icon name={x.icon} size={20} weight={2} /></span>
                    <span className="vmm-rl">
                      <b>{x.title}</b>
                      {x.note && <small>{x.note}</small>}
                      <small>{hhmm(tx.createdAt)} · {fill(t.after, { n: fmt(tx.balanceAfter) })}</small>
                    </span>
                    <span className="vms-amount" data-dir={plus ? 'in' : 'out'}>{plus ? '+' : '−'}{fmt(Math.abs(tx.amount))}</span>
                  </div>
                );
              })}
            </div>
          </Group>
        ))}

        {!failed && list.length > 0 && <p className="vms-note">{fill(t.shown, { n: list.length })}</p>}
      </Screen>

      {/* The shop's own layers sit lower than this screen: it gets a layer of its own, above, straight in <body>. */}
      {shop && createPortal(
        <div style={{ position: 'relative', zIndex: 900 }} onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
          <CoinShopModal open onClose={() => setShop(false)} profileId={profileId} />
        </div>,
        document.body,
      )}
    </>
  );
}
