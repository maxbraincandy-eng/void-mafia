import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { PROFILE_BACKGROUNDS, NAME_COLORS, NAME_COLOR_PRICES, RARITY_COLOR, nameColorGlow, nameColorUI, type CosmeticRarity } from '@/constants/cosmetics';
import { SPACE_THEME_DEFS, itemIdForTheme } from '@/constants/spaceThemes';
import { PERK_ACCENT, PERK_EMOJI, type PerkDef, type PerkState, type TogglePerk } from '@/constants/perks';
import { emitWithAck, socket } from '@/lib/socket';
import { isNativeApp } from '@/lib/platform';
import { useAuthStore } from '@/store/authStore';
import { useNameColorStore } from '@/store/nameColorStore';
import { useLangStore, useT } from '@/store/langStore';
import { CoinArt, Screen, rise } from '@/components/ui/menuKit';
import { Icon, Modal, type IconName } from '@/components/ui/kit';
import { Ornament } from '@/components/profile/player/cover';
import { fmt } from '@/components/profile/logic';
import type { PlayerCosmetics, Res } from '@/types/index';
import './coinShop.css';

interface CoinPackage {
  id: string;
  coins: number;
  price: number;
  label: string;
  bonus: string;
}

/** Which own-once flag backs each perk id (null = not an own-once perk). */
function perkOwned(p: PerkState | null, id: string): boolean {
  if (!p) return false;
  switch (id) {
    case 'invisible': return p.ownsInvisible;
    case 'anon':      return p.ownsAnon;
    case 'entrance':  return p.ownsEntrance;
    case 'roomskin':  return p.ownsRoomSkin;
    case 'voicemask': return p.ownsVoiceMask;
    case 'notebook':  return p.ownsNotebook;
    default:          return false;
  }
}
function perkMode(p: PerkState | null, id: string): 'off' | 'always' {
  if (!p) return 'off';
  switch (id) {
    case 'invisible': return p.invisibleMode;
    case 'anon':      return p.anonMode;
    case 'entrance':  return p.entranceMode;
    case 'voicemask': return p.voiceMaskMode;
    default:          return 'off';
  }
}

type Tab = 'coins' | 'items' | 'backgrounds' | 'names' | 'spaces';
const TABS: { id: Tab; icon: IconName }[] = [
  { id: 'coins', icon: 'coin' }, { id: 'items', icon: 'bag' }, { id: 'backgrounds', icon: 'image' },
  { id: 'names', icon: 'edit' }, { id: 'spaces', icon: 'globe' },
];

type Shop = ReturnType<typeof useT>['shop'];
/** What the server says when it refuses a cosmetic, in the player's words. Its Georgian messages are kept. */
function explain(t: Shop, error: unknown): string {
  const e = typeof error === 'string' ? error : '';
  if (/[\u10A0-\u10FF]/.test(e)) return e;
  if (e.startsWith('Not enough coins')) return t.poorTitle;
  return t.fail;
}
const fill = (s: string, n: number | string) => s.replace('{n}', String(n));

/** Something the player is about to spend coins on. */
interface Ask { name: string; price: number; art: ReactNode; buy: () => void }

interface Props {
  open: boolean;
  onClose: () => void;
  profileId: string;
  coins?: number | null;
  onCoinsChange?: (newBalance: number) => void;
}

export function CoinShopModal({ open, onClose, profileId, coins: propCoins, onCoinsChange }: Props) {
  const all = useT();
  const t = all.shop;
  const lang = useLangStore(s => s.lang);
  const [shopTab, setShopTab] = useState<Tab>('coins');
  const [packages, setPackages] = useState<CoinPackage[] | null>(null);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [packFailed, setPackFailed] = useState(false);
  const [buying, setBuying] = useState<string | null>(null);
  const [perks, setPerks] = useState<PerkState | null>(null);
  const [perkCatalog, setPerkCatalog] = useState<PerkDef[] | null>(null);
  const [perkFailed, setPerkFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [balance, setBalance] = useState<number | null>(propCoins ?? null);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** The name colour being tried on (not bought or worn). */
  const [trying, setTrying] = useState<string | null>(null);
  const profile = useAuthStore(s => s.profile);
  // Inside the native app, Stripe/card checkout for digital goods is not allowed
  // by Google Play / Apple. Store billing (RevenueCat) is wired separately; until
  // it's live the coin-buying tab shows an "in-app purchases coming" state here.
  const native = isNativeApp();
  const unlockedItems = profile?.cosmetics?.unlockedItems ?? [];
  const equippedNameColor = profile?.cosmetics?.equippedNameColor ?? null;
  const equippedWallpaper = profile?.cosmetics?.equippedWallpaper ?? null;
  const myName = profile?.username ?? all.morePanel.guest;
  const nameOf = (id: string, fallback: string) => (t.names as Record<string, string>)[id] ?? fallback;
  const rarity = (r: CosmeticRarity) => <span className="shp-rarity" style={{ color: RARITY_COLOR[r] }}>{t.rarity[r]}</span>;

  const loadPackages = useCallback(async () => {
    setPackFailed(false);
    try {
      const data = await (await fetch('/api/shop/packages')).json();
      // The server answers { ok, data: [...], stripeEnabled }.
      if (!data?.ok || !Array.isArray(data.data)) { setPackFailed(true); return; }
      setPackages(data.data);
      setStripeEnabled(!!data.stripeEnabled);
    } catch { setPackFailed(true); }
  }, []);

  useEffect(() => {
    if (!open) return;
    setMsg(null); setAsk(null); setTrying(null);
    void loadPackages();
    emitWithAck<null, Res<{ coins: number }>>('coins:balance').then(r => { if (r.ok) setBalance(r.data.coins); }).catch(() => {});
    const on = ({ coins }: { coins: number }) => setBalance(coins);
    socket.on('coins:updated' as any, on);
    return () => { socket.off('coins:updated' as any, on); };
  }, [open, loadPackages]);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(id);
  }, [msg]);

  // ── Items (perks) tab ──────────────────────────────────────────────
  const loadPerks = async () => {
    setPerkFailed(false);
    try {
      // No payload — server handler is (cb)=>…, so emitWithAck must send only the ack.
      const res = await emitWithAck<undefined, Res<{ perks: PerkState; catalog: PerkDef[] }>>('perks:get');
      if ('ok' in res && res.ok) { setPerks(res.data.perks); setPerkCatalog(res.data.catalog); }
      else setPerkFailed(true);
    } catch { setPerkFailed(true); /* leave prior state */ }
  };
  useEffect(() => { if (open && shopTab === 'items') loadPerks(); }, [open, shopTab]);

  const spent = (coins: number) => { setBalance(coins); onCoinsChange?.(coins); };

  const buyPerk = async (perkId: string) => {
    if (busy) return;
    setBusy(perkId); setMsg(null);
    try {
      const res = await emitWithAck<{ perkId: string }, Res<{ perks: PerkState; coins: number }>>('perks:buy', { perkId });
      if ('ok' in res && res.ok) {
        setPerks(res.data.perks);
        spent(res.data.coins);
        setMsg({ text: t.bought });
      } else setMsg({ text: explain(t, 'error' in res ? res.error : ''), bad: true });
    } catch { setMsg({ text: t.netError, bad: true }); }
    finally { setBusy(null); }
  };

  const configurePerk = async (which: TogglePerk, mode: 'off' | 'always') => {
    try {
      const res = await emitWithAck<{ which: string; mode: string }, Res<{ perks: PerkState }>>('perks:configure', { which, mode });
      if ('ok' in res && res.ok) setPerks(res.data.perks);
      else setMsg({ text: t.fail, bad: true });
    } catch { setMsg({ text: t.netError, bad: true }); }
  };

  const handleBuy = async (pkg: CoinPackage) => {
    // Never route to Stripe from inside the native app (store-policy violation).
    if (native || !stripeEnabled) return;
    if (buying) return;
    setBuying(pkg.id);
    setMsg(null);
    try {
      const res = await fetch('/api/shop/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('void-mafia-session-token') ?? ''}`,
        },
        body: JSON.stringify({ packageId: pkg.id, profileId }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setMsg({ text: t.checkoutFail, bad: true });
        return;
      }
      window.location.href = data.url;
    } catch {
      setMsg({ text: t.netError, bad: true });
    } finally {
      setBuying(null);
    }
  };

  /** Backgrounds, name colours and space themes are all one purchase on the server. */
  const buyCosmetic = async (itemId: string, done: string) => {
    if (busy) return;
    setBusy(itemId); setMsg(null);
    try {
      const res = await emitWithAck<{ itemId: string }, Res<{ cosmetics: PlayerCosmetics; newBalance: number }>>(
        'cosmetics:buy_item' as any, { itemId },
      );
      if (res.ok) {
        useAuthStore.setState(s => s.profile ? { profile: { ...s.profile!, cosmetics: res.data.cosmetics } } : s);
        spent(res.data.newBalance);
        setMsg({ text: done });
      } else setMsg({ text: explain(t, (res as any).error), bad: true });
    } catch { setMsg({ text: t.netError, bad: true }); }
    finally { setBusy(null); }
  };

  const equip = async (type: 'name_color' | 'wallpaper', itemId: string | null) => {
    if (busy) return;
    setBusy(itemId ?? '__off'); setMsg(null);
    try {
      const res = await emitWithAck<{ type: string; itemId: string | null }, Res<PlayerCosmetics>>(
        'cosmetics:equip' as any, { type, itemId },
      );
      if (res.ok) {
        useAuthStore.setState(s => s.profile ? { profile: { ...s.profile!, cosmetics: res.data } } : s);
        if (type === 'name_color' && profile?.id) useNameColorStore.getState().setLocal(profile.id, itemId);
        setTrying(null);
        setMsg({ text: itemId ? t.equippedMsg : t.removedMsg });
      } else setMsg({ text: explain(t, (res as any).error), bad: true });
    } catch { setMsg({ text: t.netError, bad: true }); }
    finally { setBusy(null); }
  };

  /* Plain functions, not components: a component made here would be a new one on every render and remount its button. */
  /** A price in gold. Tapping asks first; with too few coins the question says how many are missing. */
  const priceButton = (id: string, price: number, name: string, art: ReactNode, buy: () => void, more?: boolean) => (
    <button type="button" className="shp-price" data-poor={balance != null && balance < price ? 'true' : undefined} disabled={!!busy}
      onClick={() => setAsk({ name, price, art, buy })} aria-label={`${t.buy}: ${name}, ${price}`} data-testid={`buy-${id}`}>
      {busy === id ? '…' : <><CoinArt />{fmt(price)}{more && <Icon name="plus" size={15} weight={2.6} />}</>}
    </button>
  );
  const ownedMark = (text: string, on?: boolean) => (
    <span className="shp-owned" data-on={on ? 'true' : undefined}><Icon name="check" size={16} weight={2.6} />{text}</span>
  );
  const stateBlock = (icon: IconName, title: string, text?: string, retry?: () => void) => (
    <div className="vms-state" role={retry ? 'alert' : undefined}>
      <Icon name={icon} size={34} />
      <b>{title}</b>
      {text && <small>{text}</small>}
      {retry && <button type="button" className="vms-ghost" onClick={retry}><Icon name="refresh" size={18} weight={2} />{all.wallet.retry}</button>}
    </div>
  );
  const skeleton = (
    <div className="vmm-card" aria-busy="true">
      {[0, 1, 2].map(i => <div key={i} className="vms-skel"><i /><span><b /><b /></span></div>)}
    </div>
  );

  const shownColor = NAME_COLORS.find(n => n.id === (trying ?? equippedNameColor))?.color ?? null;
  const poor = !!ask && balance != null && balance < ask.price;

  return (
    <>
      <Screen open={open} onClose={() => { if (!ask) onClose(); }} title={t.title} testId="coin-shop" layer={891}>
        <section className="vmm-pass vms-wallet shp-balance vmm-rise" style={rise(0)}>
          <div className="vmm-cover" aria-hidden><div className="art" /><Ornament color="#ffd45e" /><i /></div>
          <div className="vms-balance">
            <CoinArt />
            <div>
              <small>{all.wallet.balance}</small>
              <b data-testid="shop-balance">{balance == null ? '—' : fmt(balance)}</b>
            </div>
          </div>
        </section>

        <div className="shp-tabs" role="tablist" aria-label={t.title}>
          {TABS.map(x => (
            <button key={x.id} type="button" role="tab" aria-selected={shopTab === x.id} onClick={() => { setShopTab(x.id); setMsg(null); }} data-testid={`tab-${x.id}`}>
              <Icon name={x.icon} size={20} weight={2} />
              <span>{t.tab[x.id]}</span>
            </button>
          ))}
        </div>

        {msg && <p className="shp-msg" data-bad={msg.bad ? 'true' : undefined} role="status">{msg.text}</p>}
        <p className="vms-note">{t.tabSub[shopTab]}</p>

        {/* ── Coins ── Inside the native app: store billing (Google Play / Apple) is required for digital goods,
            so the Stripe list is hidden. Cosmetic tabs (bought with already-owned coins) still work in-app. */}
        {shopTab === 'coins' && native && stateBlock('coin', t.native, t.nativeSub)}

        {shopTab === 'coins' && !native && (
          packFailed ? stateBlock('wifiOff', t.packError, undefined, () => void loadPackages())
          : !packages ? skeleton
          : !packages.length ? stateBlock('coin', t.noPacks)
          : (
            <>
              {!stripeEnabled && (
                <div className="shp-notice" data-testid="shop-not-ready">
                  <Icon name="info" size={24} weight={2} />
                  <span><b>{t.notReady}</b><small>{t.notReadySub}</small></span>
                </div>
              )}
              {stripeEnabled && (
                <p className="shp-trust">
                  <span><Icon name="lock" size={14} weight={2} />{t.secure}</span>
                  <span><Icon name="check" size={14} weight={2.4} />{t.instant}</span>
                  <span><Icon name="shield" size={14} weight={2} />Stripe</span>
                </p>
              )}
              {packages.map((pkg, i) => {
                const bonus = pkg.bonus?.match(/[\d,]+/)?.[0];
                return (
                  <button key={pkg.id} type="button" className="shp-pack vmm-rise" style={rise(i + 1)} data-hot={i === 2 ? 'true' : undefined} data-testid="shop-pack"
                    disabled={!stripeEnabled || !!buying} onClick={() => handleBuy(pkg)}>
                    <span className="shp-stack" aria-hidden data-n={Math.min(i + 1, 3)}>{Array.from({ length: Math.min(i + 1, 3) }, (_, k) => <CoinArt key={k} />)}</span>
                    <span className="shp-pack-text">
                      <b>{fill(t.pack, fmt(pkg.coins))}</b>
                      {bonus && <small>{fill(t.bonus, fmt(Number(bonus.replace(/,/g, ''))))}</small>}
                      {i === 2 && <em>{t.popular}</em>}
                    </span>
                    <span className="shp-pack-price">
                      {buying === pkg.id ? '…' : `$${(pkg.price / 100).toFixed(2)}`}
                      {!stripeEnabled && <small>{t.soon}</small>}
                    </span>
                  </button>
                );
              })}
              {stripeEnabled && <p className="vms-note">{t.disclaimer}</p>}
            </>
          )
        )}

        {/* ── Items (perks) ── */}
        {shopTab === 'items' && (
          perkCatalog === null ? (perkFailed ? stateBlock('wifiOff', t.itemsError, undefined, () => void loadPerks()) : skeleton)
          : (
            <>
              {perkCatalog.map(item => {
                const owned = perkOwned(perks, item.id);
                const isToggle = item.kind === 'toggle';
                const on = perkMode(perks, item.id) === 'always';
                const untilMs = item.id === 'vip' ? perks?.vipUntil : item.id === 'coinmagnet' ? perks?.coinMagnetUntil : null;
                const active = untilMs != null && untilMs > Date.now();
                const units = item.id === 'xpboost' ? (perks?.xpBoostGames ?? 0)
                  : item.id === 'stickers' ? (perks?.stickers ?? 0)
                  : item.id === 'postboost' ? (perks?.postBoosts ?? 0) : 0;
                const words = lang === 'ka' ? null : (t.perks as Record<string, { name: string; desc: string }>)[item.id];
                const name = words?.name || (lang === 'ka' ? item.ka : item.name);
                const desc = words?.desc || item.desc;
                const state = isToggle && owned ? (on ? t.switchOn : t.switchOff)
                  : item.kind === 'unlock' && owned ? t.unlocked
                  : active ? fill(t.hoursLeft, Math.max(1, Math.ceil((untilMs! - Date.now()) / 3_600_000)))
                  : units > 0 ? fill(t.unitsLeft, units) : '';
                const art = <span className="shp-art" style={{ '--c': `rgb(${PERK_ACCENT[item.id] ?? '155,0,255'})` } as CSSProperties} aria-hidden>{PERK_EMOJI[item.id] ?? '🎁'}</span>;
                return (
                  <article key={item.id} className="shp-item" data-testid={`item-${item.id}`} data-owned={owned ? 'true' : undefined}>
                    {art}
                    <div className="shp-item-text">
                      <b>{name}</b>
                      <small>{desc}</small>
                    </div>
                    <div className="shp-item-foot">
                      <span className="shp-state" data-live={state ? 'true' : undefined}>{state}</span>
                      {isToggle && owned ? (
                        <button type="button" role="switch" aria-checked={on} aria-label={name} className="shp-switch" onClick={() => void configurePerk(item.id as TogglePerk, on ? 'off' : 'always')}>
                          <span className="vmm-sw" aria-hidden />
                        </button>
                      ) : item.kind === 'unlock' && owned ? ownedMark(t.owned)
                      : priceButton(item.id, item.price, name, art, () => void buyPerk(item.id), active || units > 0)}
                    </div>
                  </article>
                );
              })}
              <p className="vms-note">{t.itemsFoot}</p>
            </>
          )
        )}

        {/* ── Profile backgrounds ── */}
        {shopTab === 'backgrounds' && (
          <div className="shp-grid">
            {PROFILE_BACKGROUNDS.map(bg => {
              const owned = bg.price === 0 || unlockedItems.includes(bg.id);
              const equipped = equippedWallpaper === bg.id;
              const name = nameOf(bg.id, bg.name);
              const scene = (
                <span className="shp-preview shp-profile" style={{ background: bg.css, '--c': bg.accent } as CSSProperties} aria-hidden>
                  <i className="glow" /><i className="av">{profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile?.avatar ?? '👤'}</i>
                  <em>{myName}</em><i className="bar" /><i className="bar" />
                </span>
              );
              return (
                <article key={bg.id} className="shp-card" data-testid={`card-${bg.id}`} data-on={equipped ? 'true' : undefined}>
                  {scene}
                  <b>{name}</b>
                  {rarity(bg.rarity)}
                  {equipped ? ownedMark(t.equipped, true)
                  : owned && unlockedItems.includes(bg.id) ? <button type="button" className="vms-ghost" disabled={!!busy} onClick={() => void equip('wallpaper', bg.id)} data-testid={`equip-${bg.id}`}>{busy === bg.id ? '…' : t.equip}</button>
                  : owned ? ownedMark(t.free)
                  : priceButton(bg.id, bg.price, name, scene, () => void buyCosmetic(bg.id, t.boughtEquip))}
                </article>
              );
            })}
          </div>
        )}

        {/* ── Name colours ── */}
        {shopTab === 'names' && (
          <>
            <div className="shp-try" data-testid="name-preview">
              <span className="shp-try-av" aria-hidden>{profile?.avatarUrl ? <img src={profile.avatarUrl} alt="" /> : profile?.avatar ?? '👤'}</span>
              <span className="shp-try-text">
                <small>{t.preview}</small>
                <b style={{ color: shownColor ?? undefined, textShadow: nameColorGlow(shownColor) }}>{myName}</b>
                <span>{t.previewLine}</span>
              </span>
            </div>
            {equippedNameColor && (
              <button type="button" className="vms-ghost" disabled={!!busy} onClick={() => void equip('name_color', null)} data-testid="remove-color">
                {busy === '__off' ? '…' : t.removeColor}
              </button>
            )}
            <div className="shp-grid">
              {NAME_COLORS.map(nc => {
                const owned = unlockedItems.includes(nc.id);
                const equipped = equippedNameColor === nc.id;
                const price = NAME_COLOR_PRICES[nc.id];
                const name = nameOf(nc.id, nc.name);
                const sample = <span className="shp-preview shp-name" aria-hidden><b style={{ color: nc.color, textShadow: nameColorGlow(nc.color) }}>{myName}</b></span>;
                return (
                  <article key={nc.id} className="shp-card" data-testid={`card-${nc.id}`} data-on={equipped ? 'true' : undefined} data-trying={trying === nc.id ? 'true' : undefined}
                    style={{ '--c': nameColorUI(nc.color) } as CSSProperties}>
                    <button type="button" className="shp-tryit" onClick={() => setTrying(nc.id)} aria-label={`${t.preview}: ${name}`} aria-pressed={trying === nc.id}>{sample}</button>
                    <b>{name}</b>
                    {rarity(nc.rarity)}
                    {equipped ? ownedMark(t.equipped, true)
                    : owned ? <button type="button" className="vms-ghost" disabled={!!busy} onClick={() => void equip('name_color', nc.id)} data-testid={`equip-${nc.id}`}>{busy === nc.id ? '…' : t.equip}</button>
                    : price != null ? priceButton(nc.id, price, name, sample, () => void buyCosmetic(nc.id, t.boughtEquip))
                    : <span className="shp-owned" data-locked="true"><Icon name="lock" size={15} weight={2.2} />{t.levelLock}</span>}
                  </article>
                );
              })}
            </div>
            <p className="vms-note">{t.colorsFoot}</p>
          </>
        )}

        {/* ── Space themes ── */}
        {shopTab === 'spaces' && (
          <>
            <div className="shp-grid">
              {SPACE_THEME_DEFS.map(th => {
                const itemId = itemIdForTheme(th.id);
                const owned = th.price === 0 || unlockedItems.includes(itemId);
                const name = nameOf(itemId, th.name);
                const scene = (
                  <span className="shp-preview shp-space" style={{ background: th.bg, '--c': th.accent } as CSSProperties} aria-hidden>
                    <i className="moon" /><i className="floor" /><i className="p one" /><i className="p two" /><i className="p three" />
                  </span>
                );
                return (
                  <article key={th.id} className="shp-card" data-testid={`card-${itemId}`}>
                    {scene}
                    <b>{name}</b>
                    {rarity(th.rarity)}
                    {owned ? ownedMark(th.price === 0 ? t.standard : t.owned)
                    : priceButton(itemId, th.price, name, scene, () => void buyCosmetic(itemId, t.boughtSpace))}
                  </article>
                );
              })}
            </div>
            <p className="vms-note">{t.spacesFoot}</p>
          </>
        )}
      </Screen>

      <Modal open={open && !!ask} onClose={() => setAsk(null)} title={poor ? t.poorTitle : t.confirmTitle} layer={900} testId="shop-confirm">
        {ask && (
          <div className="vmk vmm vms-ask shp-ask">
            <div className="shp-ask-art">{ask.art}<b>{ask.name}</b></div>
            <dl>
              <div><dt>{t.price}</dt><dd><CoinArt />{fmt(ask.price)}</dd></div>
              <div><dt>{all.wallet.balance}</dt><dd>{balance == null ? '—' : fmt(balance)}</dd></div>
              {!poor && balance != null && <div><dt>{t.left}</dt><dd>{fmt(balance - ask.price)}</dd></div>}
            </dl>
            {poor && <p className="shp-poor" data-testid="shop-poor">{fill(t.poorText, fmt(ask.price - balance!))}</p>}
            <div className="vms-actions">
              <button type="button" className="vms-ghost" onClick={() => setAsk(null)}>{t.cancel}</button>
              {poor
                ? <button type="button" className="vms-primary" onClick={() => { setAsk(null); setShopTab('coins'); }} data-testid="shop-get-coins">{t.getCoins}</button>
                : <button type="button" className="shp-price" onClick={() => { const a = ask; setAsk(null); a.buy(); }} data-testid="shop-confirm-yes">{t.buy}</button>}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
